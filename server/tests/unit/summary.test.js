import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

const mockCache = new Map();
const mockDocs = new Map();
const mockJobs = new Map();
const mockSummaries = new Map();
const mockNotifications = [];
let mockPages = [];
let mockPageCount = 0;

function makeJobInstance(data) {
  const id = data._id || new mongoose.Types.ObjectId();
  const obj = {
    _id: id,
    batches: [],
    reduceLevel: 0,
    reduceNodes: [],
    textlessPages: [],
    pagesWithText: [],
    totalBatches: 0,
    completedBatches: 0,
    callCount: 0,
    tokensUsed: 0,
    estimatedRemainingSeconds: 0,
    resumeAt: null,
    error: null,
    summaryId: null,
    cacheHit: false,
    cancelledAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data,
    async save() {
      this.updatedAt = new Date();
      mockJobs.set(String(this._id), this);
      return this;
    },
    toJSON() {
      const { _id, batches: _b, reduceNodes: _r, ...rest } = this;
      return {
        ...rest,
        id: String(_id),
        jobId: String(_id),
        userId: String(this.userId),
        documentId: String(this.documentId),
        summaryId: this.summaryId ? String(this.summaryId) : null,
      };
    },
  };
  return obj;
}

vi.mock('../../src/services/cache.service.js', () => ({
  getCache: vi.fn(async (k) => mockCache.get(k) ?? null),
  setCache: vi.fn(async (k, v) => {
    mockCache.set(k, v);
    return true;
  }),
  buildSummaryKey: ({ userId, docVersion, startPage, endPage, provider, model, promptVersion }) =>
    `campusos:sum:${userId}:${docVersion}:${startPage}-${endPage}:${provider}:${model}:${promptVersion}`,
}));

vi.mock('../../src/services/gridfs.service.js', () => ({
  downloadBuffer: vi.fn(async () => Buffer.from('%PDF-1.4 mock')),
}));

vi.mock('../../src/services/pdf.service.js', () => ({
  extractPdfPages: vi.fn(async () => ({
    pageCount: mockPageCount,
    pages: mockPages,
  })),
}));

vi.mock('../../src/services/notification.service.js', () => ({
  createNotificationOnce: vi.fn(async (payload) => {
    mockNotifications.push(payload);
    return { created: true };
  }),
}));

vi.mock('../../src/models/Document.js', () => ({
  Document: {
    findOne: vi.fn(async ({ _id, userId }) => {
      const d = mockDocs.get(String(_id));
      if (!d || String(d.userId) !== String(userId)) return null;
      return d;
    }),
    exists: vi.fn(async ({ _id, userId }) => {
      const d = mockDocs.get(String(_id));
      return d && String(d.userId) === String(userId) ? { _id: d._id } : null;
    }),
  },
}));

vi.mock('../../src/models/DocumentSummary.js', () => ({
  DocumentSummary: {
    create: vi.fn(async (data) => {
      const id = new mongoose.Types.ObjectId();
      const s = {
        _id: id,
        ...data,
        toJSON() {
          const { _id, ...rest } = this;
          return { ...rest, id: String(_id) };
        },
      };
      mockSummaries.set(String(id), s);
      return s;
    }),
    findOne: vi.fn(async ({ _id, userId }) => {
      const s = mockSummaries.get(String(_id));
      if (!s || String(s.userId) !== String(userId)) return null;
      return s;
    }),
    findById: vi.fn(async (id) => mockSummaries.get(String(id)) || null),
  },
}));

vi.mock('../../src/models/SummaryJob.js', () => ({
  SummaryJob: {
    create: vi.fn(async (data) => {
      const j = makeJobInstance(data);
      mockJobs.set(String(j._id), j);
      return j;
    }),
    findOne: vi.fn((query) => {
      let matched = null;
      if (query._id) {
        const j = mockJobs.get(String(query._id));
        matched = j && String(j.userId) === String(query.userId) ? j : null;
      } else {
        for (const j of mockJobs.values()) {
          if (String(j.userId) !== String(query.userId)) continue;
          if (query.documentId && String(j.documentId) !== String(query.documentId)) continue;
          if (query.docVersion !== undefined && j.docVersion !== query.docVersion) continue;
          if (query.startPage !== undefined && j.startPage !== query.startPage) continue;
          if (query.endPage !== undefined && j.endPage !== query.endPage) continue;
          if (query.status?.$in && !query.status.$in.includes(j.status)) continue;
          matched = j;
          break;
        }
      }
      const promise = Promise.resolve(matched);
      promise.select = async () => matched;
      return promise;
    }),
    find: vi.fn((query = {}) => {
      const results = [];
      for (const j of mockJobs.values()) {
        if (query.status && j.status !== query.status) continue;
        if (query.$or) {
          const ok = query.$or.some((clause) => {
            if (clause.resumeAt === null) return j.resumeAt === null || j.resumeAt === undefined;
            if (clause.resumeAt?.$lte) {
              return j.resumeAt && new Date(j.resumeAt) <= new Date(clause.resumeAt.$lte);
            }
            return false;
          });
          if (!ok) continue;
        }
        results.push(j);
      }
      return {
        sort() {
          return this;
        },
        limit: async (n) => results.slice(0, n),
      };
    }),
    findOneAndUpdate: vi.fn(async (query, update) => {
      const j = mockJobs.get(String(query._id));
      if (!j) return null;
      if (query.status && j.status !== query.status) return null;
      if (update.$set) Object.assign(j, update.$set);
      return j;
    }),
  },
}));

import {
  __resetGroqLimiterForTest,
  parseRetryAfterMs,
  reserveGroqBudget,
} from '../../src/services/llmLimiter.service.js';
import {
  batchPagesByTokenLimit,
  createSummaryJob,
  groupSummariesForReduce,
  processSummaryJob,
  resetSummaryGroqClientForTests,
  setSummaryGroqClientForTests,
} from '../../src/services/summary.service.js';

describe('Uncapped, paced, resumable Document Summaries', () => {
  const userA = String(new mongoose.Types.ObjectId());
  const userB = String(new mongoose.Types.ObjectId());
  let docA;

  beforeEach(() => {
    mockCache.clear();
    mockDocs.clear();
    mockJobs.clear();
    mockSummaries.clear();
    mockNotifications.length = 0;
    __resetGroqLimiterForTest();
    resetSummaryGroqClientForTests();

    docA = {
      _id: new mongoose.Types.ObjectId(),
      userId: userA,
      fileId: new mongoose.Types.ObjectId(),
      name: 'big-notes.pdf',
      pageCount: 10,
      status: 'ready',
      checksum: 'abc123def4567890',
      updatedAt: new Date(),
    };
    mockDocs.set(String(docA._id), docA);
    mockPageCount = 10;
    mockPages = Array.from({ length: 10 }, (_, idx) => ({
      page: idx + 1,
      text: `Chapter ${idx + 1} content: `.concat('Concept explanation. '.repeat(90)),
    }));
  });

  afterEach(() => {
    resetSummaryGroqClientForTests();
  });

  it('parses retry-after headers and message durations cleanly', () => {
    expect(parseRetryAfterMs({ headers: { 'retry-after': '12' } })).toBe(12000);
    expect(parseRetryAfterMs({ headers: new Map([['retry-after', '3.5']]) })).toBe(3500);
    expect(parseRetryAfterMs({ message: 'Please try again in 1m30s' })).toBe(90000);
  });

  it('reserves interactive headroom for chat in the shared Groq limiter', async () => {
    // Background stops before exhausting reserved interactive RPM (default 10 - 3 = 7)
    for (let i = 0; i < 7; i += 1) {
      const ok = await reserveGroqBudget({
        model: 'test-model',
        estimatedTokens: 100,
        priority: 'background',
        now: 1700000000000,
      });
      expect(ok.allowed).toBe(true);
    }

    const bgBlocked = await reserveGroqBudget({
      model: 'test-model',
      estimatedTokens: 100,
      priority: 'background',
      now: 1700000000000,
    });
    expect(bgBlocked.allowed).toBe(false);
    expect(bgBlocked.reason).toBe('minute');

    // Interactive chat still has reserved slots available!
    const chatAllowed = await reserveGroqBudget({
      model: 'test-model',
      estimatedTokens: 100,
      priority: 'interactive',
      now: 1700000000000,
    });
    expect(chatAllowed.allowed).toBe(true);
  });

  it('merges small pages and processes 10+ batches with zero cap error', async () => {
    // Force ~10 batches by choosing maxBatchTokens = 500
    const { batches } = batchPagesByTokenLimit(mockPages, {
      startPage: 1,
      endPage: 10,
      maxTokens: 500,
    });
    expect(batches.length).toBeGreaterThanOrEqual(10);

    const { job } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    const done = await processSummaryJob({
      summaryJobId: job._id,
      userId: userA,
      documentId: docA._id,
      maxBatchTokens: 500,
      maxReduceTokens: 1200,
    });

    expect(done.status).toBe('completed');
    expect(done.totalBatches).toBeGreaterThanOrEqual(10);
    expect(done.completedBatches).toBe(done.totalBatches);
    expect(done.pagesCovered).toBe('1-10 of 10');
    expect(mockSummaries.size).toBe(1);
    expect(mockNotifications.some((n) => n.type === 'summary_ready')).toBe(true);
  });

  it('handles 100+ batches hierarchically with stubbed model so every merge fits TPM', async () => {
    mockPageCount = 110;
    docA.pageCount = 110;
    mockPages = Array.from({ length: 110 }, (_, idx) => ({
      page: idx + 1,
      text: `Page ${idx + 1} detailed theory: `.concat('Key ML principle. '.repeat(85)),
    }));

    const { batches } = batchPagesByTokenLimit(mockPages, {
      startPage: 1,
      endPage: 110,
      maxTokens: 450,
    });
    expect(batches.length).toBeGreaterThanOrEqual(100);

    const groups = groupSummariesForReduce(
      batches.map((b) => ({ startPage: b.startPage, endPage: b.endPage, summary: 'S'.repeat(400) })),
      1000,
    );
    expect(groups.length).toBeGreaterThan(1);

    const { job } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    const done = await processSummaryJob({
      summaryJobId: job._id,
      userId: userA,
      documentId: docA._id,
      maxBatchTokens: 450,
      maxReduceTokens: 1000,
    });

    expect(done.status).toBe('completed');
    expect(done.totalBatches).toBeGreaterThanOrEqual(100);
    expect(done.completedBatches).toBe(done.totalBatches);
    expect(done.reduceLevel).toBeGreaterThanOrEqual(1);
    expect(done.pagesCovered).toBe('1-110 of 110');
  });

  it('honors 429 retry-after, pauses without losing progress, and resumes without redoing finished batches', async () => {
    let calls = 0;
    const scheduleResume = vi.fn(async () => {});
    const groqCreate = vi.fn(async ({ messages }) => {
      calls += 1;
      if (calls === 2) {
        const err = new Error('Rate limit exceeded');
        err.status = 429;
        err.headers = { 'retry-after': '7' };
        throw err;
      }
      const isJson = /valid JSON/i.test(messages[0].content);
      return {
        model: 'openai/gpt-oss-20b',
        usage: { total_tokens: 150 },
        choices: [
          {
            message: {
              content: isJson
                ? JSON.stringify({ summary: 'Full cohesive summary', keyPoints: ['Point A'] })
                : `Notes call ${calls}`,
            },
          },
        ],
      };
    });
    setSummaryGroqClientForTests({ chat: { completions: { create: groqCreate } } });

    const { job } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'range',
      startPage: 1,
      endPage: 4,
      enqueueFn: null,
    });

    const paused = await processSummaryJob({
      summaryJobId: job._id,
      userId: userA,
      documentId: docA._id,
      maxBatchTokens: 500,
      scheduleResume,
    });

    expect(paused.status).toBe('paused');
    expect(paused.completedBatches).toBe(1);
    expect(paused.summaryId).toBeNull();
    expect(mockSummaries.size).toBe(0);
    expect(scheduleResume).toHaveBeenCalledWith(7000, 1);

    // Worker restart simulation: reset limiter & resume same job -> picks up at batch 2!
    __resetGroqLimiterForTest();
    const resumed = await processSummaryJob({
      summaryJobId: job._id,
      userId: userA,
      documentId: docA._id,
      maxBatchTokens: 500,
    });

    expect(resumed.status).toBe('completed');
    expect(resumed.completedBatches).toBe(resumed.totalBatches);
    expect(mockSummaries.size).toBe(1);
    // Batch 1 was NOT re-executed
    expect(resumed.batches[0].partialSummary).toBe('Notes call 1');
  });

  it('pauses on daily quota without scheduling immediate retry or saving partial summary', async () => {
    const scheduleResume = vi.fn(async () => {});
    const groqCreate = vi.fn(async () => {
      const err = new Error('Rate limit reached per day (RPD)');
      err.status = 429;
      throw err;
    });
    setSummaryGroqClientForTests({ chat: { completions: { create: groqCreate } } });

    const { job } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    const paused = await processSummaryJob({
      summaryJobId: job._id,
      userId: userA,
      documentId: docA._id,
      scheduleResume,
    });

    expect(paused.status).toBe('paused');
    expect(paused.resumeAt).toBeInstanceOf(Date);
    expect(paused.summaryId).toBeNull();
    expect(mockSummaries.size).toBe(0);
    // Daily quota schedules a delayed auto-resume (NOT an immediate retry!) so it resumes without manual click
    expect(scheduleResume).toHaveBeenCalledWith(3600000, 1);
  });

  it('stops cleanly when cancelled or when document is deleted mid-job', async () => {
    const { job: cancelJob } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    cancelJob.status = 'cancelled';
    await cancelJob.save();

    const cancelledResult = await processSummaryJob({
      summaryJobId: cancelJob._id,
      userId: userA,
      documentId: docA._id,
    });
    expect(cancelledResult.status).toBe('cancelled');
    expect(mockSummaries.size).toBe(0);

    // Deleted doc mid-job
    const { job: orphanJob } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    mockDocs.delete(String(docA._id));
    const failedResult = await processSummaryJob({
      summaryJobId: orphanJob._id,
      userId: userA,
      documentId: docA._id,
    });
    expect(failedResult.status).toBe('failed');
    expect(failedResult.error).toMatch(/deleted/i);
    expect(mockSummaries.size).toBe(0);
  });

  it('reports textless (scanned/blank) pages instead of claiming they were summarized', async () => {
    mockPageCount = 5;
    docA.pageCount = 5;
    mockPages = [
      { page: 1, text: 'Intro to supervised learning with labeled datasets.' },
      { page: 2, text: '   ' },
      { page: 3, text: 'Linear regression minimizes mean squared error.' },
      { page: 4, text: '' },
      { page: 5, text: 'Transformers use scaled dot-product self-attention.' },
    ];

    const { job } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    const done = await processSummaryJob({
      summaryJobId: job._id,
      userId: userA,
      documentId: docA._id,
    });

    expect(done.status).toBe('completed');
    expect(done.textlessPages).toEqual([2, 4]);
    const saved = mockSummaries.get(String(done.summaryId));
    expect(saved.textlessPages).toEqual([2, 4]);
    expect(saved.pagesCovered).toBe('1-5 of 5');
  });

  it('rejects cross-user document access with 404 and serves cached completed summary', async () => {
    await expect(
      createSummaryJob({
        userId: userB,
        documentId: docA._id,
        scope: 'whole',
        enqueueFn: null,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });

    const { job: j1 } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    const done1 = await processSummaryJob({
      summaryJobId: j1._id,
      userId: userA,
      documentId: docA._id,
    });
    expect(done1.status).toBe('completed');

    // Second request hits finished summary cache immediately
    const { job: j2, cached } = await createSummaryJob({
      userId: userA,
      documentId: docA._id,
      scope: 'whole',
      enqueueFn: null,
    });
    expect(cached).toBe(true);
    expect(j2.status).toBe('completed');
    expect(j2.cacheHit).toBe(true);
    expect(j2.callCount).toBe(0);
  });
});
