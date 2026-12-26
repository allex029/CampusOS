import { AttendanceRecord, normalizeUtcMidnight } from '../models/AttendanceRecord.js';
import { Subject } from '../models/Subject.js';
import { getAttendanceSummary } from '../services/attendance.service.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { ATTENDANCE_SORT_FIELDS } from '../validators/academic.validator.js';

async function ensureSubjectOwned(userId, subjectId) {
  const exists = await Subject.exists({ _id: subjectId, userId });
  if (!exists) throw Errors.notFound('Subject not found');
}

async function safeInvalidate(userId, scopes) {
  try {
    await invalidateUserCaches(userId, scopes);
  } catch (err) {
    logger.warn({ err, userId, scopes }, 'Failed to invalidate caches');
  }
}

export async function listAttendance(req, res) {
  const query = req.validatedQuery ?? req.query;
  const { page, limit, skip, sort } = parsePagination(query, {
    allowedSortBy: ATTENDANCE_SORT_FIELDS,
    defaultSortBy: 'date',
    defaultSortOrder: -1,
  });

  const filter = { userId: req.user.id };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.date = {};
    if (query.from) filter.date.$gte = normalizeUtcMidnight(query.from);
    if (query.to) filter.date.$lte = normalizeUtcMidnight(query.to);
  }

  const [items, total] = await Promise.all([
    AttendanceRecord.find(filter).sort(sort).skip(skip).limit(limit),
    AttendanceRecord.countDocuments(filter),
  ]);

  return sendPaginated(res, items, page, limit, total);
}

export async function getAttendanceSummaryHandler(req, res) {
  const threshold = req.user.attendanceThreshold ?? env.ATTENDANCE_WARN_THRESHOLD;
  const summary = await getAttendanceSummary(req.user.id, threshold);
  return res.status(200).json({ data: summary });
}

export async function createAttendance(req, res) {
  await ensureSubjectOwned(req.user.id, req.body.subjectId);

  try {
    const record = await AttendanceRecord.create({
      ...req.body,
      date: normalizeUtcMidnight(req.body.date),
      userId: req.user.id,
    });
    await safeInvalidate(req.user.id, ['attendance', 'dashboard']);
    return res.status(201).json({ data: record });
  } catch (err) {
    if (err?.code === 11000) {
      throw Errors.conflict(
        'An attendance record already exists for this subject, date, and session number',
      );
    }
    throw err;
  }
}

export async function getAttendance(req, res) {
  const record = await AttendanceRecord.findOne({ _id: req.params.id, userId: req.user.id });
  if (!record) throw Errors.notFound('Attendance record not found');
  return res.status(200).json({ data: record });
}

export async function updateAttendance(req, res) {
  if (req.body.subjectId) {
    await ensureSubjectOwned(req.user.id, req.body.subjectId);
  }

  const updates = { ...req.body };
  if (updates.date) {
    updates.date = normalizeUtcMidnight(updates.date);
  }

  try {
    const record = await AttendanceRecord.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: updates },
      { returnDocument: 'after', runValidators: true },
    );
    if (!record) throw Errors.notFound('Attendance record not found');
    await safeInvalidate(req.user.id, ['attendance', 'dashboard']);
    return res.status(200).json({ data: record });
  } catch (err) {
    if (err?.code === 11000) {
      throw Errors.conflict(
        'An attendance record already exists for this subject, date, and session number',
      );
    }
    throw err;
  }
}

export async function deleteAttendance(req, res) {
  const deleted = await AttendanceRecord.findOneAndDelete({
    _id: req.params.id,
    userId: req.user.id,
  });
  if (!deleted) throw Errors.notFound('Attendance record not found');
  await safeInvalidate(req.user.id, ['attendance', 'dashboard']);
  return res.status(200).json({ data: { id: deleted.id, deleted: true } });
}
