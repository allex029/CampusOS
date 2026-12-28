export const QUEUE_NAMES = Object.freeze({
  DOCUMENT_INGESTION: 'document-ingestion',
  DOCUMENT_SUMMARIES: 'document-summaries',
  REMINDERS: 'reminders',
});

export const JOB_NAMES = Object.freeze({
  INGEST_PDF: 'ingest-pdf',
  SUMMARIZE_PDF: 'summarize-pdf',
  SEND_REMINDER: 'send-reminder',
});

export const NOTIFICATION_TYPES = Object.freeze({
  ASSIGNMENT_DUE_24H: 'assignment_due_24h',
  ASSIGNMENT_DUE_2H: 'assignment_due_2h',
  EXAM_UPCOMING_24H: 'exam_upcoming_24h',
  EXAM_UPCOMING_2H: 'exam_upcoming_2h',
  STUDY_SESSION_SOON: 'study_session_soon',
  DOCUMENT_READY: 'document_ready',
  DOCUMENT_FAILED: 'document_failed',
  SUMMARY_READY: 'summary_ready',
  SUMMARY_FAILED: 'summary_failed',
});

export const REMINDER_OFFSETS_MS = Object.freeze({
  HOURS_24: 24 * 60 * 60 * 1000,
  HOURS_2: 2 * 60 * 60 * 1000,
  MINUTES_15: 15 * 60 * 1000,
});

export const SOURCE_REMINDER_TYPES = Object.freeze({
  assignment: [
    NOTIFICATION_TYPES.ASSIGNMENT_DUE_24H,
    NOTIFICATION_TYPES.ASSIGNMENT_DUE_2H,
  ],
  exam: [NOTIFICATION_TYPES.EXAM_UPCOMING_24H, NOTIFICATION_TYPES.EXAM_UPCOMING_2H],
  study_session: [NOTIFICATION_TYPES.STUDY_SESSION_SOON],
});

export const RETENTION_POLICIES = Object.freeze({
  removeOnComplete: { age: 24 * 60 * 60, count: 1000 },
  removeOnFail: { age: 7 * 24 * 60 * 60, count: 500 },
});

export const DEFAULT_JOB_OPTIONS = Object.freeze({
  documentIngestion: Object.freeze({
    attempts: 3,
    backoff: Object.freeze({ type: 'exponential', delay: 2000 }),
    ...RETENTION_POLICIES,
  }),
  documentSummaries: Object.freeze({
    attempts: 1, // Summary worker manages resumable pacing, pauses, and retry-after explicitly
    ...RETENTION_POLICIES,
  }),
  reminders: Object.freeze({
    attempts: 3,
    backoff: Object.freeze({ type: 'exponential', delay: 5000 }),
    ...RETENTION_POLICIES,
  }),
});

export function buildIngestionJobId(documentId) {
  return `ingest-${String(documentId)}`;
}

export function buildSummaryJobId(summaryJobId, resumeAttempt = 0) {
  const attempt = Number.isInteger(resumeAttempt) && resumeAttempt > 0 ? resumeAttempt : 0;
  return attempt > 0 ? `sum-${String(summaryJobId)}-r${attempt}` : `sum-${String(summaryJobId)}`;
}

export function buildReminderJobId({ userId, sourceType, sourceId, type }) {
  return `rem-${String(userId)}-${String(sourceType)}-${String(sourceId)}-${String(type)}`;
}
