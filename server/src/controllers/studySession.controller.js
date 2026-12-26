import { StudySession } from '../models/StudySession.js';
import { Subject } from '../models/Subject.js';
import { Exam } from '../models/Exam.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import {
  cancelRemindersForSource,
  scheduleStudySessionReminder,
} from '../services/reminder.service.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { STUDY_SESSION_SORT_FIELDS } from '../validators/academic.validator.js';

const ISO_DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseDateBound(value, isEnd = false) {
  if (ISO_DATE_ONLY_REGEX.test(value)) {
    return new Date(isEnd ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  }
  return new Date(value);
}

async function ensureSubjectOwned(userId, subjectId) {
  const exists = await Subject.exists({ _id: subjectId, userId });
  if (!exists) throw Errors.notFound('Subject not found');
}

async function ensureExamOwned(userId, examId) {
  if (!examId) return;
  const exists = await Exam.exists({ _id: examId, userId });
  if (!exists) throw Errors.notFound('Exam not found');
}

async function safeInvalidate(userId, scopes) {
  try {
    await invalidateUserCaches(userId, scopes);
  } catch (err) {
    logger.warn({ err, userId, scopes }, 'Failed to invalidate caches');
  }
}

async function safeReminder(action, fn) {
  try {
    await fn();
  } catch (err) {
    logger.warn({ err, action }, 'Reminder operation failed');
  }
}

export async function listStudySessions(req, res) {
  const query = req.validatedQuery ?? req.query;
  const { page, limit, skip, sort } = parsePagination(query, {
    allowedSortBy: STUDY_SESSION_SORT_FIELDS,
    defaultSortBy: 'startsAt',
    defaultSortOrder: 1,
  });

  const filter = { userId: req.user.id };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.examId) filter.examId = query.examId;
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.startsAt = {};
    if (query.from) filter.startsAt.$gte = parseDateBound(query.from, false);
    if (query.to) filter.startsAt.$lte = parseDateBound(query.to, true);
  }

  const [items, total] = await Promise.all([
    StudySession.find(filter).sort(sort).skip(skip).limit(limit),
    StudySession.countDocuments(filter),
  ]);

  return sendPaginated(res, items, page, limit, total);
}

export async function createStudySession(req, res) {
  await ensureSubjectOwned(req.user.id, req.body.subjectId);
  if (req.body.examId) {
    await ensureExamOwned(req.user.id, req.body.examId);
  }

  const session = await StudySession.create({
    ...req.body,
    startsAt: new Date(req.body.startsAt),
    userId: req.user.id,
  });

  await safeInvalidate(req.user.id, ['dashboard']);
  if (session.status === 'planned' || session.status === 'in_progress') {
    await safeReminder('scheduleStudySessionReminder', () =>
      scheduleStudySessionReminder(session),
    );
  }

  return res.status(201).json({ data: session });
}

export async function getStudySession(req, res) {
  const session = await StudySession.findOne({ _id: req.params.id, userId: req.user.id });
  if (!session) throw Errors.notFound('Study session not found');
  return res.status(200).json({ data: session });
}

export async function updateStudySession(req, res) {
  if (req.body.subjectId) {
    await ensureSubjectOwned(req.user.id, req.body.subjectId);
  }
  if (req.body.examId) {
    await ensureExamOwned(req.user.id, req.body.examId);
  }

  const updates = { ...req.body };
  if (updates.startsAt) {
    updates.startsAt = new Date(updates.startsAt);
  }

  const session = await StudySession.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id },
    { $set: updates },
    { returnDocument: 'after', runValidators: true },
  );
  if (!session) throw Errors.notFound('Study session not found');

  await safeInvalidate(req.user.id, ['dashboard']);
  if (session.status === 'completed' || session.status === 'skipped') {
    await safeReminder('cancelStudySessionReminder', () =>
      cancelRemindersForSource(req.user.id, 'study_session', session.id),
    );
  } else {
    await safeReminder('rescheduleStudySessionReminder', () =>
      scheduleStudySessionReminder(session),
    );
  }

  return res.status(200).json({ data: session });
}

export async function deleteStudySession(req, res) {
  const deleted = await StudySession.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
  if (!deleted) throw Errors.notFound('Study session not found');

  await safeInvalidate(req.user.id, ['dashboard']);
  await safeReminder('cancelStudySessionReminder', () =>
    cancelRemindersForSource(req.user.id, 'study_session', deleted.id),
  );

  return res.status(200).json({ data: { id: deleted.id, deleted: true } });
}
