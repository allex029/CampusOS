import { Assignment } from '../models/Assignment.js';
import { Subject } from '../models/Subject.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import {
  cancelRemindersForSource,
  scheduleAssignmentReminders,
} from '../services/reminder.service.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { ASSIGNMENT_SORT_FIELDS } from '../validators/academic.validator.js';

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

export async function listAssignments(req, res) {
  const query = req.validatedQuery ?? req.query;
  const { page, limit, skip, sort } = parsePagination(query, {
    allowedSortBy: ASSIGNMENT_SORT_FIELDS,
    defaultSortBy: 'dueAt',
    defaultSortOrder: 1,
  });

  const filter = { userId: req.user.id };
  if (query.subjectId) filter.subjectId = query.subjectId;
  if (query.status) filter.status = query.status;
  if (query.priority) filter.priority = query.priority;
  if (query.from || query.to) {
    filter.dueAt = {};
    if (query.from) filter.dueAt.$gte = parseDateBound(query.from, false);
    if (query.to) filter.dueAt.$lte = parseDateBound(query.to, true);
  }

  const [items, total] = await Promise.all([
    Assignment.find(filter).sort(sort).skip(skip).limit(limit),
    Assignment.countDocuments(filter),
  ]);

  return sendPaginated(res, items, page, limit, total);
}

export async function createAssignment(req, res) {
  await ensureSubjectOwned(req.user.id, req.body.subjectId);

  const assignment = await Assignment.create({
    ...req.body,
    dueAt: new Date(req.body.dueAt),
    userId: req.user.id,
  });

  await safeInvalidate(req.user.id, ['dashboard']);
  if (assignment.status !== 'completed') {
    await safeReminder('scheduleAssignmentReminders', () =>
      scheduleAssignmentReminders(assignment),
    );
  }

  return res.status(201).json({ data: assignment });
}

export async function getAssignment(req, res) {
  const assignment = await Assignment.findOne({ _id: req.params.id, userId: req.user.id });
  if (!assignment) throw Errors.notFound('Assignment not found');
  return res.status(200).json({ data: assignment });
}

export async function updateAssignment(req, res) {
  if (req.body.subjectId) {
    await ensureSubjectOwned(req.user.id, req.body.subjectId);
  }

  const updates = { ...req.body };
  if (updates.dueAt) {
    updates.dueAt = new Date(updates.dueAt);
  }

  const assignment = await Assignment.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id },
    { $set: updates },
    { returnDocument: 'after', runValidators: true },
  );
  if (!assignment) throw Errors.notFound('Assignment not found');

  await safeInvalidate(req.user.id, ['dashboard']);
  if (assignment.status === 'completed') {
    await safeReminder('cancelAssignmentReminders', () =>
      cancelRemindersForSource(req.user.id, 'assignment', assignment.id),
    );
  } else {
    await safeReminder('rescheduleAssignmentReminders', () =>
      scheduleAssignmentReminders(assignment),
    );
  }

  return res.status(200).json({ data: assignment });
}

export async function deleteAssignment(req, res) {
  const deleted = await Assignment.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
  if (!deleted) throw Errors.notFound('Assignment not found');

  await safeInvalidate(req.user.id, ['dashboard']);
  await safeReminder('cancelAssignmentReminders', () =>
    cancelRemindersForSource(req.user.id, 'assignment', deleted.id),
  );

  return res.status(200).json({ data: { id: deleted.id, deleted: true } });
}
