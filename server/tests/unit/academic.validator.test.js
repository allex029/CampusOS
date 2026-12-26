import { describe, it, expect } from 'vitest';
import {
  createAssignmentSchema,
  createAttendanceSchema,
  createExamSchema,
  createStudySessionSchema,
  createSubjectSchema,
  idParamSchema,
  listAssignmentsQuerySchema,
  listAttendanceQuerySchema,
  listExamsQuerySchema,
  listStudySessionsQuerySchema,
  listSubjectsQuerySchema,
  objectIdSchema,
  updateAssignmentSchema,
  updateSubjectSchema,
} from '../../src/validators/academic.validator.js';

const VALID_ID = '507f1f77bcf86cd799439011';

describe('Academic Zod validators', () => {
  it('validates strict 24-char hex ObjectIds', () => {
    expect(objectIdSchema.safeParse(VALID_ID).success).toBe(true);
    expect(objectIdSchema.safeParse(VALID_ID.toUpperCase()).success).toBe(true);
    expect(idParamSchema.safeParse({ id: 'hello-world!' }).success).toBe(false);
    expect(objectIdSchema.safeParse('507f1f77bcf86cd79943901').success).toBe(false);
    expect(objectIdSchema.safeParse('zzzzzzzzzzzzzzzzzzzzzzzz').success).toBe(false);
  });

  it('validates subject create & update schemas', () => {
    const ok = createSubjectSchema.safeParse({ name: '  Calculus  ', code: ' ma101 ', color: '#12abEF' });
    expect(ok.success).toBe(true);
    expect(ok.data).toEqual({ name: 'Calculus', code: 'MA101', color: '#12abEF' });

    expect(createSubjectSchema.safeParse({ name: 'Math', code: 'MA101', color: 'red' }).success).toBe(false);
    expect(createSubjectSchema.safeParse({ name: '', code: 'MA101' }).success).toBe(false);
    expect(updateSubjectSchema.safeParse({}).success).toBe(false);
    expect(updateSubjectSchema.safeParse({ name: 'Linear Algebra' }).success).toBe(true);
  });

  it('validates assignment ISO UTC dates and enums', () => {
    const valid = createAssignmentSchema.safeParse({
      subjectId: VALID_ID,
      title: 'Lab 1',
      dueAt: '2026-12-26T16:30:00.000Z',
      priority: 'high',
      status: 'pending',
    });
    expect(valid.success).toBe(true);

    // Non-UTC / non-ISO datetime rejected
    expect(
      createAssignmentSchema.safeParse({
        subjectId: VALID_ID,
        title: 'Lab 1',
        dueAt: '2026-12-26',
      }).success,
    ).toBe(false);
    expect(
      createAssignmentSchema.safeParse({
        subjectId: VALID_ID,
        title: 'Lab 1',
        dueAt: '2026-12-26T16:30:00+05:30',
      }).success,
    ).toBe(false);
    expect(
      createAssignmentSchema.safeParse({
        subjectId: VALID_ID,
        title: 'Lab 1',
        dueAt: '2026-12-26T16:30:00.000Z',
        priority: 'urgent',
      }).success,
    ).toBe(false);
    expect(updateAssignmentSchema.safeParse({}).success).toBe(false);
  });

  it('validates exam and study session schemas', () => {
    expect(
      createExamSchema.safeParse({
        subjectId: VALID_ID,
        title: 'Midterm',
        startsAt: '2026-12-28T09:00:00Z',
        location: 'Hall A',
      }).success,
    ).toBe(true);

    expect(
      createStudySessionSchema.safeParse({
        subjectId: VALID_ID,
        examId: null,
        startsAt: '2026-12-27T10:00:00.000Z',
        durationMinutes: 60,
      }).success,
    ).toBe(true);

    // Bounds 15..600 and integer requirement
    expect(
      createStudySessionSchema.safeParse({
        subjectId: VALID_ID,
        startsAt: '2026-12-27T10:00:00.000Z',
        durationMinutes: 10,
      }).success,
    ).toBe(false);
    expect(
      createStudySessionSchema.safeParse({
        subjectId: VALID_ID,
        startsAt: '2026-12-27T10:00:00.000Z',
        durationMinutes: 601,
      }).success,
    ).toBe(false);
    expect(
      createStudySessionSchema.safeParse({
        subjectId: VALID_ID,
        startsAt: '2026-12-27T10:00:00.000Z',
        durationMinutes: 45.5,
      }).success,
    ).toBe(false);
  });

  it('validates attendance create schema with defaults and date formats', () => {
    const withDateOnly = createAttendanceSchema.safeParse({
      subjectId: VALID_ID,
      date: '2026-12-26',
      status: 'present',
    });
    expect(withDateOnly.success).toBe(true);
    expect(withDateOnly.data.sessionNumber).toBe(1);

    expect(
      createAttendanceSchema.safeParse({
        subjectId: VALID_ID,
        date: '2026-12-26T08:00:00.000Z',
        sessionNumber: 2,
        status: 'excused',
      }).success,
    ).toBe(true);

    expect(
      createAttendanceSchema.safeParse({
        subjectId: VALID_ID,
        date: '2026-12-26',
        sessionNumber: 0,
        status: 'present',
      }).success,
    ).toBe(false);
    expect(
      createAttendanceSchema.safeParse({
        subjectId: VALID_ID,
        date: '2026-12-26',
        status: 'late',
      }).success,
    ).toBe(false);
  });

  it('enforces safe sortBy whitelists and pagination bounds on list queries', () => {
    expect(listSubjectsQuerySchema.safeParse({ sortBy: 'name', sortOrder: 'asc' }).success).toBe(true);
    expect(listSubjectsQuerySchema.safeParse({ sortBy: '__proto__' }).success).toBe(false);
    expect(listAssignmentsQuerySchema.safeParse({ sortBy: 'password' }).success).toBe(false);
    expect(listExamsQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-31' }).success).toBe(true);
    expect(listStudySessionsQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(listAttendanceQuerySchema.safeParse({ page: '0' }).success).toBe(false);
  });
});
