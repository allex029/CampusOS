import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';

const mockPastPapers = new Map();
const mockSubjects = new Map();
const mockMockTests = new Map();
const mockMcqSets = new Map();
const mockDocs = new Map();
const mockGridFs = new Map();
let mockExtractedPages = [];
let mockExtractedPageCount = 2;

function createDocWrapper(map, initial) {
  const _id = initial._id || new mongoose.Types.ObjectId();
  const obj = {
    ...initial,
    _id,
    createdAt: initial.createdAt || new Date(),
    updatedAt: initial.updatedAt || new Date(),
    async save() {
      this.updatedAt = new Date();
      map.set(String(this._id), this);
      return this;
    },
    toJSON() {
      const { _id: id, save: _s, toJSON: _t, ...rest } = this;
      return {
        ...rest,
        id: String(id),
        userId: rest.userId ? String(rest.userId) : undefined,
        subjectId: rest.subjectId ? String(rest.subjectId) : null,
        documentId: rest.documentId ? String(rest.documentId) : null,
        mcqSetId: rest.mcqSetId ? String(rest.mcqSetId) : null,
        fileId: rest.fileId ? String(rest.fileId) : undefined,
      };
    },
  };
  return obj;
}

vi.mock('../../src/services/gridfs.service.js', () => ({
  uploadBuffer: vi.fn(async ({ buffer, filename }) => {
    const fileId = new mongoose.Types.ObjectId();
    mockGridFs.set(String(fileId), { buffer, filename });
    return { fileId, length: buffer.length };
  }),
  downloadBuffer: vi.fn(async (fileId) => {
    const entry = mockGridFs.get(String(fileId));
    return entry ? entry.buffer : Buffer.from('%PDF-1.4 stub');
  }),
  deleteFile: vi.fn(async (fileId) => {
    const existed = mockGridFs.delete(String(fileId));
    return existed;
  }),
}));

vi.mock('../../src/services/pdf.service.js', () => ({
  extractPdfPages: vi.fn(async () => ({
    pageCount: mockExtractedPageCount,
    pages: mockExtractedPages,
    totalChars: 250,
  })),
}));

vi.mock('../../src/models/Subject.js', () => ({
  Subject: {
    findOne: vi.fn(async ({ _id, userId }) => {
      const s = mockSubjects.get(String(_id));
      return s && String(s.userId) === String(userId) ? s : null;
    }),
  },
}));

vi.mock('../../src/models/PastPaper.js', () => ({
  PastPaper: {
    create: vi.fn(async (data) => {
      const doc = createDocWrapper(mockPastPapers, data);
      mockPastPapers.set(String(doc._id), doc);
      return doc;
    }),
    findOne: vi.fn(async ({ _id, userId }) => {
      const p = mockPastPapers.get(String(_id));
      return p && String(p.userId) === String(userId) ? p : null;
    }),
    find: vi.fn(async ({ _id, userId }) => {
      const allowed = _id?.$in ? new Set(_id.$in.map(String)) : null;
      return [...mockPastPapers.values()].filter(
        (p) => String(p.userId) === String(userId) && (!allowed || allowed.has(String(p._id))),
      );
    }),
    deleteOne: vi.fn(async ({ _id, userId }) => {
      const p = mockPastPapers.get(String(_id));
      if (p && String(p.userId) === String(userId)) {
        mockPastPapers.delete(String(_id));
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    }),
    updateMany: vi.fn(async ({ _id, userId }, { $set }) => {
      const allowed = new Set((_id?.$in || []).map(String));
      for (const p of mockPastPapers.values()) {
        if (String(p.userId) === String(userId) && allowed.has(String(p._id))) {
          Object.assign(p, $set);
        }
      }
      return { modifiedCount: allowed.size };
    }),
  },
}));

vi.mock('../../src/models/Document.js', () => ({
  Document: {
    findOne: vi.fn(async ({ _id, userId }) => {
      const d = mockDocs.get(String(_id));
      return d && String(d.userId) === String(userId) ? d : null;
    }),
  },
}));

vi.mock('../../src/models/McqSet.js', () => ({
  McqSet: {
    findOne: vi.fn(async ({ _id, userId }) => {
      const m = mockMcqSets.get(String(_id));
      return m && String(m.userId) === String(userId) ? m : null;
    }),
  },
}));

vi.mock('../../src/models/MockTest.js', () => ({
  MockTest: {
    create: vi.fn(async (data) => {
      const doc = createDocWrapper(mockMockTests, data);
      mockMockTests.set(String(doc._id), doc);
      return doc;
    }),
    findOne: vi.fn(async ({ _id, userId }) => {
      const t = mockMockTests.get(String(_id));
      return t && String(t.userId) === String(userId) ? t : null;
    }),
    find: vi.fn(({ userId, status }) => {
      const results = [...mockMockTests.values()].filter(
        (t) => String(t.userId) === String(userId) && (!status || t.status === status),
      );
      return {
        sort() { return this; },
        skip() { return this; },
        limit: async () => results,
      };
    }),
    countDocuments: vi.fn(async ({ userId, status }) => {
      return [...mockMockTests.values()].filter(
        (t) => String(t.userId) === String(userId) && (!status || t.status === status),
      ).length;
    }),
  },
}));

import { buildCalendarIcs, escapeIcsText, formatIcsUtc } from '../../src/services/icsExport.service.js';
import {
  buildFlashcardsPdfBuffer,
  buildSummaryPdfBuffer,
  toSafeDownloadFilename,
} from '../../src/services/pdfExport.service.js';
import {
  analyzePastPapers,
  createPastPaper,
  deletePastPaper,
  groundAnalysisCitations,
  resetPastPaperProviderForTests,
  setPastPaperProviderForTests,
} from '../../src/services/pastPaper.service.js';
import {
  createMockTest,
  getMockTestById,
  listMockTests,
  saveMockTestAnswers,
  submitMockTest,
} from '../../src/services/mockTest.service.js';

describe('RFC 5545 .ics calendar export', () => {
  it('generates valid CRLF VCALENDAR with UTC timestamps and escaped text', () => {
    const ics = buildCalendarIcs({
      now: new Date('2026-12-01T10:00:00.000Z'),
      exams: [
        {
          id: 'ex1',
          title: 'OS Midterm, Part 1; Theory',
          startsAt: '2026-12-15T09:30:00.000Z',
          location: 'Hall A, Block 2; Floor 1',
          subjectId: { code: 'CS301', name: 'Operating Systems' },
        },
      ],
      assignments: [
        {
          id: 'as1',
          title: 'Lab 3: Deadlocks',
          description: 'Line 1\nLine 2; note, check \\path',
          dueAt: '2026-12-10T18:00:00.000Z',
          priority: 'high',
          status: 'pending',
          subjectId: { code: 'CS301', name: 'Operating Systems' },
        },
      ],
    });

    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('VERSION:2.0\r\n');
    expect(ics).toContain('PRODID:-//CampusOS//Calendar//EN\r\n');
    expect(ics).toContain('BEGIN:VEVENT\r\n');
    expect(ics).toContain('UID:exam-ex1@campusos\r\n');
    expect(ics).toContain('DTSTART:20261215T093000Z\r\n');
    expect(ics).toContain('DTEND:20261215T113000Z\r\n');
    expect(ics).toContain('SUMMARY:OS Midterm\\, Part 1\\; Theory (CS301)\r\n');
    expect(ics).toContain('LOCATION:Hall A\\, Block 2\\; Floor 1\r\n');
    expect(ics).toContain('UID:assignment-as1@campusos\r\n');
    expect(ics).toContain('DTEND:20261210T180000Z\r\n');
    expect(ics).toContain('PRIORITY:1\r\n');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);

    // Every line break must be CRLF (no bare LF)
    expect(ics.replace(/\r\n/g, '')).not.toContain('\n');
    expect(escapeIcsText('a;b,c\\d\ne')).toBe('a\\;b\\,c\\\\d\\ne');
    expect(formatIcsUtc('2026-01-05T03:04:05Z')).toBe('20260105T030405Z');
  });
});

describe('Pure PDF-1.4 export generator', () => {
  it('generates valid multi-page summary PDF starting with %PDF-1.4 and ending with %%EOF', () => {
    const longParagraph = Array.from(
      { length: 70 },
      (_, i) => `Sentence ${i + 1} explains virtual memory paging and TLB lookup mechanics.`,
    ).join(' ');

    const buf = buildSummaryPdfBuffer({
      documentName: 'OS_Unit_3_Notes.pdf',
      scope: 'whole',
      startPage: 1,
      endPage: 8,
      pagesCovered: '1-8 of 8',
      model: 'test-model',
      summary: longParagraph,
      keyPoints: ['Virtual memory decouples logical and physical addresses.', 'TLB speeds up translation.'],
      textlessPages: [7],
      createdAt: '2026-12-20T00:00:00.000Z',
    });

    const text = buf.toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('OS_Unit_3_Notes.pdf');
    expect(text).toContain('TLB speeds up translation.');
    expect(text).toContain('Page 1 of 2');
    expect(text).toContain('Page 2 of 2');
    expect(text).toContain('xref\n');
    expect(text).toContain('startxref\n');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(toSafeDownloadFilename('My File (2026).pdf', 'pdf')).toBe('My_File__2026.pdf');
  });

  it('generates valid flashcards deck PDF', () => {
    const buf = buildFlashcardsPdfBuffer(
      [
        {
          documentName: 'DBMS.pdf',
          page: 3,
          front: 'What is ACID?',
          back: 'Atomicity, Consistency, Isolation, and Durability.',
        },
      ],
      { filterLabel: 'DBMS.pdf' },
    );
    const text = buf.toString('latin1');
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('What is ACID?');
    expect(text).toContain('Atomicity, Consistency, Isolation, and Durability.');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });
});

describe('Past-Paper Analyzer service', () => {
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();

  beforeEach(() => {
    mockPastPapers.clear();
    mockSubjects.clear();
    mockGridFs.clear();
    mockExtractedPageCount = 2;
    mockExtractedPages = [
      { page: 1, text: 'Explain decision trees and entropy in machine learning.' },
      { page: 2, text: 'Compare gradient boosting with random forest classifiers.' },
    ];
  });

  afterEach(() => {
    resetPastPaperProviderForTests();
  });

  it('grounds citations strictly against uploaded paper metadata and drops invented refs', () => {
    const p1 = { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', name: 'ML_2024.pdf', pageCount: 2 };
    const raw = {
      repeatedQuestions: [
        {
          question: 'Explain decision trees.',
          occurrences: [
            { paperId: p1._id, paperName: 'SPOOFED_NAME.pdf', page: 1 },
            { paperId: 'bbbbbbbbbbbbbbbbbbbbbbbb', paperName: 'FAKE.pdf', page: 1 },
            { paperId: p1._id, paperName: 'ML_2024.pdf', page: 99 },
          ],
        },
        {
          question: 'Completely hallucinated question.',
          occurrences: [{ paperId: 'cccccccccccccccccccccccc', paperName: 'Ghost.pdf', page: 1 }],
        },
      ],
      importantTopics: [
        {
          topic: 'Boosting',
          frequency: 2,
          papers: [{ paperId: p1._id, paperName: 'WrongName.pdf', page: 2 }],
        },
      ],
    };

    const grounded = groundAnalysisCitations(raw, [p1]);
    expect(grounded.repeatedQuestions).toHaveLength(1);
    expect(grounded.repeatedQuestions[0].occurrences).toEqual([
      { paperId: p1._id, paperName: 'ML_2024.pdf', page: 1 },
    ]);
    expect(grounded.importantTopics[0].papers).toEqual([
      { paperId: p1._id, paperName: 'ML_2024.pdf', page: 2 },
    ]);
  });

  it('enforces ownership on analyze & delete and returns grounded analysis from provider', async () => {
    const paper = await createPastPaper({
      userId: userA,
      file: {
        buffer: Buffer.from('%PDF-1.4 sample'),
        sanitizedName: 'ML_Midterm_2025.pdf',
      },
      year: 2025,
      examType: 'Midterm',
    });

    // Cross-user analyze & delete must 404
    await expect(
      analyzePastPapers({ userId: userB, paperIds: [paper.id] }),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      deletePastPaper({ userId: userB, id: paper.id }),
    ).rejects.toMatchObject({ statusCode: 404 });

    setPastPaperProviderForTests({
      name: 'mock-llm',
      model: 'mock-v1',
      async complete() {
        return {
          content: JSON.stringify({
            repeatedQuestions: [
              {
                question: 'Explain decision trees and entropy.',
                occurrences: [
                  { paperId: paper.id, paperName: 'Fake.pdf', page: 1 },
                  { paperId: 'deadbeefdeadbeefdeadbeef', paperName: 'Ghost.pdf', page: 1 },
                ],
              },
            ],
            importantTopics: [
              {
                topic: 'Gradient Boosting',
                frequency: 2,
                papers: [{ paperId: paper.id, paperName: 'Fake.pdf', page: 2 }],
              },
            ],
          }),
          model: 'mock-v1',
          tokensUsed: 100,
        };
      },
    });

    const result = await analyzePastPapers({ userId: userA, paperIds: [paper.id] });
    expect(result.repeatedQuestions[0].occurrences).toEqual([
      { paperId: paper.id, paperName: 'ML_Midterm_2025.pdf', page: 1 },
    ]);
    expect(result.importantTopics[0].papers).toEqual([
      { paperId: paper.id, paperName: 'ML_Midterm_2025.pdf', page: 2 },
    ]);

    const deleted = await deletePastPaper({ userId: userA, id: paper.id });
    expect(deleted.deleted).toBe(true);
    expect(mockGridFs.size).toBe(0);
  });
});

describe('Mock Test service (server timer, answer hiding, auto-submit)', () => {
  const userA = new mongoose.Types.ObjectId();
  const userB = new mongoose.Types.ObjectId();
  let mcqSetId;

  beforeEach(() => {
    mockMockTests.clear();
    mockMcqSets.clear();
    mockDocs.clear();

    mcqSetId = new mongoose.Types.ObjectId();
    mockMcqSets.set(String(mcqSetId), {
      _id: mcqSetId,
      userId: userA,
      documentId: new mongoose.Types.ObjectId(),
      documentName: 'OS_Notes.pdf',
      title: 'OS Quiz',
      model: 'stub',
      questions: [
        {
          question: 'What is a semaphore?',
          options: ['A sync primitive', 'A GPU', 'A disk sector', 'A font'],
          correctIndex: 0,
          explanation: 'Semaphores coordinate concurrent process access.',
          page: 2,
          topic: 'Synchronization',
        },
        {
          question: 'Which condition is NOT a Coffman condition?',
          options: ['Mutual exclusion', 'Preemption allowed', 'Hold and wait', 'Circular wait'],
          correctIndex: 1,
          explanation: 'No preemption (not preemption allowed) is required for deadlock.',
          page: 5,
          topic: 'Deadlocks',
        },
      ],
    });
  });

  it('hides correctIndex & explanation while in_progress and enforces cross-user 404', async () => {
    const created = await createMockTest({
      userId: userA,
      mcqSetId: String(mcqSetId),
      durationMinutes: 15,
    });

    expect(created.status).toBe('in_progress');
    expect(created.score).toBeNull();
    expect(created.questions[0].correctIndex).toBeUndefined();
    expect(created.questions[0].explanation).toBeUndefined();

    // List also hides answers
    const listed = await listMockTests({ userId: userA });
    expect(listed.items[0].questions[0].correctIndex).toBeUndefined();

    // Cross-user access fails with 404
    await expect(getMockTestById({ userId: userB, id: created.id })).rejects.toMatchObject({
      statusCode: 404,
    });

    // Save draft answers
    const saved = await saveMockTestAnswers({
      userId: userA,
      id: created.id,
      answers: [0, 3],
    });
    expect(saved.answers).toEqual([0, 3]);
    expect(saved.questions[0].correctIndex).toBeUndefined();

    // Submit & grade
    const submitted = await submitMockTest({
      userId: userA,
      id: created.id,
      answers: [0, 1],
    });
    expect(submitted.status).toBe('submitted');
    expect(submitted.autoSubmitted).toBe(false);
    expect(submitted.score).toBe(2);
    expect(submitted.percentage).toBe(100);
    expect(submitted.questions[0].correctIndex).toBe(0);
    expect(submitted.questions[0].explanation).toBeTruthy();

    // Double submit rejected with 409
    await expect(
      submitMockTest({ userId: userA, id: created.id }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it('auto-submits on read/save/submit once expiresAt has passed and ignores late answers', async () => {
    const created = await createMockTest({
      userId: userA,
      mcqSetId: String(mcqSetId),
      durationMinutes: 10,
    });

    await saveMockTestAnswers({ userId: userA, id: created.id, answers: [0, -1] });

    const afterExpiry = new Date(new Date(created.expiresAt).getTime() + 5000);

    // Attempt to save answers after deadline -> 409 and auto-submits draft
    await expect(
      saveMockTestAnswers({
        userId: userA,
        id: created.id,
        answers: [0, 1],
        now: afterExpiry,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const fetched = await getMockTestById({ userId: userA, id: created.id, now: afterExpiry });
    expect(fetched.status).toBe('submitted');
    expect(fetched.autoSubmitted).toBe(true);
    expect(fetched.answers).toEqual([0, -1]); // Late [0, 1] was NOT accepted!
    expect(fetched.score).toBe(1);
    expect(fetched.percentage).toBe(50);
  });
});
