import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { Subject } from '../models/Subject.js';
import { AttendanceRecord, normalizeUtcMidnight } from '../models/AttendanceRecord.js';
import { buildAttendanceKey, getCache, setCache } from './cache.service.js';

export { normalizeUtcMidnight };

function toObjectId(id) {
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  return id;
}

/**
 * Minimum consecutive classes needed to attend to reach `threshold`%.
 * Returns 0 when already at/above threshold or when there are no counted classes.
 * Returns null when threshold >= 100 and there is at least one absence (unreachable).
 */
export function computeClassesNeeded(present, absent, threshold) {
  const total = present + absent;
  if (total === 0) return 0;
  if (present * 100 >= threshold * total) return 0;
  if (threshold >= 100) return null;
  const raw = (threshold * total - 100 * present) / (100 - threshold);
  return Math.max(0, Math.ceil(raw - 1e-9));
}

/**
 * Computes attendance metrics from raw counts.
 * Zero-classes rule: when present + absent === 0, percentage is null,
 * belowThreshold is false, and classesNeeded is 0. Excused is excluded from denominator.
 */
export function computeAttendanceMetrics(
  { present = 0, absent = 0, excused = 0 } = {},
  threshold = env.ATTENDANCE_WARN_THRESHOLD,
) {
  const totalClasses = present + absent;
  if (totalClasses === 0) {
    return {
      totalClasses: 0,
      present,
      absent,
      excused,
      percentage: null,
      belowThreshold: false,
      classesNeeded: 0,
    };
  }

  const percentage = Math.round((present / totalClasses) * 10000) / 100;
  const belowThreshold = present * 100 < threshold * totalClasses;
  const classesNeeded = belowThreshold ? computeClassesNeeded(present, absent, threshold) : 0;

  return {
    totalClasses,
    present,
    absent,
    excused,
    percentage,
    belowThreshold,
    classesNeeded,
  };
}

/**
 * Pure builder producing the CONTRACTS.md attendance summary shape.
 */
export function buildAttendanceSummaryFromData(
  subjects = [],
  aggRows = [],
  threshold = env.ATTENDANCE_WARN_THRESHOLD,
) {
  const countsBySubject = new Map();
  for (const row of aggRows) {
    countsBySubject.set(String(row._id), {
      present: Number(row.present) || 0,
      absent: Number(row.absent) || 0,
      excused: Number(row.excused) || 0,
    });
  }

  let totalPresent = 0;
  let totalAbsent = 0;
  let totalExcused = 0;

  const subjectSummaries = subjects.map((subject) => {
    const subjectId = String(subject._id ?? subject.id);
    const counts = countsBySubject.get(subjectId) ?? { present: 0, absent: 0, excused: 0 };
    totalPresent += counts.present;
    totalAbsent += counts.absent;
    totalExcused += counts.excused;

    const metrics = computeAttendanceMetrics(counts, threshold);
    return {
      subjectId,
      name: subject.name,
      code: subject.code,
      color: subject.color,
      ...metrics,
    };
  });

  // Include any orphaned aggregation rows if a subject was deleted without cascading
  for (const [subjectId, counts] of countsBySubject.entries()) {
    const exists = subjects.some((s) => String(s._id ?? s.id) === subjectId);
    if (!exists) {
      totalPresent += counts.present;
      totalAbsent += counts.absent;
      totalExcused += counts.excused;
    }
  }

  const overallMetrics = computeAttendanceMetrics(
    { present: totalPresent, absent: totalAbsent, excused: totalExcused },
    threshold,
  );

  return {
    threshold,
    overall: {
      totalClasses: overallMetrics.totalClasses,
      present: overallMetrics.present,
      absent: overallMetrics.absent,
      excused: overallMetrics.excused,
      percentage: overallMetrics.percentage,
      belowThreshold: overallMetrics.belowThreshold,
    },
    subjects: subjectSummaries,
  };
}

export async function getAttendanceSummary(userId, threshold) {
  const resolvedThreshold = threshold ?? env.ATTENDANCE_WARN_THRESHOLD;
  const cacheKey = buildAttendanceKey(userId);
  const cached = await getCache(cacheKey);
  if (cached && cached.threshold === resolvedThreshold) return cached;

  const userObjectId = toObjectId(userId);
  const [subjects, aggRows] = await Promise.all([
    Subject.find({ userId: userObjectId }).sort({ name: 1 }).lean(),
    AttendanceRecord.aggregate([
      { $match: { userId: userObjectId } },
      {
        $group: {
          _id: '$subjectId',
          present: { $sum: { $cond: [{ $eq: ['$status', 'present'] }, 1, 0] } },
          absent: { $sum: { $cond: [{ $eq: ['$status', 'absent'] }, 1, 0] } },
          excused: { $sum: { $cond: [{ $eq: ['$status', 'excused'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const summary = buildAttendanceSummaryFromData(subjects, aggRows, resolvedThreshold);
  await setCache(cacheKey, summary, env.REDIS_CACHE_TTL_ATTENDANCE);
  return summary;
}
