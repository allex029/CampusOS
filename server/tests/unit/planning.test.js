import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

const activeUserRef = {
  current: {
    id: '507f1f77bcf86cd799439011',
    timezone: 'Asia/Kolkata',
    attendanceThreshold: 75,
  },
};

vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: (req, _res, next) => {
    req.user = { ...activeUserRef.current };
    next();
  },
  requireAdmin: (_req, _res, next) => next(),
}));

import { createApp } from '../../src/app.js';
import { Assignment } from '../../src/models/Assignment.js';
import { AttendanceRecord } from '../../src/models/AttendanceRecord.js';
import { Document } from '../../src/models/Document.js';
import { Exam } from '../../src/models/Exam.js';
import { McqSet } from '../../src/models/McqSet.js';
import { RevisionPlan } from '../../src/models/RevisionPlan.js';
import { StudySession } from '../../src/models/StudySession.js';
import { Subject } from '../../src/models/Subject.js';
import * as cacheService from '../../src/services/cache.service.js';
import {
  aggregateWeakTopics,
  buildRevisionPlanDraft,
  computeAttendanceCalculator,
  computeSubjectTargetMetrics,
  deriveTopicLabel,
  saveRevisionPlan,
} from '../../src/services/planning.service.js';

function makeLeanChain(result) {
  return {
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(result),
    then: (onFulfilled, onRejected) => Promise.resolve(result).then(onFulfilled, onRejected),
  };
}

describe('Planning pure functions', () => {
  describe('computeSubjectTargetMetrics & computeAttendanceCalculator', () => {
    it('handles zero counted classes (including excused-only) cleanly', () => {
      const result = computeSubjectTargetMetrics({ present: 0, absent: 0, excused: 4 }, 75);
      expect(result).toEqual({
        totalClasses: 0,
        present: 0,
        absent: 0,
        excused: 4,
        percentage: null,
        meetsTarget: null,
        canMiss: 0,
        mustAttend: 0,
        unreachable: false,
        status: 'no_classes',
      });
    });

    it('calculates canMiss accurately when above target', () => {
      // 9/10 = 90%, target 75% -> can miss 2 (9/12 = 75%)
      const res = computeSubjectTargetMetrics({ present: 9, absent: 1, excused: 2 }, 75);
      expect(res.percentage).toBe(90);
      expect(res.totalClasses).toBe(10);
      expect(res.canMiss).toBe(2);
      expect(res.mustAttend).toBe(0);
      expect(res.meetsTarget).toBe(true);
      expect(res.status).toBe('safe');

      // 8/10 = 80%, target 75% -> 8/11 = 72.7% < 75%, so canMiss = 0
      const tight = computeSubjectTargetMetrics({ present: 8, absent: 2, excused: 0 }, 75);
      expect(tight.canMiss).toBe(0);
      expect(tight.mustAttend).toBe(0);
      expect(tight.status).toBe('safe');
    });

    it('calculates mustAttend accurately when below target', () => {
      // 2/4 = 50%, target 75% -> must attend 4 -> 6/8 = 75%
      const r1 = computeSubjectTargetMetrics({ present: 2, absent: 2, excused: 0 }, 75);
      expect(r1.canMiss).toBe(0);
      expect(r1.mustAttend).toBe(4);
      expect(r1.meetsTarget).toBe(false);
      expect(r1.status).toBe('at_risk');

      // 7/10 = 70%, target 80% -> must attend 5 -> 12/15 = 80%
      const r2 = computeSubjectTargetMetrics({ present: 7, absent: 3, excused: 1 }, 80);
      expect(r2.mustAttend).toBe(5);
      expect(r2.canMiss).toBe(0);
    });

    it('handles exact boundary accurately without floating point drift', () => {
      // 7/10 with target 70%
      const b1 = computeSubjectTargetMetrics({ present: 7, absent: 3, excused: 0 }, 70);
      expect(b1.meetsTarget).toBe(true);
      expect(b1.canMiss).toBe(0);
      expect(b1.mustAttend).toBe(0);
      expect(b1.status).toBe('safe');

      // 3/4 with target 75%
      const b2 = computeSubjectTargetMetrics({ present: 3, absent: 1, excused: 0 }, 75);
      expect(b2.meetsTarget).toBe(true);
      expect(b2.canMiss).toBe(0);
      expect(b2.mustAttend).toBe(0);
    });

    it('handles target === 100 cleanly for both perfect and missed records', () => {
      const perfect = computeSubjectTargetMetrics({ present: 6, absent: 0, excused: 1 }, 100);
      expect(perfect.meetsTarget).toBe(true);
      expect(perfect.canMiss).toBe(0);
      expect(perfect.mustAttend).toBe(0);
      expect(perfect.unreachable).toBe(false);
      expect(perfect.status).toBe('safe');

      const missed = computeSubjectTargetMetrics({ present: 6, absent: 1, excused: 0 }, 100);
      expect(missed.meetsTarget).toBe(false);
      expect(missed.canMiss).toBe(0);
      expect(missed.mustAttend).toBeNull();
      expect(missed.unreachable).toBe(true);
      expect(missed.status).toBe('unreachable');
    });

    it('aggregates multiple subjects and overall summary', () => {
      const calc = computeAttendanceCalculator({
        targetPercentage: 75,
        subjects: [
          { subjectId: 's1', name: 'Math', code: 'MA101', color: '#111111', present: 9, absent: 1, excused: 0 },
          { subjectId: 's2', name: 'CS', code: 'CS101', color: '#222222', present: 0, absent: 0, excused: 2 },
        ],
      });
      expect(calc.targetPercentage).toBe(75);
      expect(calc.subjects[0].canMiss).toBe(2);
      expect(calc.subjects[1].status).toBe('no_classes');
      expect(calc.overall.totalClasses).toBe(10);
      expect(calc.overall.canMiss).toBe(2);
      expect(calc.overall.excused).toBe(2);
    });
  });

  describe('aggregateWeakTopics', () => {
    it('aggregates per question index, preserves source page/doc, falls back to label, and sorts weakest-first', () => {
      const topics = aggregateWeakTopics([
        {
          _id: 'set-1',
          documentId: 'doc-1',
          documentName: 'ML Notes.pdf',
          questions: [
            { question: 'What is gradient boosting?', correctIndex: 1, page: 12, topic: '' },
            { question: 'Explain decision tree entropy.', correctIndex: 0, page: 8, topic: 'Decision Trees' },
            { question: 'What is bias-variance tradeoff?', correctIndex: 2, page: 5, topic: 'Bias-Variance' },
          ],
          attempts: [
            { answers: [0, 0, 2] }, // q0 wrong, q1 right, q2 right
            { answers: [2, 1, 2] }, // q0 wrong (0/2=0%), q1 wrong (1/2=50%), q2 right (2/2=100%)
            { answers: [1, 0, 0] }, // q0 right (1/3=33.33%), q1 right (2/3=66.67%), q2 wrong (2/3=66.67%)
          ],
        },
      ]);

      expect(topics).toHaveLength(3);
      // Sorted weakest-first
      expect(topics[0]).toMatchObject({
        mcqSetId: 'set-1',
        documentId: 'doc-1',
        documentName: 'ML Notes.pdf',
        questionIndex: 0,
        page: 12,
        totalAttempts: 3,
        wrongAttempts: 2,
        accuracy: 33.33,
      });
      expect(topics[0].topic).toBe('Gradient boosting');
      expect(topics[1].accuracy).toBe(66.67);
      expect(topics[2].accuracy).toBe(66.67);
    });

    it('breaks accuracy ties by most wrong attempts descending', () => {
      const topics = aggregateWeakTopics([
        {
          _id: 'set-2',
          documentId: 'doc-2',
          documentName: 'OS.pdf',
          questions: [
            { question: 'Mutex vs Semaphore', correctIndex: 0, page: 4, topic: 'Mutex' },
          ],
          attempts: [
            { answers: [1] },
            { answers: [0] }, // 1 wrong / 2 attempts = 50%
          ],
        },
        {
          _id: 'set-3',
          documentId: 'doc-2',
          documentName: 'OS.pdf',
          questions: [
            { question: 'Paging basics', correctIndex: 0, page: 20, topic: 'Paging' },
          ],
          attempts: [
            { answers: [1] },
            { answers: [1] },
            { answers: [1] },
            { answers: [0] },
            { answers: [0] },
            { answers: [0] }, // 3 wrong / 6 attempts = 50%
          ],
        },
      ]);

      expect(topics[0]).toMatchObject({ topic: 'Paging', accuracy: 50, wrongAttempts: 3, page: 20 });
      expect(topics[1]).toMatchObject({ topic: 'Mutex', accuracy: 50, wrongAttempts: 1, page: 4 });
    });

    it('derives concise label when explicit topic is missing', () => {
      expect(deriveTopicLabel({ topic: '  Backprop  ', question: 'ignored' })).toBe('Backprop');
      const longLabel = deriveTopicLabel({
        topic: '',
        question: 'Which of the following statements accurately describes how stochastic gradient descent updates parameters across mini-batches?',
      });
      expect(longLabel.length).toBeLessThanOrEqual(64);
      expect(longLabel.endsWith('...')).toBe(true);
    });
  });

  describe('buildRevisionPlanDraft', () => {
    it('prioritizes exams -> weak topics -> unfinished assignments and enforces daily hour cap with 45-90m blocks', () => {
      const draft = buildRevisionPlanDraft({
        startDate: '2026-12-30',
        days: 3,
        dailyHours: 3, // 180 min/day cap
        subjects: [
          { _id: 'subj-1', name: 'ML', code: 'CS401' },
          { _id: 'subj-2', name: 'OS', code: 'CS302' },
        ],
        documents: [{ _id: 'doc-1', subjectId: 'subj-1' }],
        exams: [
          { _id: 'exam-near', subjectId: 'subj-1', title: 'ML Midterm', startsAt: '2027-01-01T09:00:00.000Z' },
          { _id: 'exam-later', subjectId: 'subj-2', title: 'OS Quiz', startsAt: '2027-01-04T09:00:00.000Z' },
        ],
        weakTopics: [
          { documentId: 'doc-1', topic: 'Boosting', page: 14, accuracy: 25, wrongAttempts: 3 },
        ],
        assignments: [
          { _id: 'a-1', subjectId: 'subj-2', title: 'Lab 4', dueAt: '2027-01-02T23:59:00.000Z', priority: 'high', status: 'pending' },
          { _id: 'a-done', subjectId: 'subj-2', title: 'Lab 1', dueAt: '2026-12-31T23:59:00.000Z', priority: 'high', status: 'completed' },
        ],
      });

      expect(draft.items.length).toBeGreaterThan(0);
      // Priority order: exam items come first, then weak_topic, then unfinished
      const sources = draft.items.map((i) => i.source);
      const firstWeak = sources.indexOf('weak_topic');
      const firstUnfinished = sources.indexOf('unfinished');
      const lastExam = sources.lastIndexOf('exam');
      expect(lastExam).toBeLessThan(firstWeak);
      expect(firstWeak).toBeLessThan(firstUnfinished);

      // Completed assignment excluded
      expect(draft.items.some((i) => i.topic.includes('Lab 1'))).toBe(false);

      // Daily budget <= 180 min and block durations in [45, 90]
      const byDay = new Map();
      for (const item of draft.items) {
        expect(item.durationMinutes).toBeGreaterThanOrEqual(45);
        expect(item.durationMinutes).toBeLessThanOrEqual(90);
        byDay.set(item.date, (byDay.get(item.date) || 0) + item.durationMinutes);
      }
      for (const total of byDay.values()) {
        expect(total).toBeLessThanOrEqual(180);
      }
    });

    it('never invents fake exams or subjects when user has no tasks', () => {
      const draft = buildRevisionPlanDraft({
        startDate: '2026-12-30',
        days: 5,
        dailyHours: 2,
        exams: [],
        weakTopics: [],
        assignments: [],
        subjects: [],
        documents: [],
      });
      expect(draft.items).toEqual([]);
      expect(draft.summary.totalItems).toBe(0);
    });
  });
});

describe('Planning API endpoints & cross-user isolation', () => {
  const app = createApp();
  const USER_A = '507f1f77bcf86cd799439011';
  const USER_B = '507f1f77bcf86cd799439099';
  const SUBJ_A = '507f1f77bcf86cd799439022';
  const EXAM_A = '507f1f77bcf86cd799439033';
  const DOC_A = '507f1f77bcf86cd799439044';

  beforeEach(() => {
    vi.restoreAllMocks();
    activeUserRef.current = {
      id: USER_A,
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
    };
    vi.spyOn(cacheService, 'invalidateUserCaches').mockResolvedValue(true);
  });

  it('GET /api/v1/planning/weak-topics scopes strictly to req.user.id', async () => {
    const findSpy = vi.spyOn(McqSet, 'find').mockImplementation((filter) => {
      if (String(filter.userId) === USER_A) {
        return makeLeanChain([
          {
            _id: new mongoose.Types.ObjectId(),
            documentId: new mongoose.Types.ObjectId(DOC_A),
            documentName: 'Algo.pdf',
            questions: [{ question: 'Dijkstra complexity', correctIndex: 0, page: 7, topic: 'Dijkstra' }],
            attempts: [{ answers: [1] }],
          },
        ]);
      }
      return makeLeanChain([]);
    });

    const resA = await request(app).get('/api/v1/planning/weak-topics');
    expect(resA.status).toBe(200);
    expect(resA.body.data.topics).toHaveLength(1);
    expect(resA.body.data.topics[0]).toMatchObject({ topic: 'Dijkstra', page: 7, accuracy: 0 });
    expect(String(findSpy.mock.calls[0][0].userId)).toBe(USER_A);

    activeUserRef.current = { ...activeUserRef.current, id: USER_B };
    const resB = await request(app).get('/api/v1/planning/weak-topics');
    expect(resB.status).toBe(200);
    expect(resB.body.data.topics).toEqual([]);
  });

  it('GET /api/v1/planning/attendance-calculator respects target query param', async () => {
    vi.spyOn(Subject, 'find').mockReturnValue(
      makeLeanChain([{ _id: new mongoose.Types.ObjectId(SUBJ_A), name: 'Networks', code: 'CS305', color: '#3b82f6' }]),
    );
    vi.spyOn(AttendanceRecord, 'aggregate').mockResolvedValue([
      { _id: new mongoose.Types.ObjectId(SUBJ_A), present: 7, absent: 3, excused: 0 },
    ]);

    const res = await request(app).get('/api/v1/planning/attendance-calculator?target=80');
    expect(res.status).toBe(200);
    expect(res.body.data.targetPercentage).toBe(80);
    expect(res.body.data.subjects[0]).toMatchObject({
      percentage: 70,
      mustAttend: 5,
      canMiss: 0,
      status: 'at_risk',
    });
  });

  it('POST /api/v1/planning/revision-plan/generate rejects foreign examIds with 404', async () => {
    vi.spyOn(Exam, 'countDocuments').mockResolvedValue(0);

    const res = await request(app)
      .post('/api/v1/planning/revision-plan/generate')
      .send({ startDate: '2026-12-30', days: 5, dailyHours: 2, examIds: [EXAM_A] });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('POST /api/v1/planning/revision-plan/generate builds draft from user-owned records', async () => {
    vi.spyOn(Exam, 'find').mockReturnValue(
      makeLeanChain([
        { _id: new mongoose.Types.ObjectId(EXAM_A), subjectId: new mongoose.Types.ObjectId(SUBJ_A), title: 'ML Final', startsAt: new Date('2027-01-02T09:00:00.000Z') },
      ]),
    );
    vi.spyOn(Subject, 'find').mockReturnValue(
      makeLeanChain([{ _id: new mongoose.Types.ObjectId(SUBJ_A), name: 'ML', code: 'CS401' }]),
    );
    vi.spyOn(Assignment, 'find').mockReturnValue(makeLeanChain([]));
    vi.spyOn(Document, 'find').mockReturnValue(makeLeanChain([]));
    vi.spyOn(McqSet, 'find').mockReturnValue(makeLeanChain([]));

    const res = await request(app)
      .post('/api/v1/planning/revision-plan/generate')
      .send({ startDate: '2026-12-30', days: 4, dailyHours: 3 });

    expect(res.status).toBe(200);
    expect(res.body.data.items.length).toBeGreaterThan(0);
    expect(res.body.data.items[0].source).toBe('exam');
  });

  it('POST /api/v1/planning/revision-plan/save persists RevisionPlan, creates StudySessions, invalidates dashboard cache', async () => {
    const createdSessionId = new mongoose.Types.ObjectId();
    vi.spyOn(Subject, 'find').mockReturnValue(
      makeLeanChain([{ _id: new mongoose.Types.ObjectId(SUBJ_A), name: 'ML' }]),
    );
    vi.spyOn(Exam, 'countDocuments').mockResolvedValue(1);
    const sessionCreateSpy = vi.spyOn(StudySession, 'create').mockImplementation(async (payload) => ({
      _id: createdSessionId,
      ...payload,
      toJSON() {
        return { id: String(createdSessionId), ...payload, userId: String(payload.userId), subjectId: String(payload.subjectId) };
      },
    }));
    const planCreateSpy = vi.spyOn(RevisionPlan, 'create').mockImplementation(async (payload) =>
      new RevisionPlan({ _id: new mongoose.Types.ObjectId(), ...payload }),
    );
    const cacheSpy = vi.spyOn(cacheService, 'invalidateUserCaches').mockResolvedValue(true);

    const res = await request(app)
      .post('/api/v1/planning/revision-plan/save')
      .send({
        title: 'ML Week',
        dailyHours: 3,
        startDate: '2026-12-30',
        endDate: '2027-01-02',
        items: [
          {
            date: '2026-12-30',
            subjectId: SUBJ_A,
            examId: EXAM_A,
            topic: 'Gradient Boosting Review',
            durationMinutes: 60,
            source: 'exam',
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(sessionCreateSpy).toHaveBeenCalledTimes(1);
    expect(planCreateSpy).toHaveBeenCalledTimes(1);
    expect(cacheSpy).toHaveBeenCalledWith(USER_A, ['dashboard']);
    expect(res.body.data.createdSessions).toHaveLength(1);
    expect(res.body.data.plan.items[0].studySessionId).toBe(String(createdSessionId));
  });

  it('saveRevisionPlan returns 404 for cross-user subjectId or examId ownership mismatch', async () => {
    vi.spyOn(Subject, 'find').mockReturnValue(makeLeanChain([]));

    await expect(
      saveRevisionPlan({
        userId: USER_B,
        title: 'Sneaky Plan',
        dailyHours: 2,
        startDate: '2026-12-30',
        endDate: '2026-12-31',
        items: [
          {
            date: '2026-12-30',
            subjectId: SUBJ_A,
            topic: 'Steal subject',
            durationMinutes: 60,
            source: 'manual',
          },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });

    vi.spyOn(Subject, 'find').mockReturnValue(
      makeLeanChain([{ _id: new mongoose.Types.ObjectId(SUBJ_A), name: 'ML' }]),
    );
    vi.spyOn(Exam, 'countDocuments').mockResolvedValue(0);

    await expect(
      saveRevisionPlan({
        userId: USER_B,
        title: 'Sneaky Exam Plan',
        dailyHours: 2,
        startDate: '2026-12-30',
        endDate: '2026-12-31',
        items: [
          {
            date: '2026-12-30',
            subjectId: SUBJ_A,
            examId: EXAM_A,
            topic: 'Steal exam',
            durationMinutes: 60,
            source: 'exam',
          },
        ],
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });

  it('GET /api/v1/planning/revision-plan returns plans filtered by req.user.id', async () => {
    const planDoc = new RevisionPlan({
      userId: new mongoose.Types.ObjectId(USER_A),
      title: 'My Plan',
      dailyHours: 2,
      startDate: '2026-12-30',
      endDate: '2027-01-01',
      items: [],
    });
    const findSpy = vi.spyOn(RevisionPlan, 'find').mockReturnValue(makeLeanChain([planDoc]));

    const res = await request(app).get('/api/v1/planning/revision-plan');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].title).toBe('My Plan');
    expect(String(findSpy.mock.calls[0][0].userId)).toBe(USER_A);
  });
});
