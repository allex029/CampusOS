import { test, expect } from '@playwright/test';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const API_URL = (process.env.E2E_API_URL || `${BASE_URL}/api/v1`).replace(/\/+$/, '');
const ENABLE_STUBS = process.env.E2E_ENABLE_STUBS === 'true';
const STUB_AUTH_HEADER = 'Bearer test:e2e-smoke-user:smoke@campusos.local:Smoke Student';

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

  test('client loads cleanly and renders CampusOS login screen', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const response = await page.goto('/', { waitUntil: 'networkidle' });
    expect(response?.status()).toBeLessThan(400);

    await expect(page).toHaveTitle(/CampusOS/i);
    await expect(page.getByRole('heading', { name: /campusos|sign in|welcome/i }).first()).toBeVisible();
    await expect(page.locator('#root')).not.toBeEmpty();

    expect(pageErrors).toEqual([]);
  });

  test('authenticated API smoke flow works with test stubs', async ({ request }) => {
    test.skip(!ENABLE_STUBS, 'Set E2E_ENABLE_STUBS=true when running against a stub-enabled server');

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

    try {
      // 3. Create Assignment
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

      // 4. Mark Attendance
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

      // 5. Verify Attendance Summary & Dashboard
      const summaryRes = await request.get(`${API_URL}/attendance/summary`, { headers });
      expect(summaryRes.status()).toBe(200);
      const summary = (await summaryRes.json()).data;
      expect(summary.overall.present).toBeGreaterThanOrEqual(1);

      const dashRes = await request.get(`${API_URL}/dashboard`, { headers });
      expect(dashRes.status()).toBe(200);
      const dashboard = (await dashRes.json()).data;
      expect(dashboard.stats.pendingCount).toBeGreaterThanOrEqual(1);
    } finally {
      // Clean up test records
      if (attendanceId) await request.delete(`${API_URL}/attendance/${attendanceId}`, { headers });
      if (assignmentId) await request.delete(`${API_URL}/assignments/${assignmentId}`, { headers });
      await request.delete(`${API_URL}/subjects/${subjectId}`, { headers });
    }
  });
});
