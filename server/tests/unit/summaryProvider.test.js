import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

const mockCache = new Map();
const mockDocs = new Map();
const mockJobs = new Map();
const mockSummaries = new Map();
let mockPages = [];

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
    resumeAttempt: 0,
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
    pageCount: mockPages.length,
    pages: mockPages,
  })),
}));

vi.mock('../../src/services/notification.service.js', () => ({
  createNotificationOnce: vi.fn(async () => ({ created: true })),
}));

vi.mock('../../src/models/Document.js', () => ({
  Document: {
    findOne: vi.fn(async ({ _id, userId }) => {
      const d = mockDocs.get(String(_id));
      return d && String(d.userId) === String(userId) ? d : null;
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
      const s = { _id: id, ...data, toJSON: () => ({ ...data, id: String(id) }) };
      mockSummaries.set(String(id), s);
      return s;
    }),
    findOne: vi.fn(async ({ _id, userId }) => {
      const s = mockSummaries.get(String(_id));
      return s && String(s.userId) === String(userId) ? s : null;
    }),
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
      const p = Promise.resolve(matched);
      p.select = async () => matched;
      return p;
    }),
    find: vi.fn((query = {}) => {
      const list = [];
      for (const j of mockJobs.values()) {
        if (query.status && j.status !== query.status) continue;
        if (query.$or) {
          const ok = query.$or.some((c) => {
            if (c.resumeAt === null) return !j.resumeAt;
            if (c.resumeAt?.$lte) return j.resumeAt && new Date(j.resumeAt) <= new Date(c.resumeAt.$lte);
            return false;
          });
          if (!ok) continue;
        }
        list.push(j);
      }
      return {
        sort() {
          return this;
        },
        limit: async (n) => list.slice(0, n),
      };
    }),
    findOneAndUpdate: vi.fn(async (query, update) => {
      const j = mockJobs.get(String(query._id));
      if (!j || (query.status && j.status !== query.status)) return null;
      if (update.$set) Object.assign(j, update.$set);
      return j;
    }),
  },
}));

import { buildSummaryJobId } from '../../src/jobs/constants.js';
import {
  __resetNvidiaLimiterForTest,
  reserveNvidiaBudget,
} from '../../src/services/llmLimiter.service.js';
import {
  PacingPauseError,
  createNvidiaProvider,
  invokeSummaryWithFallback,
  resetSummaryProviderOverrideForTests,
  resolveSummaryProviderConfig,
  setSummaryProviderOverrideForTests,
  stripThinkingBlocks,
} from '../../src/services/summaryProvider.service.js';
import {
  buildFinalSummaryMessages,
  buildMapMessages,
  createSummaryJob,
  processSummaryJob,
  sweepPausedSummaryJobs,
} from '../../src/services/summary.service.js';

describe('NVIDIA Summary Provider, Auto-Resume, Dedup & Reduce Integrity', () => {
  const userId = String(new mongoose.Types.ObjectId());
  let doc;

  beforeEach(() => {
    mockCache.clear();
    mockDocs.clear();
    mockJobs.clear();
    mockSummaries.clear();
    __resetNvidiaLimiterForTest();
    resetSummaryProviderOverrideForTests();

    doc = {
      _id: new mongoose.Types.ObjectId(),
      userId,
      name: 'aiml-study-guide.pdf',
      fileId: new mongoose.Types.ObjectId(),
      status: 'ready',
      pageCount: 8,
      checksum: 'e4f5a0b809392271abcdef',
      updatedAt: new Date(),
    };
    mockDocs.set(String(doc._id), doc);
    mockPages = Array.from({ length: 8 }, (_, idx) => ({
      page: idx + 1,
      text: `Chapter ${idx + 1} content about machine learning concept ${idx + 1}. `.repeat(30),
    }));
  });

  afterEach(() => {
    resetSummaryProviderOverrideForTests();
  });

  it('selects NVIDIA or Groq provider config and generates unique resume job IDs', () => {
    expect(resolveSummaryProviderConfig({ provider: 'nvidia', fallback: 'none' })).toMatchObject({
      provider: 'nvidia',
      fallback: 'none',
    });
    expect(resolveSummaryProviderConfig({ provider: 'groq', fallback: 'groq' })).toMatchObject({
      provider: 'groq',
      fallback: 'groq',
    });
    expect(buildSummaryJobId('abc123', 0)).toBe('sum-abc123');
    expect(buildSummaryJobId('abc123', 2)).toBe('sum-abc123-r2');
  });

  it('uses separate NVIDIA RPM limiter independently of Groq', async () => {
    const first = await reserveNvidiaBudget({ model: 'm-test', rpmLimit: 2 });
    const second = await reserveNvidiaBudget({ model: 'm-test', rpmLimit: 2 });
    const third = await reserveNvidiaBudget({ model: 'm-test', rpmLimit: 2 });
    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(false);
    expect(third.reason).toBe('minute');
  });

  it('honors retry-after on NVIDIA 429 and strips <think> blocks', async () => {
    const provider = createNvidiaProvider({
      apiKey: 'nvapi-test-only',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      maxRetries: 0,
      fetchImpl: async () =>
        new Response(JSON.stringify({ error: { message: 'Rate limited' } }), {
          status: 429,
          headers: { 'retry-after': '12' },
        }),
    });

    await expect(
      provider.complete({ messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toMatchObject({
      name: 'PacingPauseError',
      reason: 'minute',
      provider: 'nvidia',
      delayMs: 12_000,
    });

    expect(stripThinkingBlocks('<think>internal reasoning</think>{"summary":"ok","keyPoints":["a"]}')).toBe(
      '{"summary":"ok","keyPoints":["a"]}',
    );
  });

  it('handles NVIDIA exhausted credits (402 and 403) with a clear non-retryable error', async () => {
    for (const status of [402, 403]) {
      const provider = createNvidiaProvider({
        apiKey: 'nvapi-test-only',
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        maxRetries: 2,
        fetchImpl: async () =>
          new Response(JSON.stringify({ detail: 'Credits exhausted' }), { status }),
      });

      await expect(
        provider.complete({ messages: [{ role: 'user', content: 'hi' }] }),
      ).rejects.toMatchObject({
        code: 'SUMMARY_CREDITS_EXHAUSTED',
        statusCode: 503,
      });
    }
  });

  it('falls back to Groq ONLY when fallback provider is configured', async () => {
    const failingPrimary = {
      name: 'nvidia',
      model: 'nvidia-model',
      complete: vi.fn(async () => {
        throw new Error('NVIDIA unavailable');
      }),
    };
    const groqFallback = {
      name: 'groq',
      model: 'groq-model',
      complete: vi.fn(async () => ({
        content: 'fallback ok',
        provider: 'groq',
        model: 'groq-model',
        tokensUsed: 42,
      })),
    };

    // No fallback -> throws
    await expect(
      invokeSummaryWithFallback({
        primary: failingPrimary,
        fallback: null,
        messages: [{ role: 'user', content: 'test' }],
      }),
    ).rejects.toThrow('NVIDIA unavailable');

    // With SUMMARY_FALLBACK=groq -> invokes fallback
    const res = await invokeSummaryWithFallback({
      primary: failingPrimary,
      fallback: groqFallback,
      messages: [{ role: 'user', content: 'test' }],
    });
    expect(res.provider).toBe('groq');
    expect(res.content).toBe('fallback ok');
    expect(groqFallback.complete).toHaveBeenCalledTimes(1);
  });

  it('deduplicates active summary jobs for the same user, document, version, and page range', async () => {
    const enqueueFn = vi.fn(async () => ({ id: 'sum-job-1' }));

    const first = await createSummaryJob({
      userId,
      documentId: String(doc._id),
      scope: 'whole',
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      enqueueFn,
    });
    expect(first.deduplicated).toBe(false);
    expect(enqueueFn).toHaveBeenCalledTimes(1);

    const second = await createSummaryJob({
      userId,
      documentId: String(doc._id),
      scope: 'whole',
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      enqueueFn,
    });
    expect(second.deduplicated).toBe(true);
    expect(String(second.job._id)).toBe(String(first.job._id));
    expect(enqueueFn).toHaveBeenCalledTimes(1);
  });

  it('auto-schedules fresh resumeAttempt on pause and sweepPausedSummaryJobs resumes overdue jobs', async () => {
    const { job } = await createSummaryJob({
      userId,
      documentId: String(doc._id),
      scope: 'whole',
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    });

    const scheduled = [];
    setSummaryProviderOverrideForTests({
      name: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      complete: vi.fn(async () => {
        throw new PacingPauseError('minute', 5000, new Date(Date.now() + 5000), 'Paused', 'nvidia');
      }),
    });

    const paused = await processSummaryJob({
      summaryJobId: job._id,
      userId,
      documentId: doc._id,
      scheduleResume: async (delayMs, resumeAttempt) => {
        scheduled.push({ delayMs, resumeAttempt });
      },
    });

    expect(paused.status).toBe('paused');
    expect(paused.resumeAttempt).toBe(1);
    expect(scheduled).toEqual([{ delayMs: 5000, resumeAttempt: 1 }]);

    // Simulate restart after resumeAt has passed
    paused.resumeAt = new Date(Date.now() - 1000);
    await paused.save();
    const reEnqueued = [];
    const resumedCount = await sweepPausedSummaryJobs({
      enqueueFn: async (payload) => {
        reEnqueued.push(payload);
        return { id: buildSummaryJobId(payload.summaryJobId, payload.resumeAttempt) };
      },
    });

    expect(resumedCount).toBe(1);
    expect(paused.status).toBe('queued');
    expect(reEnqueued[0].resumeAttempt).toBe(2);
  });

  it('resumes at reduce phase without redoing saved batches or finished reduce nodes and keeps all pages', async () => {
    const { job } = await createSummaryJob({
      userId,
      documentId: String(doc._id),
      scope: 'whole',
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    });

    // Simulate an existing paused 4/4 job where batch notes were already saved by Groq
    const calls = [];
    setSummaryProviderOverrideForTests({
      name: 'nvidia',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      complete: vi.fn(async ({ messages, jsonMode }) => {
        const text = messages.map((m) => m.content).join('\n');
        calls.push({ jsonMode, text });
        if (jsonMode) {
          return {
            content: JSON.stringify({
              summary: 'Covers Chapters 1 through 8 completely.',
              keyPoints: ['Ch 1', 'Ch 2', 'Ch 3', 'Ch 4', 'Ch 5', 'Ch 6', 'Ch 7', 'Ch 8'],
            }),
            provider: 'nvidia',
            model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
            tokensUsed: 500,
          };
        }
        return {
          content: `Notes from ${text.match(/pages \d+-\d+/i)?.[0] || 'section'}`,
          provider: 'nvidia',
          model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
          tokensUsed: 300,
        };
      }),
    });

    // First run completes all map batches and saves them
    const done = await processSummaryJob({
      summaryJobId: job._id,
      userId,
      documentId: doc._id,
      maxBatchTokens: 1000,
      maxReduceTokens: 1200,
    });
    expect(done.status).toBe('completed');
    expect(done.completedBatches).toBe(done.totalBatches);

    // Check reduce & final prompts explicitly demand full page range coverage
    const reducePrompt = buildMapMessages({
      batch: { text: '[Pages 1-2]\nA\n\n[Pages 3-4]\nB', startPage: 1, endPage: 4 },
      batchIndex: 0,
      totalBatches: 2,
      documentName: 'aiml-study-guide.pdf',
      isReduceStep: true,
    });
    expect(reducePrompt[1].content).toMatch(/EVERY \[Pages X-Y\] block/i);

    const finalPrompt = buildFinalSummaryMessages({
      content: '[Pages 1-4]\nA\n\n[Pages 5-8]\nB',
      documentName: 'aiml-study-guide.pdf',
      startPage: 1,
      endPage: 8,
      isReduce: true,
    });
    expect(finalPrompt[1].content).toMatch(/EVERY \[Pages X-Y\] section/i);

    // Now test restarting mid-reduce on a pre-populated 4/4 job (0 map calls allowed!)
    const prePopulated = makeJobInstance({
      userId,
      documentId: doc._id,
      documentName: doc.name,
      docVersion: doc.checksum.slice(0, 16),
      scope: 'whole',
      startPage: 1,
      endPage: 8,
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      status: 'paused',
      phase: 'reducing',
      totalBatches: 2,
      completedBatches: 2,
      batches: [
        { index: 0, startPage: 1, endPage: 4, estimatedTokens: 800, status: 'done', partialSummary: 'Ch1 Ch2 Ch3 Ch4' },
        { index: 1, startPage: 5, endPage: 8, estimatedTokens: 800, status: 'done', partialSummary: 'Ch5 Ch6 Ch7 Ch8' },
      ],
      reduceLevel: 0,
      reduceNodes: [],
    });
    mockJobs.set(String(prePopulated._id), prePopulated);
    calls.length = 0;

    const resumed = await processSummaryJob({
      summaryJobId: prePopulated._id,
      userId,
      documentId: doc._id,
      maxBatchTokens: 1600,
      maxReduceTokens: 1200,
    });
    expect(resumed.status).toBe('completed');
    // Only the final synthesis JSON call ran — saved batches were reused!
    expect(calls.length).toBe(1);
    expect(calls[0].jsonMode).toBe(true);
    expect(calls[0].text).toContain('Ch1 Ch2 Ch3 Ch4');
    expect(calls[0].text).toContain('Ch5 Ch6 Ch7 Ch8');
  });

  it('retries compatibility downgrades on HTTP 400 even when maxRetries is 0', async () => {
    let callCount = 0;
    const provider = createNvidiaProvider({
      apiKey: 'nvapi-test-key',
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      maxRetries: 0,
      fetchImpl: async (_url, init) => {
        callCount += 1;
        const body = JSON.parse(init.body);
        if (callCount === 1) {
          expect(body.chat_template_kwargs).toEqual({ enable_thinking: false });
          return {
            ok: false,
            status: 400,
            headers: new Headers(),
            text: async () => JSON.stringify({ error: { message: 'Extra inputs are not permitted: chat_template_kwargs' } }),
          };
        }
        expect(body.chat_template_kwargs).toBeUndefined();
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => ({
            choices: [{ message: { content: '{"summary":"ok","keyPoints":["p1"]}' } }],
            usage: { total_tokens: 42 },
          }),
        };
      },
    });

    const out = await provider.complete({
      messages: [{ role: 'user', content: 'Summarize' }],
      jsonMode: true,
    });
    expect(callCount).toBe(2);
    expect(out.content).toContain('"summary":"ok"');
  });
});
