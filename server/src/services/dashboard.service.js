import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Assignment } from '../models/Assignment.js';
import { Exam } from '../models/Exam.js';
import { StudySession } from '../models/StudySession.js';
import { getAttendanceSummary } from './attendance.service.js';
import { buildDashboardKey, getCache, setCache } from './cache.service.js';

function toObjectId(id) {
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  return id;
}

function serializeLean(doc) {
  if (!doc) return doc;
  const { _id, __v, ...rest } = doc;
  return {
    id: _id != null ? _id.toString() : doc.id,
    ...rest,
  };
}

function resolveTimezone(tz) {
  const candidates = [tz, env.DEFAULT_TIMEZONE, 'UTC'].filter(Boolean);
  for (const candidate of candidates) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: candidate });
      return candidate;
    } catch {
      // Try next fallback timezone
    }
  }
  return 'UTC';
}

function getLocalParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = Number.parseInt(part.value, 10);
    }
  }
  if (parts.hour === 24) parts.hour = 0;
  return parts;
}

function zonedMidnightToUtc(year, month, day, timeZone) {
  const utcGuess = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const firstParts = getLocalParts(new Date(utcGuess), timeZone);
  const firstAsUtc = Date.UTC(
    firstParts.year,
    firstParts.month - 1,
    firstParts.day,
    firstParts.hour,
    firstParts.minute,
    firstParts.second,
  );
  const firstOffset = firstAsUtc - utcGuess;
  const candidate = utcGuess - firstOffset;

  // Second pass handles DST transition boundaries accurately
  const secondParts = getLocalParts(new Date(candidate), timeZone);
  const secondAsUtc = Date.UTC(
    secondParts.year,
    secondParts.month - 1,
    secondParts.day,
    secondParts.hour,
    secondParts.minute,
    secondParts.second,
  );
  const secondOffset = secondAsUtc - candidate;
  return new Date(utcGuess - secondOffset);
}

/**
 * Returns { start, end } UTC Date bounds covering "today" in the given IANA timezone.
 */
export function getDayBoundsInTimezone(timezone, referenceDate = new Date()) {
  const tz = resolveTimezone(timezone);
  const { year, month, day } = getLocalParts(referenceDate, tz);
  const nextDay = new Date(Date.UTC(year, month - 1, day + 1));

  const start = zonedMidnightToUtc(year, month, day, tz);
  const end = zonedMidnightToUtc(
    nextDay.getUTCFullYear(),
    nextDay.getUTCMonth() + 1,
    nextDay.getUTCDate(),
    tz,
  );
  return { start, end, timezone: tz };
}

async function countUserDocuments(userObjectId) {
  try {
    if (mongoose.connection.readyState !== 1) return { count: 0, ok: false };
    if (mongoose.models.Document) {
      return { count: await mongoose.models.Document.countDocuments({ userId: userObjectId }), ok: true };
    }
    const collection = mongoose.connection.db?.collection('documents');
    if (!collection) return { count: 0, ok: false };
    return { count: await collection.countDocuments({ userId: userObjectId }), ok: true };
  } catch (err) {
    logger.warn({ err }, 'Failed to count documents for dashboard');
    return { count: 0, ok: false };
  }
}

async function countUnreadNotifications(userObjectId) {
  try {
    if (mongoose.connection.readyState !== 1) return { count: 0, ok: false };
    if (mongoose.models.Notification) {
      return {
        count: await mongoose.models.Notification.countDocuments({
          userId: userObjectId,
          readAt: null,
        }),
        ok: true,
      };
    }
    const collection = mongoose.connection.db?.collection('notifications');
    if (!collection) return { count: 0, ok: false };
    return { count: await collection.countDocuments({ userId: userObjectId, readAt: null }), ok: true };
  } catch (err) {
    logger.warn({ err }, 'Failed to count unread notifications for dashboard');
    return { count: 0, ok: false };
  }
}

function attachSubject(item, subjectById) {
  const serialized = serializeLean(item);
  const key = serialized?.subjectId != null ? String(serialized.subjectId) : null;
  const subject = key ? subjectById.get(key) : null;
  return subject ? { ...serialized, subject } : serialized;
}

export async function getDashboardData({ userId, timezone, threshold }) {
  const cacheKey = buildDashboardKey(userId);
  const cached = await getCache(cacheKey);
  if (cached) return cached;

  const userObjectId = toObjectId(userId);
  const now = new Date();
  const { start, end } = getDayBoundsInTimezone(timezone, now);
  const pendingFilter = { userId: userObjectId, status: { $in: ['pending', 'in_progress'] } };
  const upcomingExamFilter = { userId: userObjectId, startsAt: { $gte: now } };

  const [
    pendingAssignments,
    pendingCount,
    upcomingExams,
    upcomingExamCount,
    attendanceSummary,
    todayStudySessions,
    unreadResult,
    documentResult,
  ] = await Promise.all([
    Assignment.find(pendingFilter).sort({ dueAt: 1 }).limit(10).lean(),
    Assignment.countDocuments(pendingFilter),
    Exam.find(upcomingExamFilter).sort({ startsAt: 1 }).limit(10).lean(),
    Exam.countDocuments(upcomingExamFilter),
    getAttendanceSummary(userId, threshold),
    StudySession.find({ userId: userObjectId, startsAt: { $gte: start, $lt: end } })
      .sort({ startsAt: 1 })
      .lean(),
    countUnreadNotifications(userObjectId),
    countUserDocuments(userObjectId),
  ]);

  const subjectById = new Map();
  for (const s of attendanceSummary?.subjects || []) {
    subjectById.set(String(s.subjectId), {
      id: String(s.subjectId),
      name: s.name,
      code: s.code,
      color: s.color,
    });
  }

  const todayStudyMinutes = todayStudySessions.reduce(
    (sum, session) => (session.status === 'skipped' ? sum : sum + (session.durationMinutes || 0)),
    0,
  );

  const dashboard = {
    pendingAssignments: pendingAssignments.map((item) => attachSubject(item, subjectById)),
    upcomingExams: upcomingExams.map((item) => attachSubject(item, subjectById)),
    attendanceSummary,
    todayStudySessions: todayStudySessions.map((item) => attachSubject(item, subjectById)),
    unreadNotifications: unreadResult.count,
    stats: {
      pendingCount,
      upcomingExamCount,
      documentCount: documentResult.count,
      todayStudyMinutes,
    },
  };

  if (unreadResult.ok && documentResult.ok) {
    await setCache(cacheKey, dashboard, env.REDIS_CACHE_TTL_DASHBOARD);
  }
  return dashboard;
}
