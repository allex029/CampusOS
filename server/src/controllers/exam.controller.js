import { Exam } from '../models/Exam.js';
import { StudySession } from '../models/StudySession.js';
import { Subject } from '../models/Subject.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import { cancelRemindersForSource, scheduleExamReminders } from '../services/reminder.service.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { EXAM_SORT_FIELDS } from '../validators/academic.validator.js';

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

export async function listExams(req, res) {
  const query = req.validatedQuery ?? req.query;
  const { page, limit, skip, sort } = parsePagination(query, {
    allowedSortBy: EXAM_SORT_FIELDS,
    defaultSortBy: 'startsAt',
    defaultSortOrder: 1,
  });

  const filter = { userId: req.user.id };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.from || query.to) {
    filter.startsAt = {};
    if (query.from) filter.startsAt.$gte = parseDateBound(query.from, false);
    if (query.to) filter.startsAt.$lte = parseDateBound(query.to, true);
  }

  const [items, total] = await Promise.all([
    Exam.find(filter).sort(sort).skip(skip).limit(limit),
    Exam.countDocuments(filter),
  ]);

  return sendPaginated(res, items, page, limit, total);
}

export async function createExam(req, res) {
  await ensureSubjectOwned(req.user.id, req.body.subjectId);

  const exam = await Exam.create({
    ...req.body,
    startsAt: new Date(req.body.startsAt),
    userId: req.user.id,
  });

  await safeInvalidate(req.user.id, ['dashboard']);
  await safeReminder('scheduleExamReminders', () => scheduleExamReminders(exam));

  return res.status(201).json({ data: exam });
}

export async function getExam(req, res) {
  const exam = await Exam.findOne({ _id: req.params.id, userId: req.user.id });
  if (!exam) throw Errors.notFound('Exam not found');
  return res.status(200).json({ data: exam });
}

export async function updateExam(req, res) {
  if (req.body.subjectId) {
    await ensureSubjectOwned(req.user.id, req.body.subjectId);
  }

  const updates = { ...req.body };
  if (updates.startsAt) {
    updates.startsAt = new Date(updates.startsAt);
  }

  const exam = await Exam.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id },
    { $set: updates },
    { returnDocument: 'after', runValidators: true },
  );
  if (!exam) throw Errors.notFound('Exam not found');

  await safeInvalidate(req.user.id, ['dashboard']);
  await safeReminder('rescheduleExamReminders', () => scheduleExamReminders(exam));

  return res.status(200).json({ data: exam });
}

export async function deleteExam(req, res) {
  const deleted = await Exam.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
  if (!deleted) throw Errors.notFound('Exam not found');

  await StudySession.updateMany(
    { userId: req.user.id, examId: deleted._id },
    { $set: { examId: null } },
  );

  await safeInvalidate(req.user.id, ['dashboard']);
  await safeReminder('cancelExamReminders', () =>
    cancelRemindersForSource(req.user.id, 'exam', deleted.id),
  );

  return res.status(200).json({ data: { id: deleted.id, deleted: true } });
}
