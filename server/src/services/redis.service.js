import Redis from 'ioredis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

const ERROR_LOG_THROTTLE_MS = 30000;
const PING_TIMEOUT_MS = 1500;

let cacheClient = null;
let queueClient = null;
const lastErrorLogAt = {
  cache: 0,
  queue: 0,
};

function logRedisWarning(role, err, message) {
  const now = Date.now();
  if (now - lastErrorLogAt[role] < ERROR_LOG_THROTTLE_MS) return;
  lastErrorLogAt[role] = now;
  logger.warn(
    { role, code: err?.code, errMessage: err?.message },
    message || `Redis ${role} connection issue; operating in degraded mode`,
  );
}

function defaultRetryStrategy(times) {
  // Exponential-ish backoff capped at 15s so disconnected Redis doesn't hammer CPU/logs
  return Math.min(times * 500, 15000);
}

function attachListeners(client, role) {
  client.on('ready', () => {
    lastErrorLogAt[role] = 0;
    logger.info({ role }, 'Redis client ready');
  });
  client.on('error', (err) => {
    logRedisWarning(role, err);
  });
  client.on('reconnecting', () => {
    logger.debug({ role }, 'Redis client reconnecting');
  });
}

export function createRedisClient(url = env.REDIS_URL, options = {}) {
  const role = options.role === 'queue' ? 'queue' : 'cache';
  const clientOptions = {
    lazyConnect: true,
    retryStrategy: defaultRetryStrategy,
    ...options,
  };
  delete clientOptions.role;
  const client = new Redis(url, clientOptions);
  attachListeners(client, role);
  return client;
}

export function getCacheRedis() {
  if (!cacheClient) {
    cacheClient = createRedisClient(env.REDIS_URL, {
      role: 'cache',
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      connectTimeout: 3000,
    });
  }
  if (cacheClient.status === 'wait') {
    cacheClient.connect().catch((err) => {
      logRedisWarning('cache', err, 'Redis cache initial connect failed');
    });
  }
  return cacheClient;
}

export function getQueueRedis() {
  if (!queueClient) {
    queueClient = createRedisClient(env.REDIS_URL, {
      role: 'queue',
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      connectTimeout: 5000,
    });
  }
  if (queueClient.status === 'wait') {
    queueClient.connect().catch((err) => {
      logRedisWarning('queue', err, 'Redis queue initial connect failed');
    });
  }
  return queueClient;
}

export function isCacheRedisReady() {
  return cacheClient?.status === 'ready';
}

export function isQueueRedisReady() {
  return queueClient?.status === 'ready';
}

async function withTimeout(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis operation timed out')), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function pingRedis(timeoutMs = PING_TIMEOUT_MS) {
  try {
    const client = getCacheRedis();
    if (client.status !== 'ready') {
      if (client.status === 'wait' || client.status === 'connecting') {
        await withTimeout(
          client.status === 'wait'
            ? client.connect()
            : new Promise((resolve, reject) => {
                const onReady = () => {
                  cleanup();
                  resolve();
                };
                const onError = (err) => {
                  cleanup();
                  reject(err);
                };
                const cleanup = () => {
                  client.off('ready', onReady);
                  client.off('error', onError);
                };
                client.once('ready', onReady);
                client.once('error', onError);
              }),
          timeoutMs,
        );
      } else {
        return false;
      }
    }
    const res = await withTimeout(client.ping(), timeoutMs);
    return res === 'PONG';
  } catch {
    return false;
  }
}

async function safeCloseClient(client) {
  if (!client) return;
  try {
    if (client.status === 'ready') {
      await client.quit();
    } else {
      client.disconnect();
    }
  } catch {
    try {
      client.disconnect();
    } catch {
      // Ignore disconnect errors during shutdown
    }
  }
}

export async function closeRedis() {
  const c = cacheClient;
  const q = queueClient;
  cacheClient = null;
  queueClient = null;
  await Promise.all([safeCloseClient(c), safeCloseClient(q)]);
}

/**
 * Test helper to inject mock Redis clients or reset module state.
 */
export function __setRedisClientsForTest({ cache, queue } = {}) {
  cacheClient = cache ?? null;
  queueClient = queue ?? null;
  lastErrorLogAt.cache = 0;
  lastErrorLogAt.queue = 0;
}
