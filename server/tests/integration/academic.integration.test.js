import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';

const TEST_USER = {
  id: '507f1f77bcf86cd799439011',
  timezone: 'Asia/Kolkata',
  attendanceThreshold: 80,
};

vi.mock('../../src/middleware/auth.js', () => ({
  authenticate: (req, _res, next) => {
    req.user = { ...TEST_USER };
    next();
  },
  requireAdmin: (_req, _res, next) => next(),
}));

import { createApp } from '../../src/app.js';
import { Subject } from '../../src/models/Subject.js';
import { Assignment } from '../../src/models/Assignment.js';
import { Exam } from '../../src/models/Exam.js';
import { AttendanceRecord } from '../../src/models/AttendanceRecord.js';
import { StudySession } from '../../src/models/StudySession.js';
import * as cacheService from '../../src/services/cache.service.js';
import * as reminderService from '../../src/services/reminder.service.js';

function makeQueryChain(result) {
  const chain = {
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    lean: vi.fn().mockResolvedValue(result),
    then: (onFulfilled, onRejected) => Promise.resolve(result).then(onFulfilled, onRejected),
  };
  return chain;
}

describe('Academic API integration (mocked persistence)', () => {
  const app = createApp();
  const SUBJECT_ID = '507f1f77bcf86cd799439022';
  const EXAM_ID = '507f1f77bcf86cd799439033';
  const RECORD_ID = '507f1f77bcf86cd799439044';

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(cacheService, 'getCache').mockResolvedValue(null);
    vi.spyOn(cacheService, 'setCache').mockResolvedValue(true);
    vi.spyOn(cacheService, 'invalidateUserCaches').mockResolvedValue(true);
    vi.spyOn(reminderService, 'scheduleAssignmentReminders').mockResolvedValue([]);
    vi.spyOn(reminderService, 'scheduleExamReminders').mockResolvedValue([]);
    vi.spyOn(reminderService, 'scheduleStudySessionReminder').mockResolvedValue([]);
    vi.spyOn(reminderService, 'cancelRemindersForSource').mockResolvedValue(0);
  });

  it('POST /api/v1/subjects creates subject and invalidates attendance + dashboard caches', async () => {
    const doc = new Subject({
      _id: new mongoose.Types.ObjectId(SUBJECT_ID),
      userId: new mongoose.Types.ObjectId(TEST_USER.id),
      name: 'Operating Systems',
      code: 'CS301',
    });
    vi.spyOn(Subject, 'create').mockResolvedValue(doc);

    const res = await request(app)
      .post('/api/v1/subjects')
      .send({ name: 'Operating Systems', code: 'cs301' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      id: SUBJECT_ID,
      name: 'Operating Systems',
      code: 'CS301',
      color: '#6366f1',
    });
    expect(res.body.data._id).toBeUndefined();
    expect(res.body.data.__v).toBeUndefined();
    expect(cacheService.invalidateUserCaches).toHaveBeenCalledWith(TEST_USER.id, [
      'attendance',
      'dashboard',
    ]);
  });

  it('POST /api/v1/subjects returns 409 CONFLICT on duplicate code (11000)', async () => {
    const dupErr = new Error('E11000 duplicate key error');
    dupErr.code = 11000;
    vi.spyOn(Subject, 'create').mockRejectedValue(dupErr);

    const res = await request(app)
      .post('/api/v1/subjects')
      .send({ name: 'Operating Systems', code: 'CS301' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(res.body.error.requestId).toBeTruthy();
  });

  it('GET /api/v1/subjects returns paginated envelope and rejects invalid sortBy', async () => {
    const badRes = await request(app).get('/api/v1/subjects?sortBy=userId');
    expect(badRes.status).toBe(400);
    expect(badRes.body.error.code).toBe('VALIDATION_ERROR');

    const doc = new Subject({
      _id: new mongoose.Types.ObjectId(SUBJECT_ID),
      userId: new mongoose.Types.ObjectId(TEST_USER.id),
      name: 'OS',
      code: 'CS301',
    });
    vi.spyOn(Subject, 'find').mockReturnValue(makeQueryChain([doc]));
    vi.spyOn(Subject, 'countDocuments').mockResolvedValue(1);

    const res = await request(app).get('/api/v1/subjects?page=1&limit=10&q=OS');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
      hasNext: false,
      hasPrev: false,
    });
  });

  it('rejects 12-byte non-hex ObjectId params strictly with 400', async () => {
    const res = await request(app).get('/api/v1/subjects/hello-world!');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/v1/assignments validates subject ownership and stays resilient if reminder fails', async () => {
    vi.spyOn(Subject, 'exists').mockResolvedValue(null);
    const notOwnedRes = await request(app).post('/api/v1/assignments').send({
      subjectId: SUBJECT_ID,
      title: 'HW1',
      dueAt: '2026-12-30T12:00:00.000Z',
    });
    expect(notOwnedRes.status).toBe(404);
    expect(notOwnedRes.body.error.code).toBe('NOT_FOUND');

    vi.spyOn(Subject, 'exists').mockResolvedValue({ _id: SUBJECT_ID });
    const assignmentDoc = new Assignment({
      _id: new mongoose.Types.ObjectId(RECORD_ID),
      userId: new mongoose.Types.ObjectId(TEST_USER.id),
      subjectId: new mongoose.Types.ObjectId(SUBJECT_ID),
      title: 'HW1',
      dueAt: new Date('2026-12-30T12:00:00.000Z'),
    });
    vi.spyOn(Assignment, 'create').mockResolvedValue(assignmentDoc);
    vi.spyOn(reminderService, 'scheduleAssignmentReminders').mockRejectedValue(
      new Error('Redis offline'),
    );

    const okRes = await request(app).post('/api/v1/assignments').send({
      subjectId: SUBJECT_ID,
      title: 'HW1',
      dueAt: '2026-12-30T12:00:00.000Z',
    });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.id).toBe(RECORD_ID);
    expect(cacheService.invalidateUserCaches).toHaveBeenCalledWith(TEST_USER.id, ['dashboard']);
    expect(reminderService.scheduleAssignmentReminders).toHaveBeenCalledTimes(1);
  });

  it('PATCH /api/v1/assignments cancels reminders when marked completed', async () => {
    const completedDoc = new Assignment({
      _id: new mongoose.Types.ObjectId(RECORD_ID),
      userId: new mongoose.Types.ObjectId(TEST_USER.id),
      subjectId: new mongoose.Types.ObjectId(SUBJECT_ID),
      title: 'HW1',
      dueAt: new Date('2026-12-30T12:00:00.000Z'),
      status: 'completed',
    });
    vi.spyOn(Assignment, 'findOneAndUpdate').mockResolvedValue(completedDoc);

    const res = await request(app)
      .patch(`/api/v1/assignments/${RECORD_ID}`)
      .send({ status: 'completed' });

    expect(res.status).toBe(200);
    expect(reminderService.cancelRemindersForSource).toHaveBeenCalledWith(
      TEST_USER.id,
      'assignment',
      RECORD_ID,
    );
  });

  it('POST & DELETE /api/v1/exams trigger dashboard invalidation and reminders', async () => {
    vi.spyOn(Subject, 'exists').mockResolvedValue({ _id: SUBJECT_ID });
    const examDoc = new Exam({
      _id: new mongoose.Types.ObjectId(EXAM_ID),
      userId: new mongoose.Types.ObjectId(TEST_USER.id),
      subjectId: new mongoose.Types.ObjectId(SUBJECT_ID),
      title: 'Finals',
      startsAt: new Date('2027-01-10T09:00:00.000Z'),
    });
    vi.spyOn(Exam, 'create').mockResolvedValue(examDoc);
    vi.spyOn(Exam, 'findOneAndDelete').mockResolvedValue(examDoc);
    vi.spyOn(StudySession, 'updateMany').mockResolvedValue({ modifiedCount: 0 });

    const createRes = await request(app).post('/api/v1/exams').send({
      subjectId: SUBJECT_ID,
      title: 'Finals',
      startsAt: '2027-01-10T09:00:00.000Z',
    });
    expect(createRes.status).toBe(201);
    expect(reminderService.scheduleExamReminders).toHaveBeenCalledTimes(1);

    const delRes = await request(app).delete(`/api/v1/exams/${EXAM_ID}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data).toEqual({ id: EXAM_ID, deleted: true });
    expect(reminderService.cancelRemindersForSource).toHaveBeenCalledWith(
      TEST_USER.id,
      'exam',
      EXAM_ID,
    );
  });

  it('POST /api/v1/study-sessions verifies optional examId belongs to user', async () => {
    vi.spyOn(Subject, 'exists').mockResolvedValue({ _id: SUBJECT_ID });
    vi.spyOn(Exam, 'exists').mockResolvedValue(null);

    const badExamRes = await request(app).post('/api/v1/study-sessions').send({
      subjectId: SUBJECT_ID,
      examId: EXAM_ID,
      startsAt: '2027-01-05T10:00:00.000Z',
      durationMinutes: 90,
    });
    expect(badExamRes.status).toBe(404);
    expect(badExamRes.body.error.message).toMatch(/Exam not found/i);

    vi.spyOn(Exam, 'exists').mockResolvedValue({ _id: EXAM_ID });
    const sessionDoc = new StudySession({
      _id: new mongoose.Types.ObjectId(RECORD_ID),
      userId: new mongoose.Types.ObjectId(TEST_USER.id),
      subjectId: new mongoose.Types.ObjectId(SUBJECT_ID),
      examId: new mongoose.Types.ObjectId(EXAM_ID),
      startsAt: new Date('2027-01-05T10:00:00.000Z'),
      durationMinutes: 90,
    });
    vi.spyOn(StudySession, 'create').mockResolvedValue(sessionDoc);

    const okRes = await request(app).post('/api/v1/study-sessions').send({
      subjectId: SUBJECT_ID,
      examId: EXAM_ID,
      startsAt: '2027-01-05T10:00:00.000Z',
      durationMinutes: 90,
    });
    expect(okRes.status).toBe(201);
    expect(reminderService.scheduleStudySessionReminder).toHaveBeenCalledTimes(1);
    expect(cacheService.invalidateUserCaches).toHaveBeenCalledWith(TEST_USER.id, ['dashboard']);
  });

  it('POST /api/v1/attendance normalizes date to UTC midnight and handles duplicates (409)', async () => {
    vi.spyOn(Subject, 'exists').mockResolvedValue({ _id: SUBJECT_ID });
    const createSpy = vi.spyOn(AttendanceRecord, 'create').mockImplementation(async (data) => {
      return new AttendanceRecord({
        _id: new mongoose.Types.ObjectId(RECORD_ID),
        ...data,
      });
    });

    const res = await request(app).post('/api/v1/attendance').send({
      subjectId: SUBJECT_ID,
      date: '2026-12-26T15:45:00.000Z',
      sessionNumber: 2,
      status: 'present',
    });

    expect(res.status).toBe(201);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        date: new Date('2026-12-26T00:00:00.000Z'),
        sessionNumber: 2,
      }),
    );
    expect(res.body.data.date).toBe('2026-12-26T00:00:00.000Z');
    expect(cacheService.invalidateUserCaches).toHaveBeenCalledWith(TEST_USER.id, [
      'attendance',
      'dashboard',
    ]);

    const dupErr = new Error('dup');
    dupErr.code = 11000;
    createSpy.mockRejectedValueOnce(dupErr);
    const conflictRes = await request(app).post('/api/v1/attendance').send({
      subjectId: SUBJECT_ID,
      date: '2026-12-26',
      sessionNumber: 2,
      status: 'present',
    });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('CONFLICT');
  });

  it('GET /api/v1/attendance/summary matches before /:id and uses user threshold', async () => {
    vi.spyOn(Subject, 'find').mockReturnValue({
      sort: () => ({
        lean: async () => [{ _id: SUBJECT_ID, name: 'OS', code: 'CS301', color: '#6366f1' }],
      }),
    });
    vi.spyOn(AttendanceRecord, 'aggregate').mockResolvedValue([
      { _id: SUBJECT_ID, present: 3, absent: 1, excused: 1 },
    ]);

    const res = await request(app).get('/api/v1/attendance/summary');
    expect(res.status).toBe(200);
    expect(res.body.data.threshold).toBe(80);
    expect(res.body.data.overall).toMatchObject({
      totalClasses: 4,
      present: 3,
      absent: 1,
      excused: 1,
      percentage: 75,
      belowThreshold: true,
    });
    expect(res.body.data.subjects[0].classesNeeded).toBe(1);
  });

  it('GET /api/v1/dashboard aggregates data, skips skipped study minutes, and queries optional collections safely', async () => {
    vi.spyOn(Subject, 'find').mockReturnValue({
      sort: () => ({
        lean: async () => [],
      }),
    });
    vi.spyOn(AttendanceRecord, 'aggregate').mockResolvedValue([]);
    vi.spyOn(Assignment, 'find').mockReturnValue(
      makeQueryChain([
        {
          _id: new mongoose.Types.ObjectId(RECORD_ID),
          title: 'Essay',
          status: 'pending',
          dueAt: new Date('2027-01-01T00:00:00.000Z'),
        },
      ]),
    );
    vi.spyOn(Assignment, 'countDocuments').mockResolvedValue(1);
    vi.spyOn(Exam, 'find').mockReturnValue(makeQueryChain([]));
    vi.spyOn(Exam, 'countDocuments').mockResolvedValue(0);
    vi.spyOn(StudySession, 'find').mockReturnValue({
      sort: () => ({
        lean: async () => [
          {
            _id: new mongoose.Types.ObjectId(),
            durationMinutes: 60,
            status: 'completed',
          },
          {
            _id: new mongoose.Types.ObjectId(),
            durationMinutes: 45,
            status: 'planned',
          },
          {
            _id: new mongoose.Types.ObjectId(),
            durationMinutes: 30,
            status: 'skipped',
          },
        ],
      }),
    });

    const res = await request(app).get('/api/v1/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.data.pendingAssignments[0]).toMatchObject({
      id: RECORD_ID,
      title: 'Essay',
    });
    expect(res.body.data.pendingAssignments[0]._id).toBeUndefined();
    expect(res.body.data.unreadNotifications).toBe(0);
    expect(res.body.data.stats).toEqual({
      pendingCount: 1,
      upcomingExamCount: 0,
      documentCount: 0,
      todayStudyMinutes: 105,
    });
    // When mongoose is disconnected, optional count queries degrade cleanly and must NOT cache fake 0s.
    expect(cacheService.setCache).not.toHaveBeenCalledWith(
      cacheService.buildDashboardKey(TEST_USER.id),
      expect.any(Object),
      expect.any(Number),
    );
  });
});
