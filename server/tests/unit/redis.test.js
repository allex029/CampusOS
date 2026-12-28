import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  buildAnswerKey,
  buildAttendanceKey,
  buildDashboardKey,
  deleteCache,
  getCache,
  hashQuestion,
  invalidateUserCaches,
  normalizeQuestion,
  setCache,
} from '../../src/services/cache.service.js';
import { __setRedisClientsForTest, pingRedis } from '../../src/services/redis.service.js';
import { ResilientRateLimitStore, createRateLimiter } from '../../src/middleware/rateLimit.js';

function createMockRedisClient(overrides = {}) {
  const store = new Map();
  return {
    status: 'ready',
    store,
    connect: vi.fn(async () => {}),
    ping: vi.fn(async () => 'PONG'),
    get: vi.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    set: vi.fn(async (key, value, _mode, _ttl) => {
      store.set(key, value);
      return 'OK';
    }),
    del: vi.fn(async (...keys) => {
      let count = 0;
      for (const k of keys) {
        if (store.delete(k)) count += 1;
      }
      return count;
    }),
    call: vi.fn(async () => {
      throw new Error('Redis call failed');
    }),
    quit: vi.fn(async () => 'OK'),
    disconnect: vi.fn(() => {}),
    on: vi.fn(),
    off: vi.fn(),
    once: vi.fn(),
    ...overrides,
  };
}

describe('Cache keys & question normalization', () => {
  it('normalizes whitespace, casing, and trailing punctuation', () => {
    expect(normalizeQuestion('  What   is   NORMALIZATION?!  ')).toBe('what is normalization');
    expect(normalizeQuestion('Explain ACID properties...')).toBe('explain acid properties');
    expect(normalizeQuestion('Single line')).toBe('single line');
  });

  it('produces identical SHA-256 hashes for equivalent questions', () => {
    const h1 = hashQuestion('What is DBMS?');
    const h2 = hashQuestion('  what   is   dbms!! ');
    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
  });

  it('builds dashboard, attendance, and answer cache keys matching CONTRACTS.md', () => {
    expect(buildDashboardKey('u123')).toBe('campusos:dash:u123');
    expect(buildAttendanceKey('u123')).toBe('campusos:att:u123');

    const expectedHash = hashQuestion('What is a B+ Tree?');
    const keyFromText = buildAnswerKey({
      userId: 'u123',
      scopeHash: 'subject:s1',
      docVersion: 4,
      normalizedQuestion: 'What is a B+ Tree?',
      model: 'openai/gpt-oss-20b',
      promptVersion: 'v2',
      answerMode: 'fb-on',
    });
    const keyFromHash = buildAnswerKey({
      userId: 'u123',
      scopeHash: 'subject:s1',
      docVersion: 4,
      normalizedQuestion: expectedHash,
      model: 'openai/gpt-oss-20b',
      promptVersion: 'v2',
      useGeneralFallback: true,
    });
    const keyFallbackOff = buildAnswerKey({
      userId: 'u123',
      scopeHash: 'subject:s1',
      docVersion: 4,
      normalizedQuestion: expectedHash,
      model: 'openai/gpt-oss-20b',
      promptVersion: 'v2',
      useGeneralFallback: false,
    });

    expect(keyFromText).toBe(
      `campusos:ans:u123:subject:s1:4:${expectedHash}:openai/gpt-oss-20b:v2:fb-on`,
    );
    expect(keyFromHash).toBe(keyFromText);
    expect(keyFallbackOff).toBe(
      `campusos:ans:u123:subject:s1:4:${expectedHash}:openai/gpt-oss-20b:v2:fb-off`,
    );
    expect(keyFallbackOff).not.toBe(keyFromText);
  });
});

describe('Cache operations & Redis fallback', () => {
  afterEach(() => {
    __setRedisClientsForTest({});
  });

  it('reads, writes, deletes, and invalidates user caches when Redis is ready', async () => {
    const mock = createMockRedisClient();
    __setRedisClientsForTest({ cache: mock });

    const key = buildDashboardKey('user1');
    expect(await getCache(key)).toBeNull();

    const ok = await setCache(key, { pendingCount: 3 }, 120);
    expect(ok).toBe(true);
    expect(mock.set).toHaveBeenCalledWith(key, JSON.stringify({ pendingCount: 3 }), 'EX', 120);

    expect(await getCache(key)).toEqual({ pendingCount: 3 });

    await setCache(buildAttendanceKey('user1'), { overall: {} }, 300);
    const inv = await invalidateUserCaches('user1', ['dashboard', 'attendance']);
    expect(inv).toBe(true);
    expect(mock.del).toHaveBeenCalledWith(
      buildDashboardKey('user1'),
      buildAttendanceKey('user1'),
    );
    expect(await getCache(key)).toBeNull();

    expect(await deleteCache('some:key')).toBe(true);
    expect(await pingRedis()).toBe(true);
  });

  it('falls back cleanly when Redis is disconnected or throws errors', async () => {
    const disconnected = createMockRedisClient({
      status: 'close',
      connect: vi.fn(async () => {
        throw new Error('ECONNREFUSED');
      }),
    });
    __setRedisClientsForTest({ cache: disconnected });

    expect(await getCache('campusos:dash:u1')).toBeNull();
    expect(await setCache('campusos:dash:u1', { a: 1 }, 60)).toBe(false);
    expect(await deleteCache('campusos:dash:u1')).toBe(false);
    expect(await invalidateUserCaches('u1')).toBe(false);
    expect(await pingRedis(100)).toBe(false);

    const throwing = createMockRedisClient({
      get: vi.fn(async () => {
        throw new Error('READONLY');
      }),
      set: vi.fn(async () => {
        throw new Error('OOM');
      }),
      del: vi.fn(async () => {
        throw new Error('CLOSED');
      }),
      ping: vi.fn(async () => {
        throw new Error('ETIMEDOUT');
      }),
    });
    __setRedisClientsForTest({ cache: throwing });

    expect(await getCache('k')).toBeNull();
    expect(await setCache('k', { v: 1 }, 10)).toBe(false);
    expect(await deleteCache('k')).toBe(false);
    expect(await invalidateUserCaches('u1')).toBe(false);
    expect(await pingRedis(100)).toBe(false);
  });
});

describe('Rate limiting middleware & fallback store', () => {
  beforeEach(() => {
    __setRedisClientsForTest({});
  });

  afterEach(() => {
    __setRedisClientsForTest({});
  });

  it('enforces limits with memory fallback and returns standard 429 error envelope', async () => {
    const app = express();
    app.use((req, _res, next) => {
      req.id = 'req-test-123';
      if (req.headers['x-test-user']) {
        req.user = { id: String(req.headers['x-test-user']) };
      }
      next();
    });

    const limiter = createRateLimiter({
      prefix: 'campusos:rl:test:',
      max: 2,
      windowMs: 60000,
      storeOptions: {
        redisReady: () => false,
      },
    });
    app.get('/ping', limiter, (_req, res) => res.json({ ok: true }));

    // User A gets 2 requests allowed, 3rd returns 429
    expect((await request(app).get('/ping').set('x-test-user', 'user-a')).status).toBe(200);
    expect((await request(app).get('/ping').set('x-test-user', 'user-a')).status).toBe(200);
    const blocked = await request(app).get('/ping').set('x-test-user', 'user-a');
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests, please try again later',
        requestId: 'req-test-123',
      },
    });

    // User B has a separate bucket keyed by req.user.id
    expect((await request(app).get('/ping').set('x-test-user', 'user-b')).status).toBe(200);
  });

  it('falls back to MemoryStore when RedisStore init or increment fails', async () => {
    const brokenClient = createMockRedisClient({
      call: vi.fn(async () => {
        throw new Error('ECONNRESET');
      }),
    });
    const store = new ResilientRateLimitStore({
      prefix: 'campusos:rl:fallback:',
      redisReady: () => true,
      getRedis: () => brokenClient,
    });

    await store.init({ windowMs: 60000 });
    const first = await store.increment('client-1');
    const second = await store.increment('client-1');

    expect(first.totalHits).toBe(1);
    expect(second.totalHits).toBe(2);
  });
});
