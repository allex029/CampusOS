import { MemoryStore, ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getCacheRedis, isCacheRedisReady } from '../services/redis.service.js';

const WARN_THROTTLE_MS = 30000;

/**
 * Rate-limit store backed by rate-limit-redis v6 when Redis is ready,
 * transparently falling back to express-rate-limit's MemoryStore whenever
 * Redis is disconnected or errors so API traffic is never disrupted.
 */
export class ResilientRateLimitStore {
  constructor({ prefix = 'campusos:rl:', redisReady = isCacheRedisReady, getRedis = getCacheRedis } = {}) {
    this.prefix = prefix;
    this.redisReady = redisReady;
    this.getRedis = getRedis;
    this.memoryStore = new MemoryStore();
    this.redisStore = null;
    this.options = null;
    this.lastWarnAt = 0;
    this.initializing = null;
  }

  _warnOnce(message, err) {
    const now = Date.now();
    if (now - this.lastWarnAt < WARN_THROTTLE_MS) return;
    this.lastWarnAt = now;
    logger.warn({ prefix: this.prefix, errMessage: err?.message }, message);
  }

  async _ensureRedisStore() {
    if (!this.redisReady()) return null;
    if (this.redisStore) return this.redisStore;
    if (!this.options) return null;

    if (!this.initializing) {
      this.initializing = (async () => {
        try {
          const client = this.getRedis();
          const store = new RedisStore({
            prefix: this.prefix,
            sendCommand: (...args) => client.call(...args),
          });
          await store.init(this.options);
          this.redisStore = store;
          return store;
        } catch (err) {
          this.redisStore = null;
          this._warnOnce('Redis rate-limit store unavailable; using memory fallback', err);
          return null;
        } finally {
          this.initializing = null;
        }
      })();
    }

    return this.initializing;
  }

  async init(options) {
    this.options = options;
    this.memoryStore.init(options);
    if (this.redisReady()) {
      await this._ensureRedisStore();
    }
  }

  async get(key) {
    const store = await this._ensureRedisStore();
    if (store) {
      try {
        return await store.get(key);
      } catch (err) {
        this._warnOnce('Redis rate-limit get failed; falling back to memory', err);
      }
    }
    return this.memoryStore.get(key);
  }

  async increment(key) {
    const store = await this._ensureRedisStore();
    if (store) {
      try {
        return await store.increment(key);
      } catch (err) {
        this._warnOnce('Redis rate-limit increment failed; falling back to memory', err);
      }
    }
    return this.memoryStore.increment(key);
  }

  async decrement(key) {
    const store = await this._ensureRedisStore();
    if (store) {
      try {
        await store.decrement(key);
        return;
      } catch (err) {
        this._warnOnce('Redis rate-limit decrement failed; falling back to memory', err);
      }
    }
    await this.memoryStore.decrement(key);
  }

  async resetKey(key) {
    const store = await this._ensureRedisStore();
    if (store) {
      try {
        await store.resetKey(key);
      } catch (err) {
        this._warnOnce('Redis rate-limit resetKey failed; falling back to memory', err);
      }
    }
    await this.memoryStore.resetKey(key);
  }

  async resetAll() {
    this.memoryStore.resetAll();
  }
}

export function createRateLimiter({
  prefix,
  max,
  windowMs = env.RATE_LIMIT_WINDOW_MS,
  message = 'Too many requests, please try again later',
  storeOptions,
}) {
  const store = new ResilientRateLimitStore({ prefix, ...storeOptions });

  return rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    keyGenerator: (req) => {
      if (req.user?.id) return `user:${String(req.user.id)}`;
      return ipKeyGenerator(req.ip || '127.0.0.1');
    },
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
          requestId: req.id,
        },
      });
    },
  });
}

export const authRateLimiter = createRateLimiter({
  prefix: 'campusos:rl:auth:',
  max: env.RATE_LIMIT_AUTH_MAX,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
});

export const uploadRateLimiter = createRateLimiter({
  prefix: 'campusos:rl:upload:',
  max: env.RATE_LIMIT_UPLOAD_MAX,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  message: 'Too many file uploads, please try again later',
});

export const chatRateLimiter = createRateLimiter({
  prefix: 'campusos:rl:chat:',
  max: env.RATE_LIMIT_CHAT_MAX,
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  message: 'Too many chat requests, please try again later',
});
