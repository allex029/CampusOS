import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import {
  buildAttendanceSummaryFromData,
  computeAttendanceMetrics,
  computeClassesNeeded,
  getAttendanceSummary,
  normalizeUtcMidnight,
} from '../../src/services/attendance.service.js';
import { getDayBoundsInTimezone } from '../../src/services/dashboard.service.js';
import { Subject } from '../../src/models/Subject.js';
import { Assignment } from '../../src/models/Assignment.js';
import { Exam } from '../../src/models/Exam.js';
import { AttendanceRecord } from '../../src/models/AttendanceRecord.js';
import { StudySession } from '../../src/models/StudySession.js';
import * as cacheService from '../../src/services/cache.service.js';

describe('Attendance calculations', () => {
  it('applies zero-classes rule when no classes exist', () => {
    expect(computeAttendanceMetrics({ present: 0, absent: 0, excused: 0 }, 75)).toEqual({
      totalClasses: 0,
      present: 0,
      absent: 0,
      excused: 0,
      percentage: null,
      belowThreshold: false,
      classesNeeded: 0,
    });
  });

  it('excludes excused records from denominator and preserves zero-classes rule', () => {
    expect(computeAttendanceMetrics({ present: 0, absent: 0, excused: 4 }, 75)).toEqual({
      totalClasses: 0,
      present: 0,
      absent: 0,
      excused: 4,
      percentage: null,
      belowThreshold: false,
      classesNeeded: 0,
    });

    expect(computeAttendanceMetrics({ present: 3, absent: 1, excused: 5 }, 75)).toEqual({
      totalClasses: 4,
      present: 3,
      absent: 1,
      excused: 5,
      percentage: 75,
      belowThreshold: false,
      classesNeeded: 0,
    });
  });

  it('detects belowThreshold warning and computes classesNeeded accurately', () => {
    // 2/4 = 50%, need 4 consecutive to reach 75% -> 6/8 = 75%
    expect(computeClassesNeeded(2, 2, 75)).toBe(4);
    expect(computeAttendanceMetrics({ present: 2, absent: 2, excused: 0 }, 75)).toEqual({
      totalClasses: 4,
      present: 2,
      absent: 2,
      excused: 0,
      percentage: 50,
      belowThreshold: true,
      classesNeeded: 4,
    });

    // 5/7 = 71.43%, need 1 consecutive -> 6/8 = 75%
    expect(computeClassesNeeded(5, 2, 75)).toBe(1);

    // 7/10 = 70%, threshold 80% -> need 5 consecutive -> 12/15 = 80%
    expect(computeClassesNeeded(7, 3, 80)).toBe(5);

    // 0/1 = 0%, threshold 75% -> need 3 consecutive -> 3/4 = 75%
    expect(computeClassesNeeded(0, 1, 75)).toBe(3);

    // Floating-point boundary: 7/10 with threshold 70% is exact
    expect(computeClassesNeeded(7, 3, 70)).toBe(0);
    expect(computeAttendanceMetrics({ present: 7, absent: 3 }, 70).belowThreshold).toBe(false);

    // Threshold 100%: 0 absences -> 0 needed; >=1 absence -> null (unreachable)
    expect(computeClassesNeeded(5, 0, 100)).toBe(0);
    expect(computeClassesNeeded(5, 1, 100)).toBeNull();
  });

  it('builds multi-subject attendance summary matching contract shape', () => {
    const s1 = new mongoose.Types.ObjectId();
    const s2 = new mongoose.Types.ObjectId();
    const summary = buildAttendanceSummaryFromData(
      [
        { _id: s1, name: 'Algorithms', code: 'CS301', color: '#111111' },
        { _id: s2, name: 'Networks', code: 'CS302', color: '#222222' },
      ],
      [{ _id: s1, present: 2, absent: 2, excused: 1 }],
      75,
    );

    expect(summary.threshold).toBe(75);
    expect(summary.overall).toEqual({
      totalClasses: 4,
      present: 2,
      absent: 2,
      excused: 1,
      percentage: 50,
      belowThreshold: true,
    });
    expect(summary.overall).not.toHaveProperty('classesNeeded');
    expect(summary.subjects).toHaveLength(2);
    expect(summary.subjects[0]).toMatchObject({
      subjectId: s1.toString(),
      code: 'CS301',
      percentage: 50,
      belowThreshold: true,
      classesNeeded: 4,
    });
    expect(summary.subjects[1]).toMatchObject({
      subjectId: s2.toString(),
      code: 'CS302',
      totalClasses: 0,
      percentage: null,
      belowThreshold: false,
      classesNeeded: 0,
    });
  });
});

describe('UTC midnight normalization', () => {
  it('normalizes date strings, timestamps, offsets, and Date objects to UTC midnight', () => {
    expect(normalizeUtcMidnight('2026-12-26').toISOString()).toBe('2026-12-26T00:00:00.000Z');
    expect(normalizeUtcMidnight('2026-12-26T18:45:12.345Z').toISOString()).toBe(
      '2026-12-26T00:00:00.000Z',
    );
    // 2026-12-27T02:00:00+05:30 === 2026-12-26T20:30:00.000Z -> UTC date is Dec 26
    expect(normalizeUtcMidnight('2026-12-27T02:00:00+05:30').toISOString()).toBe(
      '2026-12-26T00:00:00.000Z',
    );
    expect(normalizeUtcMidnight(new Date('2026-05-01T23:59:59.999Z')).toISOString()).toBe(
      '2026-05-01T00:00:00.000Z',
    );
    expect(normalizeUtcMidnight(null)).toBeNull();
  });
});

describe('Timezone day bounds for dashboard', () => {
  it('computes UTC bounds for Asia/Kolkata across UTC midnight', () => {
    // 2026-12-26T20:00:00Z is 2026-12-27 01:30:00 IST
    const ref = new Date('2026-12-26T20:00:00.000Z');
    const bounds = getDayBoundsInTimezone('Asia/Kolkata', ref);
    expect(bounds.start.toISOString()).toBe('2026-12-26T18:30:00.000Z');
    expect(bounds.end.toISOString()).toBe('2026-12-27T18:30:00.000Z');
  });

  it('computes UTC bounds for UTC and falls back on invalid timezone', () => {
    const ref = new Date('2026-03-15T12:00:00.000Z');
    const utcBounds = getDayBoundsInTimezone('UTC', ref);
    expect(utcBounds.start.toISOString()).toBe('2026-03-15T00:00:00.000Z');
    expect(utcBounds.end.toISOString()).toBe('2026-03-16T00:00:00.000Z');

    const fallback = getDayBoundsInTimezone('Invalid/Not_A_Zone', ref);
    expect(fallback.start.getTime()).toBeLessThanOrEqual(ref.getTime());
    expect(fallback.end.getTime()).toBeGreaterThan(ref.getTime());
  });
});

describe('getAttendanceSummary caching', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns cached summary without querying MongoDB on cache hit', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const cachedSummary = { threshold: 75, overall: { totalClasses: 0 }, subjects: [] };
    vi.spyOn(cacheService, 'getCache').mockResolvedValue(cachedSummary);
    const findSpy = vi.spyOn(Subject, 'find');
    const aggSpy = vi.spyOn(AttendanceRecord, 'aggregate');

    const result = await getAttendanceSummary(userId, 75);
    expect(result).toBe(cachedSummary);
    expect(findSpy).not.toHaveBeenCalled();
    expect(aggSpy).not.toHaveBeenCalled();
  });

  it('queries MongoDB and caches result on cache miss', async () => {
    const userId = new mongoose.Types.ObjectId().toString();
    const subjectId = new mongoose.Types.ObjectId();
    vi.spyOn(cacheService, 'getCache').mockResolvedValue(null);
    const setCacheSpy = vi.spyOn(cacheService, 'setCache').mockResolvedValue(true);

    vi.spyOn(Subject, 'find').mockReturnValue({
      sort: () => ({
        lean: async () => [{ _id: subjectId, name: 'OS', code: 'CS303', color: '#6366f1' }],
      }),
    });
    vi.spyOn(AttendanceRecord, 'aggregate').mockResolvedValue([
      { _id: subjectId, present: 6, absent: 2, excused: 0 },
    ]);

    const result = await getAttendanceSummary(userId, 80);
    expect(result.threshold).toBe(80);
    expect(result.overall.percentage).toBe(75);
    expect(result.overall.belowThreshold).toBe(true);
    expect(result.subjects[0].classesNeeded).toBe(2);
    expect(setCacheSpy).toHaveBeenCalledWith(
      cacheService.buildAttendanceKey(userId),
      result,
      expect.any(Number),
    );
  });
});

describe('Academic Mongoose schemas', () => {
  it('defines expected collection names, unique indexes, and toJSON transforms', () => {
    expect(Subject.collection.name).toBe('subjects');
    expect(Assignment.collection.name).toBe('assignments');
    expect(Exam.collection.name).toBe('exams');
    expect(AttendanceRecord.collection.name).toBe('attendance_records');
    expect(StudySession.collection.name).toBe('study_sessions');

    const subjectIndexes = Subject.schema.indexes();
    expect(subjectIndexes).toContainEqual([{ userId: 1, code: 1 }, { unique: true }]);

    const attendanceIndexes = AttendanceRecord.schema.indexes();
    expect(attendanceIndexes).toContainEqual([
      { userId: 1, subjectId: 1, date: 1, sessionNumber: 1 },
      { unique: true },
    ]);

    const doc = new Subject({
      userId: new mongoose.Types.ObjectId(),
      name: 'Databases',
      code: 'cs201',
    });
    const json = doc.toJSON();
    expect(typeof json.id).toBe('string');
    expect(json._id).toBeUndefined();
    expect(json.__v).toBeUndefined();
    expect(json.code).toBe('CS201');
    expect(json.color).toBe('#6366f1');
  });
});
