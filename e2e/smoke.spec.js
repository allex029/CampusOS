import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const API_URL = (process.env.E2E_API_URL || `${BASE_URL}/api/v1`).replace(/\/+$/, '');
const ENABLE_STUBS = process.env.E2E_ENABLE_STUBS === 'true';
const STUB_AUTH_HEADER = 'Bearer test:e2e-smoke-user:smoke@campusos.local:Smoke Student';
const DOCUMENT_POLL_INTERVAL_MS = 1000;
const DOCUMENT_POLL_TIMEOUT_MS = 60_000;

function escapePdfText(text) {
  return String(text).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Constructs a minimal valid, text-searchable PDF 1.4 buffer in memory
 * with exact byte-offset xref entries for deterministic CI smoke testing.
 */
function buildTextPdf(pages) {
  const objects = [];
  const addObject = (body) => {
    objects.push(body);
    return objects.length;
  };

  // Reserve 1 (Catalog) and 2 (Pages)
  addObject('');
  addObject('');
  const fontObjNum = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');

  const pageObjNums = [];
  for (const lines of pages) {
    const contentLines = [
      'BT',
      '/F1 12 Tf',
      '72 720 Td',
      '16 TL',
      ...lines.map((line) => `(${escapePdfText(line)}) Tj T*`),
      'ET',
    ];
    const stream = contentLines.join('\n');
    const streamLen = Buffer.byteLength(stream, 'ascii');
    const contentObjNum = addObject(
      `<< /Length ${streamLen} >>\nstream\n${stream}\nendstream`,
    );
    const pageObjNum = addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjNum} 0 R >> >> /Contents ${contentObjNum} 0 R >>`,
    );
    pageObjNums.push(pageObjNum);
  }

  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>`;

  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  let byteOffset = Buffer.byteLength(chunks[0], 'ascii');

  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteOffset);
    const entry = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(entry);
    byteOffset += Buffer.byteLength(entry, 'ascii');
  }

  const xrefStart = byteOffset;
  const xrefLines = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
  ];
  chunks.push(`${xrefLines.join('\n')}\n`);
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );

  return Buffer.from(chunks.join(''), 'ascii');
}

const BST_SAMPLE_PDF = buildTextPdf([
  [
    'Lecture 4: Binary Search Trees Overview',
    'A Binary Search Tree (BST) is a rooted binary tree where every node stores a key.',
    'For every node in a BST, all keys in its left subtree are strictly smaller than the node key.',
    'All keys in its right subtree are strictly larger than the node key.',
    'Searching in a balanced Binary Search Tree takes O(log n) time because each step halves the search space.',
    'Insertion and deletion in a balanced BST also run in O(log n) time complexity.',
  ],
  [
    'Binary Search Tree Traversals and Skewed Trees',
    'An inorder traversal of a Binary Search Tree visits nodes in strictly ascending sorted order.',
    'If keys are inserted in already sorted order without rebalancing, a BST degrades into a linked list.',
    'In that worst-case skewed tree, search, insertion, and deletion all require O(n) linear time.',
    'Self-balancing variants such as AVL trees and Red-Black trees maintain logarithmic height.',
  ],
]);

async function waitForDocumentReady(request, headers, documentId) {
  const deadline = Date.now() + DOCUMENT_POLL_TIMEOUT_MS;
  let lastStatus = null;

  while (Date.now() < deadline) {
    const statusRes = await request.get(`${API_URL}/documents/${documentId}/status`, { headers });
    expect(statusRes.status()).toBe(200);
    const body = await statusRes.json();
    lastStatus = body.data;

    if (lastStatus.status === 'ready') {
      return lastStatus;
    }
    if (lastStatus.status === 'failed') {
      throw new Error(
        `Document ${documentId} ingestion failed: ${lastStatus.error || 'unknown error'}`,
      );
    }

    await new Promise((resolve) => setTimeout(resolve, DOCUMENT_POLL_INTERVAL_MS));
  }

  throw new Error(
    `Timed out waiting for document ${documentId} to become ready. Last status: ${JSON.stringify(lastStatus)}`,
  );
}

test.describe('CampusOS Smoke Tests', () => {
  test('client /healthz returns 200 ok', async ({ request }) => {
    const response = await request.get(`${BASE_URL}/healthz`);
    expect(response.status()).toBe(200);
    expect((await response.text()).trim()).toBe('ok');
  });

  test('API /health returns ok payload', async ({ request }) => {
    const response = await request.get(`${API_URL}/health`);
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.status).toBe('ok');
    expect(typeof body.uptime).toBe('number');
    expect(typeof body.timestamp).toBe('string');
  });

  test('API /ready reports mongo, redis, and chroma up', async ({ request }) => {
    const response = await request.get(`${API_URL}/ready`);
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.status).toBe('ready');
    expect(body.checks).toMatchObject({
      mongo: 'up',
      redis: 'up',
      chroma: 'up',
    });
  });

  test('protected endpoint rejects unauthenticated requests with standard error envelope', async ({
    request,
  }) => {
    const response = await request.get(`${API_URL}/me`);
    expect(response.status()).toBe(401);
    const body = await response.json();
    expect(body).toHaveProperty('error.code', 'UNAUTHORIZED');
    expect(typeof body.error.message).toBe('string');
  });

  test('landing page loads at /, auth pages render, and protected /dashboard redirects to /login', async ({
    page,
  }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const response = await page.goto('/', { waitUntil: 'networkidle' });
    expect(response?.status()).toBeLessThan(400);

    await expect(page).toHaveTitle(/CampusOS/i);
    await expect(
      page.getByRole('heading', { name: /one intelligent platform for your student life/i }),
    ).toBeVisible();
    await expect(page.locator('#root')).not.toBeEmpty();

    // Verify public auth navigation
    await page.getByRole('link', { name: /^log in$/i }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /sign in to campusos/i })).toBeVisible();

    await page.goto('/signup', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: /create your account/i })).toBeVisible();

    await page.goto('/forgot-password', { waitUntil: 'networkidle' });
    await expect(page.getByRole('heading', { name: /reset your password/i })).toBeVisible();

    // Protected route redirects to /login when signed out
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    await expect(page).toHaveURL(/\/login$/);

    expect(pageErrors).toEqual([]);
  });

  test('authenticated API + RAG citation smoke flow works with test stubs', async ({ request }) => {
    test.skip(!ENABLE_STUBS, 'Set E2E_ENABLE_STUBS=true when running against a stub-enabled server');
    test.setTimeout(90_000);

    const headers = { Authorization: STUB_AUTH_HEADER };

    // 1. Profile upsert
    const meRes = await request.get(`${API_URL}/me`, { headers });
    expect(meRes.status()).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.data.email).toBe('smoke@campusos.local');

    // 2. Create Subject
    const uniqueCode = `E2E${Date.now().toString().slice(-5)}`;
    const subRes = await request.post(`${API_URL}/subjects`, {
      headers,
      data: { name: 'E2E Algorithms', code: uniqueCode, color: '#3b82f6' },
    });
    expect(subRes.status()).toBe(201);
    const subjectId = (await subRes.json()).data.id;

    let assignmentId = null;
    let attendanceId = null;
    let documentId = null;
    let primaryError = null;

    try {
      // 3. Create Assignment and confirm it appears in list + dashboard
      const dueAt = new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString();
      const assignRes = await request.post(`${API_URL}/assignments`, {
        headers,
        data: {
          subjectId,
          title: 'Smoke Test Problem Set',
          dueAt,
          priority: 'high',
        },
      });
      expect(assignRes.status()).toBe(201);
      assignmentId = (await assignRes.json()).data.id;

      const assignListRes = await request.get(`${API_URL}/assignments?subjectId=${subjectId}`, {
        headers,
      });
      expect(assignListRes.status()).toBe(200);
      const assignList = (await assignListRes.json()).data;
      expect(assignList.some((item) => item.id === assignmentId)).toBe(true);

      // 4. Mark Attendance and verify summary updates
      const attRes = await request.post(`${API_URL}/attendance`, {
        headers,
        data: {
          subjectId,
          date: `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`,
          sessionNumber: 1,
          status: 'present',
        },
      });
      expect(attRes.status()).toBe(201);
      attendanceId = (await attRes.json()).data.id;

      const summaryRes = await request.get(`${API_URL}/attendance/summary`, { headers });
      expect(summaryRes.status()).toBe(200);
      const summary = (await summaryRes.json()).data;
      expect(summary.overall.present).toBeGreaterThanOrEqual(1);

      const dashRes = await request.get(`${API_URL}/dashboard`, { headers });
      expect(dashRes.status()).toBe(200);
      const dashboard = (await dashRes.json()).data;
      expect(dashboard.stats.pendingCount).toBeGreaterThanOrEqual(1);

      // 5. Upload a real tiny 2-page text-searchable PDF
      const docName = 'bst-smoke-notes.pdf';
      const uploadRes = await request.post(`${API_URL}/documents`, {
        headers,
        multipart: {
          subjectId,
          file: {
            name: docName,
            mimeType: 'application/pdf',
            buffer: BST_SAMPLE_PDF,
          },
        },
      });
      expect(uploadRes.status()).toBe(202);
      const uploadedDoc = (await uploadRes.json()).data;
      documentId = uploadedDoc.id;
      expect(uploadedDoc.status).toBe('queued');

      // 6. Poll GET /documents/:id/status until ready
      const readyStatus = await waitForDocumentReady(request, headers, documentId);
      expect(readyStatus.status).toBe('ready');
      expect(readyStatus.pageCount).toBe(2);
      expect(readyStatus.chunkCount).toBeGreaterThanOrEqual(1);

      // 7. Ask an answerable question and assert server-verified citations
      const chatRes = await request.post(`${API_URL}/chat`, {
        headers,
        data: {
          question: 'What is the time complexity of searching in a balanced Binary Search Tree?',
          scope: { type: 'document', documentId },
        },
      });
      expect(chatRes.status()).toBe(200);
      const chatPayload = (await chatRes.json()).data;
      expect(typeof chatPayload.chatId).toBe('string');
      expect(chatPayload.message.insufficientContext).toBe(false);
      expect(typeof chatPayload.message.answer).toBe('string');
      expect(chatPayload.message.answer.length).toBeGreaterThan(0);
      expect(Array.isArray(chatPayload.message.citations)).toBe(true);
      expect(chatPayload.message.citations.length).toBeGreaterThanOrEqual(1);

      const matchingCitation = chatPayload.message.citations.find(
        (cit) => cit.documentId === documentId,
      );
      expect(matchingCitation).toBeDefined();
      expect(matchingCitation.documentName).toBe(docName);
      expect(matchingCitation.page).toBeGreaterThanOrEqual(1);

      // 8. Ask an unrelated question and verify general-knowledge fallback with NO citations
      const unrelatedRes = await request.post(`${API_URL}/chat`, {
        headers,
        data: {
          chatId: chatPayload.chatId,
          question: 'What is the ideal oven temperature and yeast ratio for baking sourdough croissants?',
          scope: { type: 'document', documentId },
        },
      });
      expect(unrelatedRes.status()).toBe(200);
      const unrelatedMessage = (await unrelatedRes.json()).data.message;
      expect(unrelatedMessage.answerSource).toBe('general');
      expect(unrelatedMessage.insufficientContext).toBe(false);
      expect(unrelatedMessage.citations).toEqual([]);

      // 8b. Toggle general fallback OFF and verify notes-only insufficient-context refusal
      const toggleOffRes = await request.patch(`${API_URL}/me`, {
        headers,
        data: { useGeneralFallback: false },
      });
      expect(toggleOffRes.status()).toBe(200);
      expect((await toggleOffRes.json()).data.useGeneralFallback).toBe(false);

      const refusedRes = await request.post(`${API_URL}/chat`, {
        headers,
        data: {
          chatId: chatPayload.chatId,
          question: 'What is the ideal oven temperature and yeast ratio for baking sourdough croissants?',
          scope: { type: 'document', documentId },
        },
      });
      expect(refusedRes.status()).toBe(200);
      const refusedMessage = (await refusedRes.json()).data.message;
      expect(refusedMessage.insufficientContext).toBe(true);
      expect(refusedMessage.citations).toEqual([]);

      // Restore default toggle ON
      await request.patch(`${API_URL}/me`, {
        headers,
        data: { useGeneralFallback: true },
      });
    } catch (err) {
      primaryError = err;
      throw err;
    } finally {
      // 9. Clean up test records in reverse dependency order
      const cleanups = [
        documentId ? () => request.delete(`${API_URL}/documents/${documentId}`, { headers }) : null,
        attendanceId ? () => request.delete(`${API_URL}/attendance/${attendanceId}`, { headers }) : null,
        assignmentId ? () => request.delete(`${API_URL}/assignments/${assignmentId}`, { headers }) : null,
        () => request.delete(`${API_URL}/subjects/${subjectId}`, { headers }),
      ].filter(Boolean);

      for (const cleanup of cleanups) {
        const res = await cleanup().catch(() => null);
        if (!primaryError && res) {
          expect(res.status()).toBe(200);
        }
      }
    }
  });
});
