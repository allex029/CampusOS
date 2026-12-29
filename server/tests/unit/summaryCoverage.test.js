import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

const mockCache = new Map();
const mockDocs = new Map();
const mockJobs = new Map();
const mockSummaries = new Map();
let mockPages = [];
let mockPageCount = 0;

function makeJob(data) {
  const _id = data._id || new mongoose.Types.ObjectId();
  return {
    _id,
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
  };
}

vi.mock('../../src/services/cache.service.js', () => ({
  getCache: vi.fn(async (k) => mockCache.get(k) ?? null),
  setCache: vi.fn(async (k, v) => {
    mockCache.set(k, v);
    return true;
  }),
  buildSummaryKey: ({ userId, docVersion, startPage, endPage, provider, model, promptVersion }) =>
    `sum:${userId}:${docVersion}:${startPage}-${endPage}:${provider}:${model}:${promptVersion}`,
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
      const _id = new mongoose.Types.ObjectId();
      const s = { _id, ...data };
      mockSummaries.set(String(_id), s);
      return s;
    }),
    findOne: vi.fn(async ({ _id }) => mockSummaries.get(String(_id)) || null),
    findById: vi.fn(async (id) => mockSummaries.get(String(id)) || null),
  },
}));

vi.mock('../../src/models/SummaryJob.js', () => ({
  SummaryJob: {
    findOne: vi.fn(({ _id, userId }) => {
      const j = mockJobs.get(String(_id));
      const matched = j && (!userId || String(j.userId) === String(userId)) ? j : null;
      const promise = Promise.resolve(matched);
      promise.select = () => Promise.resolve(matched);
      return promise;
    }),
  },
}));

import {
  computeMapMaxTokens,
  detectMissingSections,
  extractSectionHeadings,
  processSummaryJob,
} from '../../src/services/summary.service.js';
import {
  resetSummaryProviderOverrideForTests,
  setSummaryProviderOverrideForTests,
} from '../../src/services/summaryProvider.service.js';

describe('Summary 8/8 chapter coverage fix', () => {
  beforeEach(() => {
    mockCache.clear();
    mockDocs.clear();
    mockJobs.clear();
    mockSummaries.clear();
  });

  afterEach(() => {
    resetSummaryProviderOverrideForTests();
  });

  it('scales map maxTokens proportionally to batch estimatedTokens (600..1100)', () => {
    expect(computeMapMaxTokens({ estimatedTokens: 400 })).toBe(600);
    expect(computeMapMaxTokens({ estimatedTokens: 1500 })).toBe(900);
    expect(computeMapMaxTokens({ estimatedTokens: 3000 })).toBe(1100);
  });

  it('extracts chapter headings and catches dropped sections like Trees & Boosting', () => {
    const batch1 = {
      index: 0,
      startPage: 1,
      endPage: 2,
      text: '[Page 1]\n# Linear Regression\nOrdinary least squares minimizes squared error.\n[Page 2]\n# Logistic Regression\nUses sigmoid probability output.',
      partialSummary: 'Covers Linear Regression and Logistic Regression.',
    };
    const batch2 = {
      index: 1,
      startPage: 3,
      endPage: 4,
      text: '[Page 3]\n# Support Vector Machines\nMaximizes margin between classes.\n[Page 4]\n# Decision Trees & Gradient Boosting\nTrees split on Gini/entropy; gradient boosting combines weak learners.',
      partialSummary: 'SVM maximizes margin. Decision Trees split nodes and Boosting ensembles trees.',
    };

    const headings2 = extractSectionHeadings(batch2.text);
    expect(headings2.some((h) => /Support Vector/i.test(h))).toBe(true);
    expect(headings2.some((h) => /Decision Trees/i.test(h))).toBe(true);

    const missing = detectMissingSections({
      batches: [batch1, batch2],
      summaryText: 'This guide covers linear regression, logistic regression, and support vector machines.',
      keyPoints: ['OLS minimizes squared residuals.', 'SVM maximizes separating margin.'],
    });

    expect(missing).toHaveLength(1);
    expect(missing[0].startPage).toBe(3);
    expect(missing[0].endPage).toBe(4);
    expect(missing[0].headings.join(' ')).toMatch(/Decision Trees|Boosting/i);

    const noneMissing = detectMissingSections({
      batches: [batch1, batch2],
      summaryText:
        'Covers linear regression, logistic regression, support vector machines, decision trees, and gradient boosting.',
      keyPoints: [],
    });
    expect(noneMissing).toHaveLength(0);
  });

  it('runs exactly one targeted repair pass when synthesis drops Trees/Boosting and restores them', async () => {
    const userId = new mongoose.Types.ObjectId();
    const docId = new mongoose.Types.ObjectId();
    mockDocs.set(String(docId), {
      _id: docId,
      userId,
      name: 'AIML_Study_Guide.pdf',
      fileId: new mongoose.Types.ObjectId(),
      status: 'ready',
      pageCount: 4,
      checksum: 'abc123def456',
    });

    mockPageCount = 4;
    const filler = 'Detailed lecture derivation, worked examples, complexity analysis, and practical considerations for exams. ';
    mockPages = [
      { page: 1, text: `# Linear Regression\nModels continuous targets with OLS. ${filler.repeat(3)}` },
      { page: 2, text: `# Logistic Regression\nModels binary probabilities using sigmoid. ${filler.repeat(3)}` },
      { page: 3, text: `# Support Vector Machines\nFinds maximum-margin hyperplanes. ${filler.repeat(3)}` },
      { page: 4, text: `# Decision Trees and Boosting\nSplits by entropy and ensembles weak learners. ${filler.repeat(3)}` },
    ];

    const job = makeJob({
      userId,
      documentId: docId,
      documentName: 'AIML_Study_Guide.pdf',
      docVersion: 'abc123def456',
      scope: 'whole',
      startPage: 1,
      endPage: 4,
      totalDocPages: 4,
      provider: 'nvidia',
      model: 'mock-nvidia',
      status: 'queued',
      phase: 'batching',
    });
    mockJobs.set(String(job._id), job);

    const recordedCalls = [];
    setSummaryProviderOverrideForTests({
      name: 'nvidia',
      model: 'mock-nvidia',
      async complete({ messages, jsonMode, maxTokens }) {
        recordedCalls.push({ messages, jsonMode, maxTokens });
        const joined = messages.map((m) => m.content).join('\n');

        // Map calls
        if (!jsonMode) {
          expect(maxTokens).toBeGreaterThanOrEqual(600);
          return {
            content: `Notes covering: ${joined.slice(0, 120)}`,
            provider: 'nvidia',
            model: 'mock-nvidia',
            tokensUsed: 120,
          };
        }

        // Targeted repair call
        if (/Repair the study summary/i.test(joined)) {
          expect(joined).toMatch(/Decision Trees and Boosting/i);
          return {
            content: JSON.stringify({
              summary:
                'Covers Linear Regression, Logistic Regression, Support Vector Machines, and Decision Trees and Boosting.',
              keyPoints: [
                'Linear Regression uses OLS.',
                'Logistic Regression uses sigmoid.',
                'SVM finds max-margin hyperplanes.',
                'Decision Trees split by entropy; Boosting ensembles weak learners.',
              ],
            }),
            provider: 'nvidia',
            model: 'mock-nvidia',
            tokensUsed: 180,
          };
        }

        // Initial synthesis intentionally omits Decision Trees and Boosting!
        return {
          content: JSON.stringify({
            summary: 'Covers Linear Regression, Logistic Regression, and Support Vector Machines.',
            keyPoints: ['Linear Regression uses OLS.', 'SVM finds max-margin hyperplanes.'],
          }),
          provider: 'nvidia',
          model: 'mock-nvidia',
          tokensUsed: 150,
        };
      },
    });

    const finished = await processSummaryJob({
      summaryJobId: job._id,
      userId,
      documentId: docId,
      maxBatchTokens: 40, // Forces multiple batches so pages 3-4 are distinct from 1-2
      maxReduceTokens: 1600,
    });

    expect(finished.status).toBe('completed');
    const saved = mockSummaries.get(String(finished.summaryId));
    expect(saved.summary).toMatch(/Decision Trees and Boosting/i);
    expect(saved.keyPoints.join(' ')).toMatch(/Boosting/i);

    const repairCalls = recordedCalls.filter((c) =>
      /Repair the study summary/i.test(c.messages.map((m) => m.content).join('\n')),
    );
    expect(repairCalls).toHaveLength(1);
  });
});
