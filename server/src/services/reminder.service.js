import {
  DEFAULT_JOB_OPTIONS,
  JOB_NAMES,
  NOTIFICATION_TYPES,
  QUEUE_NAMES,
  REMINDER_OFFSETS_MS,
  SOURCE_REMINDER_TYPES,
  buildIngestionJobId,
  buildReminderJobId,
  buildSummaryJobId,
} from '../jobs/constants.js';
import { removeJobById, upsertJob } from './queue.service.js';

function extractId(value) {
  if (!value) return '';
  if (typeof value === 'object' && value._id) return String(value._id);
  return String(value);
}

function toTimestamp(value) {
  if (!value) return Number.NaN;
  const date = value instanceof Date ? value : new Date(value);
  return date.getTime();
}

async function scheduleReminderSlot({
  userId,
  sourceType,
  sourceId,
  type,
  title,
  body,
  eventTimeMs,
  offsetMs,
  nowMs,
}) {
  const jobId = buildReminderJobId({ userId, sourceType, sourceId, type });
  const triggerMs = eventTimeMs - offsetMs;

  if (!Number.isFinite(triggerMs) || triggerMs <= nowMs) {
    // Remove any previously scheduled stale job when deadline moves into the past
    await removeJobById(QUEUE_NAMES.REMINDERS, jobId);
    return null;
  }

  const scheduledFor = new Date(triggerMs).toISOString();
  const delay = triggerMs - nowMs;

  const job = await upsertJob(
    QUEUE_NAMES.REMINDERS,
    JOB_NAMES.SEND_REMINDER,
    {
      userId,
      sourceType,
      sourceId,
      type,
      title,
      body,
      scheduledFor,
    },
    {
      ...DEFAULT_JOB_OPTIONS.reminders,
      jobId,
      delay,
    },
  );

  return job ? (job.id ?? jobId) : null;
}

export async function cancelRemindersForSource(userId, sourceType, sourceId) {
  const uid = extractId(userId);
  const sid = extractId(sourceId);
  const types = SOURCE_REMINDER_TYPES[sourceType] ?? [];
  if (!uid || !sid || types.length === 0) return 0;

  let removedCount = 0;
  for (const type of types) {
    const jobId = buildReminderJobId({ userId: uid, sourceType, sourceId: sid, type });
    const removed = await removeJobById(QUEUE_NAMES.REMINDERS, jobId);
    if (removed) removedCount += 1;
  }
  return removedCount;
}

export async function scheduleAssignmentReminders(assignment, { now = Date.now() } = {}) {
  if (!assignment) return [];
  const userId = extractId(assignment.userId);
  const sourceId = extractId(assignment.id ?? assignment._id);
  if (!userId || !sourceId) return [];

  if (assignment.status === 'completed') {
    await cancelRemindersForSource(userId, 'assignment', sourceId);
    return [];
  }

  const dueMs = toTimestamp(assignment.dueAt);
  if (!Number.isFinite(dueMs)) return [];

  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const titleText = assignment.title || 'Assignment';
  const slots = [
    {
      type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_24H,
      offsetMs: REMINDER_OFFSETS_MS.HOURS_24,
      title: `Assignment due in 24h: ${titleText}`,
      body: `"${titleText}" is due in 24 hours.`,
    },
    {
      type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_2H,
      offsetMs: REMINDER_OFFSETS_MS.HOURS_2,
      title: `Assignment due in 2h: ${titleText}`,
      body: `"${titleText}" is due in 2 hours. Submit it soon!`,
    },
  ];

  const scheduledIds = [];
  for (const slot of slots) {
    const id = await scheduleReminderSlot({
      userId,
      sourceType: 'assignment',
      sourceId,
      type: slot.type,
      title: slot.title.slice(0, 160),
      body: slot.body.slice(0, 500),
      eventTimeMs: dueMs,
      offsetMs: slot.offsetMs,
      nowMs,
    });
    if (id) scheduledIds.push(String(id));
  }
  return scheduledIds;
}

export async function scheduleExamReminders(exam, { now = Date.now() } = {}) {
  if (!exam) return [];
  const userId = extractId(exam.userId);
  const sourceId = extractId(exam.id ?? exam._id);
  if (!userId || !sourceId) return [];

  const startsMs = toTimestamp(exam.startsAt);
  if (!Number.isFinite(startsMs)) return [];

  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const titleText = exam.title || 'Upcoming Exam';
  const locationSuffix = exam.location ? ` at ${exam.location}` : '';

  const slots = [
    {
      type: NOTIFICATION_TYPES.EXAM_UPCOMING_24H,
      offsetMs: REMINDER_OFFSETS_MS.HOURS_24,
      title: `Exam in 24h: ${titleText}`,
      body: `Your exam "${titleText}" starts in 24 hours${locationSuffix}.`,
    },
    {
      type: NOTIFICATION_TYPES.EXAM_UPCOMING_2H,
      offsetMs: REMINDER_OFFSETS_MS.HOURS_2,
      title: `Exam in 2h: ${titleText}`,
      body: `Your exam "${titleText}" starts in 2 hours${locationSuffix}.`,
    },
  ];

  const scheduledIds = [];
  for (const slot of slots) {
    const id = await scheduleReminderSlot({
      userId,
      sourceType: 'exam',
      sourceId,
      type: slot.type,
      title: slot.title.slice(0, 160),
      body: slot.body.slice(0, 500),
      eventTimeMs: startsMs,
      offsetMs: slot.offsetMs,
      nowMs,
    });
    if (id) scheduledIds.push(String(id));
  }
  return scheduledIds;
}

export async function scheduleStudySessionReminder(session, { now = Date.now() } = {}) {
  if (!session) return [];
  const userId = extractId(session.userId);
  const sourceId = extractId(session.id ?? session._id);
  if (!userId || !sourceId) return [];

  if (session.status === 'completed' || session.status === 'skipped') {
    await cancelRemindersForSource(userId, 'study_session', sourceId);
    return [];
  }

  const startsMs = toTimestamp(session.startsAt);
  if (!Number.isFinite(startsMs)) return [];

  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const titleText = session.title || 'Study Session';
  const id = await scheduleReminderSlot({
    userId,
    sourceType: 'study_session',
    sourceId,
    type: NOTIFICATION_TYPES.STUDY_SESSION_SOON,
    title: `Study session in 15m: ${titleText}`.slice(0, 160),
    body: `Your study session "${titleText}" begins in 15 minutes.`.slice(0, 500),
    eventTimeMs: startsMs,
    offsetMs: REMINDER_OFFSETS_MS.MINUTES_15,
    nowMs,
  });

  return id ? [String(id)] : [];
}

export async function enqueueDocumentIngestion({ documentId, userId, subjectId }) {
  const docId = extractId(documentId);
  const uid = extractId(userId);
  const sid = extractId(subjectId);
  if (!docId || !uid || !sid) return null;

  const jobId = buildIngestionJobId(docId);
  return upsertJob(
    QUEUE_NAMES.DOCUMENT_INGESTION,
    JOB_NAMES.INGEST_PDF,
    {
      documentId: docId,
      userId: uid,
      subjectId: sid,
    },
    {
      ...DEFAULT_JOB_OPTIONS.documentIngestion,
      jobId,
    },
  );
}

export async function enqueueSummaryJob({
  summaryJobId,
  userId,
  documentId,
  delayMs = 0,
  resumeAttempt = 0,
}) {
  const sjId = extractId(summaryJobId);
  const uid = extractId(userId);
  const docId = extractId(documentId);
  if (!sjId || !uid || !docId) return null;

  // Use a unique jobId per resume attempt so scheduling a delayed resume from inside
  // the currently active BullMQ tick is never silently skipped by upsertJob.
  const jobId = buildSummaryJobId(sjId, resumeAttempt);
  const safeDelay = Math.max(0, Math.round(Number(delayMs) || 0));
  return upsertJob(
    QUEUE_NAMES.DOCUMENT_SUMMARIES,
    JOB_NAMES.SUMMARIZE_PDF,
    {
      summaryJobId: sjId,
      userId: uid,
      documentId: docId,
      resumeAttempt,
    },
    {
      ...DEFAULT_JOB_OPTIONS.documentSummaries,
      jobId,
      ...(safeDelay > 0 ? { delay: safeDelay } : {}),
    },
  );
}

export async function cancelSummaryJob(summaryJobId, resumeAttempt = 0) {
  const sjId = extractId(summaryJobId);
  if (!sjId) return false;
  let removedAny = false;
  for (let a = 0; a <= Math.max(0, Number(resumeAttempt) || 0); a += 1) {
    const removed = await removeJobById(QUEUE_NAMES.DOCUMENT_SUMMARIES, buildSummaryJobId(sjId, a));
    if (removed) removedAny = true;
  }
  return removedAny;
}
