import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';

// In-memory backing stores for Mongo collections, GridFS, Redis cache, and BullMQ jobs
const memoryCache = new Map();
const gridfsStore = new Map();
const enqueuedJobs = [];
const usersStore = new Map();
const subjectsStore = new Map();
const docsStore = new Map();
const chatsStore = new Map();
const messagesStore = new Map();

vi.mock('../../src/services/cache.service.js', () => ({
  getCache: vi.fn(async (key) => memoryCache.get(key) ?? null),
  setCache: vi.fn(async (key, val) => {
    memoryCache.set(key, val);
    return true;
  }),
  deleteCache: vi.fn(async (key) => memoryCache.delete(key)),
  invalidateUserCaches: vi.fn(async () => true),
  pingRedis: vi.fn(async () => true),
  buildDashboardKey: (userId) => `campusos:dash:${userId}`,
  buildAttendanceKey: (userId) => `campusos:att:${userId}`,
  buildAnswerKey: ({
    userId,
    scopeHash,
    docVersion,
    normalizedQuestion,
    model,
    promptVersion,
    answerMode,
    useGeneralFallback,
  }) => {
    const mode =
      answerMode ??
      (typeof useGeneralFallback === 'boolean'
        ? useGeneralFallback
          ? 'fb-on'
          : 'fb-off'
        : 'fb-on');
    return `campusos:ans:${userId}:${scopeHash}:${docVersion}:${normalizedQuestion}:${model}:${promptVersion}:${mode}`;
  },
}));

vi.mock('../../src/services/reminder.service.js', () => ({
  enqueueDocumentIngestion: vi.fn(async (payload) => {
    enqueuedJobs.push(payload);
    return { id: `ingest-${payload.documentId}` };
  }),
  scheduleAssignmentReminders: vi.fn(async () => []),
  cancelRemindersForSource: vi.fn(async () => 0),
  scheduleExamReminders: vi.fn(async () => []),
  scheduleStudySessionReminder: vi.fn(async () => []),
}));

vi.mock('../../src/services/gridfs.service.js', () => ({
  DOCUMENTS_BUCKET_NAME: 'documents',
  uploadBuffer: vi.fn(async ({ buffer, filename, metadata }) => {
    const fileId = new mongoose.Types.ObjectId();
    gridfsStore.set(String(fileId), { buffer, filename, metadata });
    return { fileId, length: buffer.length };
  }),
  downloadBuffer: vi.fn(async (fileId) => {
    const entry = gridfsStore.get(String(fileId));
    if (!entry) {
      const err = new Error('Stored PDF file was not found.');
      err.statusCode = 404;
      err.code = 'NOT_FOUND';
      throw err;
    }
    return entry.buffer;
  }),
  deleteFile: vi.fn(async (fileId) => gridfsStore.delete(String(fileId))),
}));

function makeRecord(store, modelName, raw) {
  const _id = raw._id ?? new mongoose.Types.ObjectId();
  const now = new Date();
  const rec = {
    ...raw,
    _id,
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt ?? now,
    async save() {
      this.updatedAt = new Date();
      store.set(String(this._id), this);
      return this;
    },
    toJSON() {
      const copy = { ...this };
      delete copy.save;
      delete copy.toJSON;
      copy.id = String(copy._id);
      delete copy._id;
      if (copy.userId) copy.userId = String(copy.userId);
      if (copy.subjectId) copy.subjectId = String(copy.subjectId);
      if (copy.fileId) copy.fileId = String(copy.fileId);
      if (copy.chatId) copy.chatId = String(copy.chatId);
      if (copy.scope?.subjectId) {
        copy.scope = { ...copy.scope, subjectId: String(copy.scope.subjectId) };
      }
      if (copy.scope?.documentId) {
        copy.scope = { ...copy.scope, documentId: String(copy.scope.documentId) };
      }
      return copy;
    },
  };
  if (modelName === 'Document') {
    rec.pageCount = rec.pageCount ?? 0;
    rec.chunkCount = rec.chunkCount ?? 0;
    rec.status = rec.status ?? 'queued';
    rec.error = rec.error ?? null;
  }
  store.set(String(_id), rec);
  return rec;
}

function makeQueryChain(items) {
  let result = [...items];
  const chain = {
    sort(spec = {}) {
      const [[field, dir]] = Object.entries(spec);
      result.sort((a, b) => {
        const av = a[field] instanceof Date ? a[field].getTime() : a[field];
        const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
        if (av === bv) return 0;
        return (av > bv ? 1 : -1) * (dir >= 0 ? 1 : -1);
      });
      return chain;
    },
    skip(n = 0) {
      result = result.slice(n);
      return chain;
    },
    limit(n = result.length) {
      result = result.slice(0, n);
      return chain;
    },
    select() {
      return chain;
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return chain;
}

function matchesFilter(rec, filter = {}) {
  return Object.entries(filter).every(([k, v]) => String(rec[k]) === String(v));
}

import ragRoutes from '../../src/routes/rag.routes.js';
import { errorHandler, notFoundHandler } from '../../src/middleware/errorHandler.js';
import { Document } from '../../src/models/Document.js';
import { DocumentSummary } from '../../src/models/DocumentSummary.js';
import { SummaryJob } from '../../src/models/SummaryJob.js';
import { Flashcard } from '../../src/models/Flashcard.js';
import { McqSet } from '../../src/models/McqSet.js';
import { Notification } from '../../src/models/Notification.js';
import { Chat } from '../../src/models/Chat.js';
import { Message } from '../../src/models/Message.js';
import {
  resetEmbeddingProviderForTests,
  setEmbeddingProviderForTests,
} from '../../src/services/embedding.service.js';
import {
  resetChromaCollectionForTests,
  setChromaCollectionForTests,
} from '../../src/services/chroma.service.js';
import {
  resetGroqClientForTests,
  setGroqClientForTests,
} from '../../src/services/groq.service.js';
import { processDocumentIngestion } from '../../src/services/rag.service.js';

function escapePdfString(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function buildTextPdf(pageTexts) {
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length;
  };
  const catalogId = addObj('');
  const pagesId = addObj('');
  const fontId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];

  for (const text of pageTexts) {
    const streamContent = `BT /F1 12 Tf 72 720 Td (${escapePdfString(text)}) Tj ET`;
    const contentId = addObj(
      `<< /Length ${Buffer.byteLength(streamContent, 'utf8')} >>\nstream\n${streamContent}\nendstream`,
    );
    const pageId = addObj(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] =
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = [];
  let offset = 0;
  const push = (str) => {
    const buf = Buffer.from(str, 'utf8');
    chunks.push(buf);
    offset += buf.length;
  };

  push('%PDF-1.4\n');
  const offsets = [0];
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(offset);
    push(`${i + 1} 0 obj\n${objects[i]}\nendobj\n`);
  }
  const xrefOffset = offset;
  push(`xref\n0 ${objects.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i += 1) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );
  return Buffer.concat(chunks);
}

function createInMemoryChroma() {
  const rows = [];

  function matchesWhere(meta, where) {
    if (!where) return true;
    if (where.$and) return where.$and.every((clause) => matchesWhere(meta, clause));
    return Object.entries(where).every(([k, v]) => meta[k] === v);
  }

  function cosineDistance(a, b) {
    let dot = 0;
    let magA = 0;
    let magB = 0;
    for (let i = 0; i < a.length; i += 1) {
      dot += a[i] * b[i];
      magA += a[i] * a[i];
      magB += b[i] * b[i];
    }
    if (magA === 0 || magB === 0) return 1;
    return 1 - dot / (Math.sqrt(magA) * Math.sqrt(magB));
  }

  return {
    rows,
    add: vi.fn(async ({ ids, embeddings, documents, metadatas }) => {
      for (let i = 0; i < ids.length; i += 1) {
        rows.push({
          id: ids[i],
          embedding: embeddings[i],
          document: documents[i],
          metadata: metadatas[i],
        });
      }
    }),
    query: vi.fn(async ({ queryEmbeddings, nResults, where }) => {
      const q = queryEmbeddings[0];
      const filtered = rows
        .filter((r) => matchesWhere(r.metadata, where))
        .map((r) => ({ ...r, distance: cosineDistance(q, r.embedding) }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, nResults);

      return {
        ids: [filtered.map((r) => r.id)],
        documents: [filtered.map((r) => r.document)],
        metadatas: [filtered.map((r) => r.metadata)],
        distances: [filtered.map((r) => r.distance)],
      };
    }),
    delete: vi.fn(async ({ where }) => {
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        if (matchesWhere(rows[i].metadata, where)) {
          rows.splice(i, 1);
        }
      }
    }),
  };
}

function deterministicEmbed(texts) {
  return texts.map((text) => {
    const t = text.toLowerCase();
    return [
      t.includes('deadlock') || t.includes('os') ? 1 : 0,
      t.includes('paging') || t.includes('memory') ? 1 : 0,
      t.includes('unrelated') || t.includes('recipe') ? 1 : 0,
    ];
  });
}

function wireInMemoryMongoMocks() {
  const fakeDb = {
    collection(name) {
      if (name === 'users') {
        return {
          async findOne(filter) {
            return usersStore.get(String(filter._id)) ?? null;
          },
          async updateOne(filter, update) {
            const user = usersStore.get(String(filter._id));
            if (!user) return { modifiedCount: 0 };
            if (update?.$inc?.ragDocVersion) {
              user.ragDocVersion = (user.ragDocVersion ?? 1) + update.$inc.ragDocVersion;
            }
            return { modifiedCount: 1 };
          },
        };
      }
      if (name === 'subjects') {
        return {
          async findOne(filter) {
            const subj = subjectsStore.get(String(filter._id));
            if (!subj || String(subj.userId) !== String(filter.userId)) return null;
            return subj;
          },
        };
      }
      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  Object.defineProperty(mongoose.connection, 'db', {
    configurable: true,
    get: () => fakeDb,
  });

  const bindModel = (Model, store, name) => {
    vi.spyOn(Model, 'create').mockImplementation(async (doc) => makeRecord(store, name, doc));
    vi.spyOn(Model, 'findOne').mockImplementation((filter) => {
      const found = [...store.values()].find((r) => matchesFilter(r, filter)) ?? null;
      return {
        select() {
          return this;
        },
        then(resolve, reject) {
          return Promise.resolve(found).then(resolve, reject);
        },
      };
    });
    vi.spyOn(Model, 'find').mockImplementation((filter) => {
      const found = [...store.values()].filter((r) => matchesFilter(r, filter));
      return makeQueryChain(found);
    });
    vi.spyOn(Model, 'countDocuments').mockImplementation(async (filter) => {
      return [...store.values()].filter((r) => matchesFilter(r, filter)).length;
    });
    vi.spyOn(Model, 'deleteOne').mockImplementation(async (filter) => {
      const key = [...store.keys()].find((k) => matchesFilter(store.get(k), filter));
      if (!key) return { deletedCount: 0 };
      store.delete(key);
      return { deletedCount: 1 };
    });
  };

  bindModel(Document, docsStore, 'Document');
  bindModel(Chat, chatsStore, 'Chat');
  bindModel(Message, messagesStore, 'Message');
  vi.spyOn(McqSet, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
  vi.spyOn(DocumentSummary, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
  vi.spyOn(SummaryJob, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
  vi.spyOn(Flashcard, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
  vi.spyOn(Notification, 'create').mockImplementation(async (doc) => ({
    ...doc,
    _id: new mongoose.Types.ObjectId(),
    toJSON() {
      return { ...this, id: String(this._id) };
    },
  }));
}

function createTestApp() {
  const app = express();
  app.use(express.json());
  app.use('/api/v1', (req, _res, next) => {
    const userId = req.headers['x-test-user-id'];
    if (userId) {
      const userDoc = usersStore.get(String(userId));
      req.user = {
        id: String(userId),
        ragDocVersion: userDoc?.ragDocVersion ?? 1,
      };
    }
    next();
  });
  app.use('/api/v1', ragRoutes);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

describe('RAG schemas contract verification', () => {
  it('defines required indexes and toJSON transforms on Document, Chat, and Message', () => {
    const doc = new Document({
      userId: new mongoose.Types.ObjectId(),
      subjectId: new mongoose.Types.ObjectId(),
      fileId: new mongoose.Types.ObjectId(),
      name: 'notes.pdf',
      sizeBytes: 1024,
      checksum: 'a'.repeat(64),
    });
    const docJson = doc.toJSON();
    expect(docJson.id).toBeTruthy();
    expect(docJson._id).toBeUndefined();
    expect(docJson.__v).toBeUndefined();
    expect(docJson.status).toBe('queued');

    const chat = new Chat({
      userId: new mongoose.Types.ObjectId(),
      title: 'OS Questions',
    });
    const chatJson = chat.toJSON();
    expect(chatJson.id).toBeTruthy();
    expect(chatJson._id).toBeUndefined();
    expect(chatJson.scope).toMatchObject({ type: 'all' });

    const msg = new Message({
      userId: new mongoose.Types.ObjectId(),
      chatId: new mongoose.Types.ObjectId(),
      question: 'What is deadlock?',
      answer: 'A circular wait condition.',
    });
    const msgJson = msg.toJSON();
    expect(msgJson.id).toBeTruthy();
    expect(msgJson._id).toBeUndefined();
    expect(msgJson.insufficientContext).toBe(false);
    expect(msgJson.cached).toBe(false);
  });
});

describe('RAG pipeline integration tests', () => {
  let app;
  let chroma;
  let userA;
  let userB;
  let subjectA;
  let subjectB;

  beforeEach(() => {
    vi.restoreAllMocks();
    memoryCache.clear();
    gridfsStore.clear();
    enqueuedJobs.length = 0;
    usersStore.clear();
    subjectsStore.clear();
    docsStore.clear();
    chatsStore.clear();
    messagesStore.clear();

    wireInMemoryMongoMocks();

    userA = new mongoose.Types.ObjectId();
    userB = new mongoose.Types.ObjectId();
    subjectA = new mongoose.Types.ObjectId();
    subjectB = new mongoose.Types.ObjectId();

    usersStore.set(String(userA), { _id: userA, ragDocVersion: 1 });
    usersStore.set(String(userB), { _id: userB, ragDocVersion: 1 });
    subjectsStore.set(String(subjectA), { _id: subjectA, userId: userA, name: 'OS' });
    subjectsStore.set(String(subjectB), { _id: subjectB, userId: userB, name: 'DBMS' });

    chroma = createInMemoryChroma();
    setChromaCollectionForTests(chroma);
    setEmbeddingProviderForTests(async (texts) => deterministicEmbed(texts));
    resetGroqClientForTests();

    app = createTestApp();
  });

  afterAll(() => {
    vi.restoreAllMocks();
    resetEmbeddingProviderForTests();
    resetChromaCollectionForTests();
    resetGroqClientForTests();
  });

  it('rejects non-PDF MIME, wrong extension, and spoofed %PDF- magic bytes', async () => {
    const resExt = await request(app)
      .post('/api/v1/documents')
      .set('x-test-user-id', String(userA))
      .field('subjectId', String(subjectA))
      .attach('file', Buffer.from('%PDF-1.4\nhello'), {
        filename: 'notes.txt',
        contentType: 'application/pdf',
      });
    expect(resExt.status).toBe(415);

    const resMime = await request(app)
      .post('/api/v1/documents')
      .set('x-test-user-id', String(userA))
      .field('subjectId', String(subjectA))
      .attach('file', Buffer.from('%PDF-1.4\nhello'), {
        filename: 'notes.pdf',
        contentType: 'text/plain',
      });
    expect(resMime.status).toBe(415);

    const resMagic = await request(app)
      .post('/api/v1/documents')
      .set('x-test-user-id', String(userA))
      .field('subjectId', String(subjectA))
      .attach('file', Buffer.from('FAKE_NOT_A_PDF_BYTES'), {
        filename: 'spoof.pdf',
        contentType: 'application/pdf',
      });
    expect(resMagic.status).toBe(415);
    expect(resMagic.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');
  });

  it('runs upload -> ingest -> chat (grounded + cached + insufficient) -> delete with tenant isolation', async () => {
    const pdfBuf = buildTextPdf([
      'OS deadlock occurs when four Coffman conditions hold simultaneously.',
      'Paging maps virtual memory addresses into physical frames using page tables.',
    ]);

    // 1. User A cannot upload into User B's subject
    const badSubjectRes = await request(app)
      .post('/api/v1/documents')
      .set('x-test-user-id', String(userA))
      .field('subjectId', String(subjectB))
      .attach('file', pdfBuf, { filename: 'os.pdf', contentType: 'application/pdf' });
    expect(badSubjectRes.status).toBe(404);

    // 2. Valid upload -> 202 queued + GridFS + job enqueued + ragDocVersion bumped
    const uploadRes = await request(app)
      .post('/api/v1/documents')
      .set('x-test-user-id', String(userA))
      .field('subjectId', String(subjectA))
      .attach('file', pdfBuf, { filename: '../evil/os-notes.pdf', contentType: 'application/pdf' });

    expect(uploadRes.status).toBe(202);
    const docId = uploadRes.body.data.id;
    expect(uploadRes.body.data.name).toBe('os-notes.pdf');
    expect(uploadRes.body.data.status).toBe('queued');
    expect(gridfsStore.size).toBe(1);
    expect(enqueuedJobs).toHaveLength(1);

    // 3. Process ingestion idempotently twice
    await processDocumentIngestion({
      documentId: docId,
      userId: String(userA),
      subjectId: String(subjectA),
    });
    await processDocumentIngestion({
      documentId: docId,
      userId: String(userA),
      subjectId: String(subjectA),
    });
    expect(chroma.rows).toHaveLength(2);
    expect(Notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: String(userA),
        type: 'document_ready',
        sourceType: 'document',
      }),
    );

    const statusRes = await request(app)
      .get(`/api/v1/documents/${docId}/status`)
      .set('x-test-user-id', String(userA));
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data).toMatchObject({
      id: docId,
      status: 'ready',
      pageCount: 2,
      chunkCount: 2,
      error: null,
    });

    // 4. Paginated list returns owner's doc only
    const listARes = await request(app)
      .get('/api/v1/documents')
      .set('x-test-user-id', String(userA));
    expect(listARes.status).toBe(200);
    expect(listARes.body.data).toHaveLength(1);
    expect(listARes.body.pagination.total).toBe(1);

    const listBRes = await request(app)
      .get('/api/v1/documents')
      .set('x-test-user-id', String(userB));
    expect(listBRes.status).toBe(200);
    expect(listBRes.body.data).toHaveLength(0);

    // 5. Tenant isolation: User B cannot read or delete User A's document
    const forbiddenGet = await request(app)
      .get(`/api/v1/documents/${docId}`)
      .set('x-test-user-id', String(userB));
    expect(forbiddenGet.status).toBe(404);

    const forbiddenDel = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('x-test-user-id', String(userB));
    expect(forbiddenDel.status).toBe(404);

    // 6. Chat with grounded answer & server-side citations
    const groqCreate = vi.fn().mockResolvedValue({
      model: 'openai/gpt-oss-20b',
      choices: [
        {
          message: {
            content: JSON.stringify({
              status: 'sufficient',
              answer: 'Deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.',
            }),
          },
        },
      ],
    });
    setGroqClientForTests({ chat: { completions: { create: groqCreate } } });

    const chatRes1 = await request(app)
      .post('/api/v1/chat')
      .set('x-test-user-id', String(userA))
      .send({
        question: 'Explain OS deadlock?',
        scope: { type: 'document', documentId: docId },
      });
    expect(chatRes1.status).toBe(200);
    expect(chatRes1.body.data.message.cached).toBe(false);
    expect(chatRes1.body.data.message.answerSource).toBe('notes');
    expect(chatRes1.body.data.message.insufficientContext).toBe(false);
    expect(chatRes1.body.data.message.citations[0]).toMatchObject({
      documentId: docId,
      documentName: 'os-notes.pdf',
      page: 1,
    });
    expect(groqCreate).toHaveBeenCalledTimes(1);

    const chatId = chatRes1.body.data.chatId;

    // 7. Repeated normalized question hits answer cache without calling Groq
    const chatRes2 = await request(app)
      .post('/api/v1/chat')
      .set('x-test-user-id', String(userA))
      .send({
        chatId,
        question: '  explain   os deadlock!!! ',
        scope: { type: 'document', documentId: docId },
      });
    expect(chatRes2.status).toBe(200);
    expect(chatRes2.body.data.message.cached).toBe(true);
    expect(chatRes2.body.data.message.answerSource).toBe('notes');
    expect(groqCreate).toHaveBeenCalledTimes(1);

    // 8. Off-topic question with fallback ON (default) returns general answer with NO citations
    groqCreate.mockResolvedValueOnce({
      model: 'openai/gpt-oss-20b',
      choices: [{ message: { content: 'General knowledge answer about pancakes.' } }],
    });
    const generalRes = await request(app)
      .post('/api/v1/chat')
      .set('x-test-user-id', String(userA))
      .send({
        chatId,
        question: 'What is a pancake recipe unrelated to class?',
        scope: { type: 'all' },
      });
    expect(generalRes.status).toBe(200);
    expect(generalRes.body.data.message.answerSource).toBe('general');
    expect(generalRes.body.data.message.insufficientContext).toBe(false);
    expect(generalRes.body.data.message.citations).toEqual([]);
    expect(groqCreate).toHaveBeenCalledTimes(2);
    // General call must NEVER include document text
    const generalCallPayload = JSON.stringify(groqCreate.mock.calls[1][0].messages);
    expect(generalCallPayload).not.toContain('os-notes.pdf');
    expect(generalCallPayload).not.toContain('mutual exclusion');

    // 9. User B cannot scope chat to User A's document or read User A's chat
    const crossScopeRes = await request(app)
      .post('/api/v1/chat')
      .set('x-test-user-id', String(userB))
      .send({
        question: 'Explain deadlock',
        scope: { type: 'document', documentId: docId },
      });
    expect(crossScopeRes.status).toBe(404);

    const crossChatRes = await request(app)
      .get(`/api/v1/chats/${chatId}`)
      .set('x-test-user-id', String(userB));
    expect(crossChatRes.status).toBe(404);

    // 10. Chat history and list work for owner
    const chatsListRes = await request(app)
      .get('/api/v1/chats')
      .set('x-test-user-id', String(userA));
    expect(chatsListRes.status).toBe(200);
    expect(chatsListRes.body.data).toHaveLength(1);

    const chatHistoryRes = await request(app)
      .get(`/api/v1/chats/${chatId}`)
      .set('x-test-user-id', String(userA));
    expect(chatHistoryRes.status).toBe(200);
    expect(chatHistoryRes.body.data.messages).toHaveLength(3);

    // 11. Delete removes Chroma vectors, GridFS file, Mongo doc, bumps ragDocVersion
    const versionBefore = usersStore.get(String(userA)).ragDocVersion;
    const delRes = await request(app)
      .delete(`/api/v1/documents/${docId}`)
      .set('x-test-user-id', String(userA));
    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({ id: docId, deleted: true });
    expect(chroma.rows).toHaveLength(0);
    expect(gridfsStore.size).toBe(0);
    expect(chroma.delete).toHaveBeenCalledWith({
      where: {
        $and: [{ userId: String(userA) }, { documentId: docId }],
      },
    });
    expect(usersStore.get(String(userA)).ragDocVersion).toBe(versionBefore + 1);
  });

  it('marks scanned PDF as failed with readable message without throwing', async () => {
    const scannedBuf = buildTextPdf(['   ']);
    const uploadRes = await request(app)
      .post('/api/v1/documents')
      .set('x-test-user-id', String(userA))
      .field('subjectId', String(subjectA))
      .attach('file', scannedBuf, { filename: 'scan.pdf', contentType: 'application/pdf' });
    expect(uploadRes.status).toBe(202);

    const doc = await processDocumentIngestion({
      documentId: uploadRes.body.data.id,
      userId: String(userA),
      subjectId: String(subjectA),
    });

    expect(doc.status).toBe('failed');
    expect(doc.error).toMatch(/scanned/i);
    expect(Notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: String(userA),
        type: 'document_failed',
        sourceType: 'document',
      }),
    );
  });
});
