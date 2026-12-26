import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_JOB_OPTIONS,
  JOB_NAMES,
  NOTIFICATION_TYPES,
  QUEUE_NAMES,
  buildIngestionJobId,
  buildReminderJobId,
} from '../../src/jobs/constants.js';
import {
  __setQueueFactoryForTest,
  removeJobById,
  upsertJob,
} from '../../src/services/queue.service.js';
import {
  cancelRemindersForSource,
  enqueueDocumentIngestion,
  scheduleAssignmentReminders,
  scheduleExamReminders,
  scheduleStudySessionReminder,
} from '../../src/services/reminder.service.js';
import { __setRedisClientsForTest } from '../../src/services/redis.service.js';

function createFakeQueue() {
  const jobs = new Map();
  return {
    jobs,
    getJob: vi.fn(async (id) => jobs.get(id) ?? null),
    add: vi.fn(async (name, data, options = {}) => {
      const id = options.jobId ?? `auto-${jobs.size + 1}`;
      const record = {
        id,
        name,
        data,
        opts: options,
        state: options.delay > 0 ? 'delayed' : 'waiting',
        getState: vi.fn(async function getState() {
          return this.state;
        }),
        remove: vi.fn(async function remove() {
          jobs.delete(id);
        }),
      };
      jobs.set(id, record);
      return record;
    }),
    close: vi.fn(async () => {}),
  };
}

describe('Job constants & stable IDs', () => {
  it('builds deterministic job IDs matching CONTRACTS.md', () => {
    expect(buildIngestionJobId('doc123')).toBe('ingest-doc123');
    expect(
      buildReminderJobId({
        userId: 'u1',
        sourceType: 'assignment',
        sourceId: 'a1',
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_24H,
      }),
    ).toBe('rem-u1-assignment-a1-assignment_due_24h');
  });

  it('defines retry/backoff policies per CONTRACTS.md', () => {
    expect(DEFAULT_JOB_OPTIONS.documentIngestion.attempts).toBe(3);
    expect(DEFAULT_JOB_OPTIONS.documentIngestion.backoff).toEqual({
      type: 'exponential',
      delay: 2000,
    });
    expect(DEFAULT_JOB_OPTIONS.reminders.attempts).toBe(3);
    expect(DEFAULT_JOB_OPTIONS.reminders.backoff).toEqual({
      type: 'exponential',
      delay: 5000,
    });
  });
});

describe('Queue upsert & removal semantics', () => {
  let queues;

  beforeEach(() => {
    queues = new Map();
    __setQueueFactoryForTest((name) => {
      const q = createFakeQueue();
      queues.set(name, q);
      return q;
    });
  });

  afterEach(() => {
    __setQueueFactoryForTest(null);
    __setRedisClientsForTest({});
  });

  it('replaces delayed/waiting jobs when upsertJob is called with same jobId', async () => {
    const first = await upsertJob(
      QUEUE_NAMES.REMINDERS,
      JOB_NAMES.SEND_REMINDER,
      { title: 'Old' },
      { jobId: 'rem-1', delay: 5000 },
    );
    expect(first.data.title).toBe('Old');

    const second = await upsertJob(
      QUEUE_NAMES.REMINDERS,
      JOB_NAMES.SEND_REMINDER,
      { title: 'Updated' },
      { jobId: 'rem-1', delay: 10000 },
    );
    expect(second.data.title).toBe('Updated');
    expect(second.opts.delay).toBe(10000);
    expect(first.remove).toHaveBeenCalledTimes(1);
  });

  it('does not remove an active job during upsert or remove', async () => {
    const job = await upsertJob(
      QUEUE_NAMES.DOCUMENT_INGESTION,
      JOB_NAMES.INGEST_PDF,
      { documentId: 'd1' },
      { jobId: 'ingest-d1' },
    );
    job.state = 'active';

    const result = await upsertJob(
      QUEUE_NAMES.DOCUMENT_INGESTION,
      JOB_NAMES.INGEST_PDF,
      { documentId: 'd1', retry: true },
      { jobId: 'ingest-d1' },
    );
    expect(result).toBe(job);
    expect(job.remove).not.toHaveBeenCalled();
    expect(await removeJobById(QUEUE_NAMES.DOCUMENT_INGESTION, 'ingest-d1')).toBe(false);
  });

  it('returns null/false gracefully when Redis is unavailable', async () => {
    __setQueueFactoryForTest(null);
    __setRedisClientsForTest({
      queue: {
        status: 'close',
        connect: vi.fn(async () => {
          throw new Error('ECONNREFUSED');
        }),
        on: vi.fn(),
        off: vi.fn(),
        once: vi.fn(),
      },
    });

    expect(
      await upsertJob(QUEUE_NAMES.REMINDERS, JOB_NAMES.SEND_REMINDER, {}, { jobId: 'x' }),
    ).toBeNull();
    expect(await removeJobById(QUEUE_NAMES.REMINDERS, 'x')).toBe(false);
  });
});

describe('Reminder & ingestion scheduling', () => {
  let queues;
  const now = new Date('2026-12-26T10:00:00.000Z').getTime();

  beforeEach(() => {
    queues = new Map();
    __setQueueFactoryForTest((name) => {
      const q = createFakeQueue();
      queues.set(name, q);
      return q;
    });
  });

  afterEach(() => {
    __setQueueFactoryForTest(null);
  });

  it('schedules 24h and 2h reminders for future assignment and replaces on dueAt change', async () => {
    const dueAt = new Date(now + 48 * 60 * 60 * 1000);
    const ids = await scheduleAssignmentReminders(
      { id: 'a1', userId: 'u1', title: 'DBMS Lab', dueAt, status: 'pending' },
      { now },
    );
    expect(ids).toEqual([
      'rem-u1-assignment-a1-assignment_due_24h',
      'rem-u1-assignment-a1-assignment_due_2h',
    ]);

    const reminderQueue = queues.get(QUEUE_NAMES.REMINDERS);
    const job24 = reminderQueue.jobs.get(ids[0]);
    expect(job24.opts.delay).toBe(24 * 60 * 60 * 1000);

    // Move dueAt to 3 hours out -> 24h slot is now in the past (removed), 2h slot replaced (delay 1h)
    const soonerDue = new Date(now + 3 * 60 * 60 * 1000);
    const updatedIds = await scheduleAssignmentReminders(
      { id: 'a1', userId: 'u1', title: 'DBMS Lab', dueAt: soonerDue, status: 'pending' },
      { now },
    );
    expect(updatedIds).toEqual(['rem-u1-assignment-a1-assignment_due_2h']);
    expect(reminderQueue.jobs.has('rem-u1-assignment-a1-assignment_due_24h')).toBe(false);
    expect(reminderQueue.jobs.get(updatedIds[0]).opts.delay).toBe(1 * 60 * 60 * 1000);
  });

  it('cancels existing reminders when assignment is marked completed', async () => {
    const dueAt = new Date(now + 48 * 60 * 60 * 1000);
    await scheduleAssignmentReminders(
      { id: 'a2', userId: 'u1', title: 'OS Essay', dueAt, status: 'pending' },
      { now },
    );
    const reminderQueue = queues.get(QUEUE_NAMES.REMINDERS);
    expect(reminderQueue.jobs.size).toBe(2);

    const ids = await scheduleAssignmentReminders(
      { id: 'a2', userId: 'u1', title: 'OS Essay', dueAt, status: 'completed' },
      { now },
    );
    expect(ids).toEqual([]);
    expect(reminderQueue.jobs.size).toBe(0);
  });

  it('schedules 24h and 2h exam reminders with location', async () => {
    const startsAt = new Date(now + 30 * 60 * 60 * 1000);
    const ids = await scheduleExamReminders(
      { _id: 'e1', userId: 'u1', title: 'Midterm', location: 'Room 204', startsAt },
      { now },
    );
    expect(ids).toHaveLength(2);
    const job = queues.get(QUEUE_NAMES.REMINDERS).jobs.get(ids[0]);
    expect(job.data.body).toContain('Room 204');
  });

  it('schedules 15m study session reminder and skips completed/skipped sessions', async () => {
    const startsAt = new Date(now + 60 * 60 * 1000);
    const ids = await scheduleStudySessionReminder(
      { id: 's1', userId: 'u1', title: 'Graphs Review', startsAt, status: 'planned' },
      { now },
    );
    expect(ids).toEqual(['rem-u1-study_session-s1-study_session_soon']);
    expect(queues.get(QUEUE_NAMES.REMINDERS).jobs.get(ids[0]).opts.delay).toBe(45 * 60 * 1000);

    const skippedIds = await scheduleStudySessionReminder(
      { id: 's1', userId: 'u1', title: 'Graphs Review', startsAt, status: 'skipped' },
      { now },
    );
    expect(skippedIds).toEqual([]);
    expect(queues.get(QUEUE_NAMES.REMINDERS).jobs.size).toBe(0);
  });

  it('cancels all reminders for a deleted source', async () => {
    const startsAt = new Date(now + 48 * 60 * 60 * 1000);
    await scheduleExamReminders({ id: 'e9', userId: 'u1', title: 'Final', startsAt }, { now });
    expect(await cancelRemindersForSource('u1', 'exam', 'e9')).toBe(2);
    expect(await cancelRemindersForSource('u1', 'exam', 'e9')).toBe(0);
  });

  it('enqueues document ingestion job with stable ID and retry policy', async () => {
    const job = await enqueueDocumentIngestion({
      documentId: 'doc42',
      userId: 'u1',
      subjectId: 'sub1',
    });
    expect(job.id).toBe('ingest-doc42');
    expect(job.name).toBe(JOB_NAMES.INGEST_PDF);
    expect(job.data).toEqual({ documentId: 'doc42', userId: 'u1', subjectId: 'sub1' });
    expect(job.opts.attempts).toBe(3);
  });
});
