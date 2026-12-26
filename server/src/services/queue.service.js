import { Queue } from 'bullmq';
import { logger } from '../config/logger.js';
import { QUEUE_NAMES } from '../jobs/constants.js';
import { getQueueRedis, isQueueRedisReady } from './redis.service.js';

const queues = new Map();
let customQueueFactory = null;
const lastQueueWarnAt = new Map();
const WARN_THROTTLE_MS = 30000;

function logQueueWarning(queueName, message, err) {
  const now = Date.now();
  const prev = lastQueueWarnAt.get(queueName) || 0;
  if (now - prev < WARN_THROTTLE_MS) return;
  lastQueueWarnAt.set(queueName, now);
  logger.warn({ queueName, errMessage: err?.message }, message);
}

function getOrCreateQueue(name) {
  if (queues.has(name)) return queues.get(name);
  const queue = customQueueFactory
    ? customQueueFactory(name)
    : new Queue(name, {
        connection: getQueueRedis(),
      });
  queues.set(name, queue);
  return queue;
}

export function getDocumentIngestionQueue() {
  return getOrCreateQueue(QUEUE_NAMES.DOCUMENT_INGESTION);
}

export function getRemindersQueue() {
  return getOrCreateQueue(QUEUE_NAMES.REMINDERS);
}

export function getQueue(name) {
  if (name === QUEUE_NAMES.DOCUMENT_INGESTION) return getDocumentIngestionQueue();
  if (name === QUEUE_NAMES.REMINDERS) return getRemindersQueue();
  return getOrCreateQueue(name);
}

async function canUseQueue() {
  if (customQueueFactory) return true;
  if (isQueueRedisReady()) return true;
  // Trigger lazy connection and give initial handshake a brief window so the
  // very first upload/reminder after startup succeeds instead of failing cold.
  const client = getQueueRedis();
  if (isQueueRedisReady()) return true;
  if (client && (client.status === 'wait' || client.status === 'connecting')) {
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        client.off('ready', done);
        client.off('error', done);
        resolve();
      };
      const timer = setTimeout(done, 1500);
      client.once('ready', done);
      client.once('error', done);
    });
  }
  return isQueueRedisReady();
}

/**
 * Idempotently add or replace a job with a stable jobId.
 * When a job with the same ID is delayed/waiting/completed/failed, it is removed
 * and re-added so updated payloads or deadlines take effect immediately.
 */
export async function upsertJob(queueName, jobName, data, options = {}) {
  if (!(await canUseQueue())) {
    logQueueWarning(queueName, 'Redis unavailable; skipping job enqueue');
    return null;
  }

  try {
    const queue = getQueue(queueName);
    const jobId = options.jobId;
    if (jobId) {
      const existing = await queue.getJob(jobId);
      if (existing) {
        const state = typeof existing.getState === 'function' ? await existing.getState() : 'unknown';
        if (state === 'active') {
          logger.debug({ queueName, jobId, state }, 'Job already active; skipping replacement');
          return existing;
        }
        await existing.remove();
      }
    }
    const job = await queue.add(jobName, data, options);
    return job;
  } catch (err) {
    logQueueWarning(queueName, 'Failed to enqueue BullMQ job', err);
    return null;
  }
}

export async function removeJobById(queueName, jobId) {
  if (!jobId) return false;
  if (!(await canUseQueue())) {
    logQueueWarning(queueName, 'Redis unavailable; skipping job removal');
    return false;
  }

  try {
    const queue = getQueue(queueName);
    const existing = await queue.getJob(jobId);
    if (!existing) return false;
    const state = typeof existing.getState === 'function' ? await existing.getState() : 'unknown';
    if (state === 'active') {
      logger.debug({ queueName, jobId }, 'Cannot remove active job');
      return false;
    }
    await existing.remove();
    return true;
  } catch (err) {
    logQueueWarning(queueName, 'Failed to remove BullMQ job', err);
    return false;
  }
}

export async function closeQueues() {
  const closing = [];
  for (const queue of queues.values()) {
    if (typeof queue.close === 'function') {
      closing.push(queue.close().catch(() => {}));
    }
  }
  queues.clear();
  await Promise.all(closing);
}

/**
 * Test helper to inject a mock queue factory or reset cached queues.
 */
export function __setQueueFactoryForTest(factory) {
  customQueueFactory = factory ?? null;
  queues.clear();
  lastQueueWarnAt.clear();
}
