import { Worker } from 'bullmq';
import { logger } from '../config/logger.js';
import { QUEUE_NAMES } from '../jobs/constants.js';
import { createNotificationOnce } from '../services/notification.service.js';
import { getQueueRedis } from '../services/redis.service.js';

export async function processReminderJob(job, { createNotification = createNotificationOnce } = {}) {
  const data = job?.data ?? {};
  const { userId, sourceType, sourceId, type, title, body, scheduledFor } = data;

  if (!userId || !sourceType || !sourceId || !type || !title || !body || !scheduledFor) {
    throw new Error(`Invalid reminder job payload for job ${job?.id ?? 'unknown'}`);
  }

  const result = await createNotification({
    userId,
    sourceType,
    sourceId,
    type,
    title,
    body,
    scheduledFor,
    sentAt: new Date(),
  });

  logger.info(
    {
      jobId: job.id,
      userId: String(userId),
      sourceType,
      type,
      created: result.created,
      duplicate: result.duplicate,
    },
    result.duplicate ? 'Reminder already delivered; skipped duplicate' : 'Reminder notification created',
  );

  return result;
}

export function startReminderWorker(connection = getQueueRedis()) {
  const worker = new Worker(
    QUEUE_NAMES.REMINDERS,
    (job) => processReminderJob(job),
    {
      connection,
      concurrency: 5,
    },
  );

  worker.on('completed', (job) => {
    logger.debug({ jobId: job.id }, 'Reminder job completed');
  });

  worker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, attemptsMade: job?.attemptsMade, errMessage: err?.message },
      'Reminder job failed',
    );
  });

  worker.on('error', (err) => {
    logger.warn({ errMessage: err?.message }, 'Reminder worker error');
  });

  logger.info({ queue: QUEUE_NAMES.REMINDERS }, 'Reminder worker started');
  return worker;
}
