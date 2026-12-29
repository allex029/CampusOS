import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { Assignment } from '../models/Assignment.js';
import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { Document } from '../models/Document.js';
import { Exam } from '../models/Exam.js';
import { McqSet } from '../models/McqSet.js';
import { RevisionPlan, normalizePlanUtcDate } from '../models/RevisionPlan.js';
import { StudySession } from '../models/StudySession.js';
import { Subject } from '../models/Subject.js';
import { Errors } from '../utils/AppError.js';
import { invalidateUserCaches } from './cache.service.js';

const PRIORITY_WEIGHT = { high: 3, medium: 2, low: 1 };
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toObjectId(id) {
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  return id;
}

export function toIsoDate(value) {
  const normalized = normalizePlanUtcDate(value);
  if (!(normalized instanceof Date) || Number.isNaN(normalized.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return normalized.toISOString().slice(0, 10);
}

function addUtcDays(date, days) {
  const base = normalizePlanUtcDate(date);
  return new Date(base.getTime() + days * MS_PER_DAY);
}

/**
 * Produces a concise topic label when an MCQ question lacks an explicit `topic`.
 */
export function deriveTopicLabel(question = {}) {
  const explicit = typeof question.topic === 'string' ? question.topic.trim() : '';
  if (explicit) return explicit.slice(0, 120);

  const rawText = String(question.question || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!rawText) return 'Untitled topic';

  const stripped = rawText
    .replace(/^(which of the following|what is(?: the)?|what are(?: the)?|why does|how does|when is)\s+/i, '')
    .replace(/[?.!,;:]+$/g, '')
    .trim();

  const candidate = stripped || rawText;
  if (candidate.length <= 64) {
    return candidate.charAt(0).toUpperCase() + candidate.slice(1);
  }

  const sliced = candidate.slice(0, 61);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > 24 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}...`;
}

/**
 * Pure aggregation of weak topics across MCQ sets owned by a single user.
 * Tracks per-question-index attempts, mistakes, accuracy %, source document, and page.
 * Sorted weakest-first (lowest accuracy, then most wrong attempts).
 */
export function aggregateWeakTopics(mcqSets = []) {
  const buckets = new Map();

  for (const mcqSet of mcqSets) {
    const mcqSetId = String(mcqSet._id ?? mcqSet.id ?? '');
    const documentId = String(mcqSet.documentId ?? '');
    const documentName = String(mcqSet.documentName || 'Untitled document');
    const questions = Array.isArray(mcqSet.questions) ? mcqSet.questions : [];
    const attempts = Array.isArray(mcqSet.attempts) ? mcqSet.attempts : [];

    for (const attempt of attempts) {
      const answers = Array.isArray(attempt?.answers) ? attempt.answers : [];
      for (let qIdx = 0; qIdx < questions.length; qIdx += 1) {
        if (qIdx >= answers.length) continue;
        const selected = answers[qIdx];
        if (typeof selected !== 'number') continue;

        const question = questions[qIdx];
        if (!question) continue;

        const key = `${mcqSetId}::${qIdx}`;
        let entry = buckets.get(key);
        if (!entry) {
          entry = {
            key,
            mcqSetId,
            documentId,
            documentName,
            questionIndex: qIdx,
            topic: deriveTopicLabel(question),
            questionPreview: String(question.question || '').trim().slice(0, 180),
            page: Math.max(1, Number.parseInt(question.page, 10) || 1),
            totalAttempts: 0,
            correctAttempts: 0,
            wrongAttempts: 0,
          };
          buckets.set(key, entry);
        }

        entry.totalAttempts += 1;
        if (selected === question.correctIndex) {
          entry.correctAttempts += 1;
        } else {
          entry.wrongAttempts += 1;
        }
      }
    }
  }

  const topics = Array.from(buckets.values()).map((entry) => ({
    ...entry,
    accuracy:
      entry.totalAttempts > 0
        ? Math.round((entry.correctAttempts / entry.totalAttempts) * 10000) / 100
        : 0,
  }));

  topics.sort((a, b) => {
    if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
    if (a.wrongAttempts !== b.wrongAttempts) return b.wrongAttempts - a.wrongAttempts;
    if (a.totalAttempts !== b.totalAttempts) return b.totalAttempts - a.totalAttempts;
    return a.topic.localeCompare(b.topic);
  });

  return topics;
}

export async function computeWeakTopics(userId) {
  const userObjectId = toObjectId(userId);
  const mcqSets = await McqSet.find({ userId: userObjectId })
    .select('_id documentId documentName questions attempts')
    .lean();
  return aggregateWeakTopics(mcqSets);
}

/**
 * Pure attendance calculator helper.
 * Excused classes are excluded from the denominator.
 * Zero counted classes yields percentage: null, canMiss: 0, mustAttend: 0, status: 'no_classes'.
 */
export function computeSubjectTargetMetrics(
  { present = 0, absent = 0, excused = 0 } = {},
  targetPercentage = 75,
) {
  const safePresent = Math.max(0, Number(present) || 0);
  const safeAbsent = Math.max(0, Number(absent) || 0);
  const safeExcused = Math.max(0, Number(excused) || 0);
  const total = safePresent + safeAbsent;
  const target = Math.min(100, Math.max(1, Number(targetPercentage) || 75));

  if (total === 0) {
    return {
      totalClasses: 0,
      present: safePresent,
      absent: safeAbsent,
      excused: safeExcused,
      percentage: null,
      meetsTarget: null,
      canMiss: 0,
      mustAttend: 0,
      unreachable: false,
      status: 'no_classes',
    };
  }

  const percentage = Math.round((safePresent / total) * 10000) / 100;
  const meetsTarget = safePresent * 100 + 1e-9 >= target * total;

  if (meetsTarget) {
    let canMiss = Math.max(0, Math.floor((safePresent * 100) / target - total + 1e-9));
    while (canMiss > 0 && safePresent * 100 + 1e-9 < target * (total + canMiss)) {
      canMiss -= 1;
    }
    return {
      totalClasses: total,
      present: safePresent,
      absent: safeAbsent,
      excused: safeExcused,
      percentage,
      meetsTarget: true,
      canMiss,
      mustAttend: 0,
      unreachable: false,
      status: 'safe',
    };
  }

  if (target >= 100) {
    return {
      totalClasses: total,
      present: safePresent,
      absent: safeAbsent,
      excused: safeExcused,
      percentage,
      meetsTarget: false,
      canMiss: 0,
      mustAttend: null,
      unreachable: true,
      status: 'unreachable',
    };
  }

  let mustAttend = Math.max(
    0,
    Math.ceil((target * total - 100 * safePresent) / (100 - target) - 1e-9),
  );
  while ((safePresent + mustAttend) * 100 + 1e-9 < target * (total + mustAttend)) {
    mustAttend += 1;
  }

  return {
    totalClasses: total,
    present: safePresent,
    absent: safeAbsent,
    excused: safeExcused,
    percentage,
    meetsTarget: false,
    canMiss: 0,
    mustAttend,
    unreachable: false,
    status: 'at_risk',
  };
}

/**
 * Pure attendance calculator for a collection of subjects.
 */
export function computeAttendanceCalculator({ subjects = [], targetPercentage = 75 } = {}) {
  const target = Math.min(100, Math.max(1, Number(targetPercentage) || 75));
  let totalPresent = 0;
  let totalAbsent = 0;
  let totalExcused = 0;

  const computedSubjects = subjects.map((subject) => {
    const present = Math.max(0, Number(subject.present) || 0);
    const absent = Math.max(0, Number(subject.absent) || 0);
    const excused = Math.max(0, Number(subject.excused) || 0);
    totalPresent += present;
    totalAbsent += absent;
    totalExcused += excused;

    const metrics = computeSubjectTargetMetrics({ present, absent, excused }, target);
    return {
      subjectId: String(subject.subjectId ?? subject._id ?? subject.id ?? ''),
      name: subject.name || 'Unnamed Subject',
      code: subject.code || '',
      color: subject.color || '#6366f1',
      ...metrics,
    };
  });

  const overall = computeSubjectTargetMetrics(
    { present: totalPresent, absent: totalAbsent, excused: totalExcused },
    target,
  );

  return {
    targetPercentage: target,
    overall,
    subjects: computedSubjects,
  };
}

export async function getAttendanceCalculator({ userId, targetPercentage = 75 }) {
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

  const countsBySubject = new Map();
  for (const row of aggRows) {
    countsBySubject.set(String(row._id), {
      present: Number(row.present) || 0,
      absent: Number(row.absent) || 0,
      excused: Number(row.excused) || 0,
    });
  }

  const mergedSubjects = subjects.map((subject) => {
    const id = String(subject._id);
    const counts = countsBySubject.get(id) ?? { present: 0, absent: 0, excused: 0 };
    return {
      subjectId: id,
      name: subject.name,
      code: subject.code,
      color: subject.color,
      ...counts,
    };
  });

  return computeAttendanceCalculator({ subjects: mergedSubjects, targetPercentage });
}

function chooseBlockDuration(preferred, remaining, dailyBudget) {
  if (dailyBudget < 45) {
    return remaining >= 15 ? Math.min(remaining, Math.max(15, dailyBudget)) : 0;
  }
  const clampedPreferred = Math.min(90, Math.max(45, preferred));
  if (remaining >= clampedPreferred) return clampedPreferred;
  if (remaining >= 45) return remaining;
  return 0;
}

/**
 * Pure schedule builder prioritizing:
 *  (a) Nearest upcoming exams
 *  (b) Weak MCQ topics (lowest accuracy first)
 *  (c) Unfinished assignments (nearest due date, highest priority first)
 * Never invents fake exams or subjects. Respects dailyHours * 60 minute caps using 45-90m blocks.
 */
export function buildRevisionPlanDraft({
  startDate,
  days = 7,
  dailyHours = 3,
  exams = [],
  weakTopics = [],
  assignments = [],
  subjects = [],
  documents = [],
} = {}) {
  const safeDays = Math.min(30, Math.max(1, Math.trunc(Number(days) || 7)));
  const safeDailyHours = Math.min(16, Math.max(0.5, Number(dailyHours) || 3));
  const dailyBudget = Math.floor(safeDailyHours * 60);

  const start = startDate ? normalizePlanUtcDate(startDate) : normalizePlanUtcDate(new Date());
  const end = addUtcDays(start, safeDays - 1);
  const horizonEndMs = addUtcDays(start, safeDays).getTime();

  const subjectById = new Map();
  for (const subj of subjects) {
    const id = String(subj._id ?? subj.id);
    subjectById.set(id, { id, name: subj.name || 'Subject', code: subj.code || '' });
  }

  const docSubjectById = new Map();
  for (const doc of documents) {
    const docId = String(doc._id ?? doc.id);
    const subjId = doc.subjectId ? String(doc.subjectId) : null;
    if (docId && subjId) docSubjectById.set(docId, subjId);
  }

  // (a) Upcoming exams sorted nearest first
  const sortedExams = exams
    .filter((exam) => {
      const startsAtMs = new Date(exam.startsAt).getTime();
      return Number.isFinite(startsAtMs) && startsAtMs >= start.getTime();
    })
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());

  const tasks = [];

  for (const exam of sortedExams) {
    const examMs = new Date(exam.startsAt).getTime();
    const withinHorizon = examMs <= horizonEndMs;
    const daysAway = Math.max(0, Math.floor((examMs - start.getTime()) / MS_PER_DAY));
    const subjectId = exam.subjectId ? String(exam.subjectId) : null;
    const subject = subjectId ? subjectById.get(subjectId) : null;
    const examTitle = (exam.title || '').trim() || `${subject?.name || 'Exam'} Exam`;

    // Give closer/in-horizon exams more dedicated revision blocks
    const blockCount = withinHorizon ? (daysAway <= 2 ? 3 : 2) : 1;
    const preferredDuration = withinHorizon && daysAway <= 2 ? 90 : 60;
    for (let i = 1; i <= blockCount; i += 1) {
      tasks.push({
        priority: withinHorizon ? 0 : 1,
        sortKey: examMs + i,
        source: 'exam',
        subjectId,
        subjectName: subject?.name || '',
        examId: String(exam._id ?? exam.id),
        topic:
          blockCount > 1
            ? `${examTitle} — Revision Block ${i}`
            : `${examTitle} — Revision`,
        preferredDuration,
      });
    }
  }

  // (b) Weak MCQ topics sorted lowest accuracy then most wrong attempts
  const sortedWeakTopics = [...weakTopics]
    .filter((t) => (t.wrongAttempts ?? 0) > 0 || (t.accuracy ?? 100) < 100)
    .sort((a, b) => {
      if (a.accuracy !== b.accuracy) return a.accuracy - b.accuracy;
      return (b.wrongAttempts ?? 0) - (a.wrongAttempts ?? 0);
    });

  sortedWeakTopics.forEach((wt, idx) => {
    const subjectId = wt.documentId ? docSubjectById.get(String(wt.documentId)) ?? null : null;
    const subject = subjectId ? subjectById.get(subjectId) : null;
    tasks.push({
      priority: 2,
      sortKey: idx,
      source: 'weak_topic',
      subjectId,
      subjectName: subject?.name || '',
      examId: null,
      topic: `Drill: ${wt.topic} (p.${wt.page})`.slice(0, 200),
      preferredDuration: wt.accuracy < 50 ? 60 : 45,
    });
  });

  // (c) Unfinished assignments ordered by due date then priority
  const unfinished = assignments
    .filter((a) => a.status !== 'completed')
    .sort((a, b) => {
      const aDue = new Date(a.dueAt).getTime();
      const bDue = new Date(b.dueAt).getTime();
      if (aDue !== bDue) return aDue - bDue;
      return (PRIORITY_WEIGHT[b.priority] || 2) - (PRIORITY_WEIGHT[a.priority] || 2);
    });

  unfinished.forEach((assignment, idx) => {
    const subjectId = assignment.subjectId ? String(assignment.subjectId) : null;
    const subject = subjectId ? subjectById.get(subjectId) : null;
    tasks.push({
      priority: 3,
      sortKey: new Date(assignment.dueAt).getTime() + idx,
      source: 'unfinished',
      subjectId,
      subjectName: subject?.name || '',
      examId: null,
      topic: `Assignment: ${String(assignment.title || 'Pending Task').trim()}`.slice(0, 200),
      preferredDuration: assignment.priority === 'high' ? 60 : 45,
    });
  });

  tasks.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    return a.sortKey - b.sortKey;
  });

  const items = [];
  let taskIdx = 0;

  for (let dayOffset = 0; dayOffset < safeDays && taskIdx < tasks.length; dayOffset += 1) {
    const currentDate = addUtcDays(start, dayOffset);
    const dateStr = toIsoDate(currentDate);
    let remaining = dailyBudget;

    while (remaining > 0 && taskIdx < tasks.length) {
      const task = tasks[taskIdx];
      const duration = chooseBlockDuration(task.preferredDuration, remaining, dailyBudget);
      if (duration <= 0) break;

      items.push({
        date: dateStr,
        subjectId: task.subjectId,
        subjectName: task.subjectName,
        topic: task.topic,
        examId: task.examId,
        durationMinutes: duration,
        source: task.source,
      });

      remaining -= duration;
      taskIdx += 1;
    }
  }

  const totalMinutes = items.reduce((sum, item) => sum + item.durationMinutes, 0);
  const nearestExam = sortedExams[0];
  const title = nearestExam
    ? `${(nearestExam.title || '').trim() || 'Exam'} Revision Plan`.slice(0, 160)
    : `Study Revision Plan (${toIsoDate(start)})`;

  return {
    title,
    startDate: toIsoDate(start),
    endDate: toIsoDate(end),
    days: safeDays,
    dailyHours: safeDailyHours,
    dailyBudgetMinutes: dailyBudget,
    items,
    summary: {
      totalItems: items.length,
      totalMinutes,
      examBlocks: items.filter((i) => i.source === 'exam').length,
      weakTopicBlocks: items.filter((i) => i.source === 'weak_topic').length,
      unfinishedBlocks: items.filter((i) => i.source === 'unfinished').length,
      availableExams: sortedExams.length,
      availableWeakTopics: sortedWeakTopics.length,
      availableAssignments: unfinished.length,
    },
  };
}

export async function generateRevisionPlanDraft({
  userId,
  startDate,
  days = 7,
  dailyHours = 3,
  examIds,
}) {
  const userObjectId = toObjectId(userId);
  const examFilter = { userId: userObjectId };

  if (Array.isArray(examIds) && examIds.length > 0) {
    const uniqueExamIds = [...new Set(examIds.map(String))];
    const ownedCount = await Exam.countDocuments({
      _id: { $in: uniqueExamIds.map(toObjectId) },
      userId: userObjectId,
    });
    if (ownedCount !== uniqueExamIds.length) {
      throw Errors.notFound('One or more selected exams were not found');
    }
    examFilter._id = { $in: uniqueExamIds.map(toObjectId) };
  }

  const [exams, subjects, assignments, documents, weakTopics] = await Promise.all([
    Exam.find(examFilter).sort({ startsAt: 1 }).lean(),
    Subject.find({ userId: userObjectId }).sort({ name: 1 }).lean(),
    Assignment.find({ userId: userObjectId, status: { $ne: 'completed' } })
      .sort({ dueAt: 1 })
      .lean(),
    Document.find({ userId: userObjectId }).select('_id subjectId').lean(),
    computeWeakTopics(userId),
  ]);

  return buildRevisionPlanDraft({
    startDate,
    days,
    dailyHours,
    exams,
    weakTopics,
    assignments,
    subjects,
    documents,
  });
}

export async function listRevisionPlans(userId) {
  const userObjectId = toObjectId(userId);
  return RevisionPlan.find({ userId: userObjectId }).sort({ createdAt: -1 });
}

export async function saveRevisionPlan({ userId, title, dailyHours, startDate, endDate, items }) {
  const userObjectId = toObjectId(userId);

  const uniqueSubjectIds = [
    ...new Set(items.map((item) => item.subjectId).filter(Boolean).map(String)),
  ];
  const uniqueExamIds = [
    ...new Set(items.map((item) => item.examId).filter(Boolean).map(String)),
  ];

  let subjectDocs = [];
  if (uniqueSubjectIds.length > 0) {
    subjectDocs = await Subject.find({
      _id: { $in: uniqueSubjectIds.map(toObjectId) },
      userId: userObjectId,
    })
      .select('_id name')
      .lean();
    if (subjectDocs.length !== uniqueSubjectIds.length) {
      throw Errors.notFound('Subject not found');
    }
  }

  if (uniqueExamIds.length > 0) {
    const ownedExamCount = await Exam.countDocuments({
      _id: { $in: uniqueExamIds.map(toObjectId) },
      userId: userObjectId,
    });
    if (ownedExamCount !== uniqueExamIds.length) {
      throw Errors.notFound('Exam not found');
    }
  }

  const subjectNameById = new Map(subjectDocs.map((s) => [String(s._id), s.name]));

  // Track minute offset per calendar day so created StudySessions don't overlap identically
  const dayOffsetMinutes = new Map();
  const createdSessions = [];
  const planItems = [];

  for (const item of items) {
    const normalizedDate = normalizePlanUtcDate(item.date);
    const dateKey = toIsoDate(normalizedDate);
    const subjectId = item.subjectId ? String(item.subjectId) : null;
    const examId = item.examId ? String(item.examId) : null;
    const resolvedSubjectName =
      (item.subjectName || '').trim() || (subjectId ? subjectNameById.get(subjectId) || '' : '');

    let studySessionId = null;
    if (subjectId) {
      const offsetMins = dayOffsetMinutes.get(dateKey) ?? 0;
      const startsAt = new Date(normalizedDate.getTime() + (9 * 60 + offsetMins) * 60 * 1000);
      dayOffsetMinutes.set(dateKey, offsetMins + item.durationMinutes + 15);

      const session = await StudySession.create({
        userId: userObjectId,
        subjectId: toObjectId(subjectId),
        examId: examId ? toObjectId(examId) : null,
        title: item.topic.slice(0, 160),
        startsAt,
        durationMinutes: item.durationMinutes,
        status: 'planned',
      });
      studySessionId = session._id;
      createdSessions.push(session);
    }

    planItems.push({
      date: normalizedDate,
      subjectId: subjectId ? toObjectId(subjectId) : null,
      subjectName: resolvedSubjectName,
      topic: item.topic,
      examId: examId ? toObjectId(examId) : null,
      durationMinutes: item.durationMinutes,
      source: item.source || 'manual',
      studySessionId,
    });
  }

  const plan = await RevisionPlan.create({
    userId: userObjectId,
    title,
    dailyHours,
    startDate: normalizePlanUtcDate(startDate),
    endDate: normalizePlanUtcDate(endDate),
    items: planItems,
  });

  try {
    await invalidateUserCaches(userId, ['dashboard']);
  } catch (err) {
    logger.warn({ err, userId }, 'Failed to invalidate dashboard cache after saving revision plan');
  }

  return { plan, createdSessions };
}
