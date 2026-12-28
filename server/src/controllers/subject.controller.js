import { Assignment } from '../models/Assignment.js';
import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { Document } from '../models/Document.js';
import { Exam } from '../models/Exam.js';
import { StudySession } from '../models/StudySession.js';
import { Subject } from '../models/Subject.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import { deleteDocumentAssets } from '../services/rag.service.js';
import { cancelRemindersForSource } from '../services/reminder.service.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import { SUBJECT_SORT_FIELDS } from '../validators/academic.validator.js';

function escapeRegex(input) {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function safeInvalidate(userId, scopes) {
  try {
    await invalidateUserCaches(userId, scopes);
  } catch (err) {
    logger.warn({ err, userId, scopes }, 'Failed to invalidate caches');
  }
}

export async function listSubjects(req, res) {
  const query = req.validatedQuery ?? req.query;
  const { page, limit, skip, sort } = parsePagination(query, {
    allowedSortBy: SUBJECT_SORT_FIELDS,
    defaultSortBy: 'createdAt',
    defaultSortOrder: -1,
  });

  const filter = { userId: req.user.id };
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: pattern }, { code: pattern }];
  }

  const [items, total] = await Promise.all([
    Subject.find(filter).sort(sort).skip(skip).limit(limit),
    Subject.countDocuments(filter),
  ]);

  return sendPaginated(res, items, page, limit, total);
}

export async function createSubject(req, res) {
  try {
    const subject = await Subject.create({
      ...req.body,
      userId: req.user.id,
    });
    await safeInvalidate(req.user.id, ['attendance', 'dashboard']);
    return res.status(201).json({ data: subject });
  } catch (err) {
    if (err?.code === 11000) {
      throw Errors.conflict('A subject with this code already exists');
    }
    throw err;
  }
}

export async function getSubject(req, res) {
  const subject = await Subject.findOne({ _id: req.params.id, userId: req.user.id });
  if (!subject) throw Errors.notFound('Subject not found');
  return res.status(200).json({ data: subject });
}

export async function updateSubject(req, res) {
  try {
    const subject = await Subject.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id },
      { $set: req.body },
      { returnDocument: 'after', runValidators: true },
    );
    if (!subject) throw Errors.notFound('Subject not found');
    await safeInvalidate(req.user.id, ['attendance', 'dashboard']);
    return res.status(200).json({ data: subject });
  } catch (err) {
    if (err?.code === 11000) {
      throw Errors.conflict('A subject with this code already exists');
    }
    throw err;
  }
}

export async function deleteSubject(req, res) {
  const deleted = await Subject.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
  if (!deleted) throw Errors.notFound('Subject not found');

  const userId = req.user.id;
  const subjectId = deleted._id;

  const [assignments, exams, sessions, documents] = await Promise.all([
    Assignment.find({ userId, subjectId }).select('_id').lean(),
    Exam.find({ userId, subjectId }).select('_id').lean(),
    StudySession.find({ userId, subjectId }).select('_id').lean(),
    Document.find({ userId, subjectId }),
  ]);

  const reminderCancels = [
    ...assignments.map((a) => cancelRemindersForSource(userId, 'assignment', a._id)),
    ...exams.map((e) => cancelRemindersForSource(userId, 'exam', e._id)),
    ...sessions.map((s) => cancelRemindersForSource(userId, 'study_session', s._id)),
  ];
  const reminderResults = await Promise.allSettled(reminderCancels);
  for (const result of reminderResults) {
    if (result.status === 'rejected') {
      logger.warn(
        { err: result.reason, userId, subjectId: String(subjectId) },
        'Failed to cancel a reminder on subject delete',
      );
    }
  }

  for (const doc of documents) {
    try {
      await deleteDocumentAssets({ userId, document: doc });
    } catch (err) {
      logger.warn(
        { err, userId, documentId: String(doc._id), subjectId: String(subjectId) },
        'Failed to delete document assets on subject delete',
      );
    }
  }

  await Promise.all([
    Assignment.deleteMany({ userId, subjectId }),
    Exam.deleteMany({ userId, subjectId }),
    StudySession.deleteMany({ userId, subjectId }),
    AttendanceRecord.deleteMany({ userId, subjectId }),
  ]);

  await safeInvalidate(userId, ['attendance', 'dashboard']);
  return res.status(200).json({ data: { id: deleted.id, deleted: true } });
}
