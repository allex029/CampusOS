import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';
import { getCacheRedis, isCacheRedisReady } from '../services/redis.service.js';

const memCounters = new Map();
const memProviderMeta = new Map();

function dayStamp(date = new Date()) {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function getReadyRedis() {
  if (!isCacheRedisReady()) {
    getCacheRedis();
    if (!isCacheRedisReady()) return null;
  }
  return getCacheRedis();
}

function memIncr(key, delta = 1) {
  const cur = memCounters.get(key) || 0;
  const next = cur + delta;
  memCounters.set(key, next);
  return next;
}

async function incrKey(key, delta = 1, ttlSeconds = 172800) {
  const redis = getReadyRedis();
  if (!redis) return memIncr(key, delta);
  try {
    const val = await redis.incrby(key, delta);
    if (val === delta) await redis.expire(key, ttlSeconds);
    return val;
  } catch (err) {
    logger.warn({ errMessage: err?.message }, 'AI quota Redis incr failed; using memory');
    return memIncr(key, delta);
  }
}

async function readKey(key) {
  const redis = getReadyRedis();
  if (!redis) return memCounters.get(key) || 0;
  try {
    const raw = await redis.get(key);
    return raw ? Number.parseInt(raw, 10) || 0 : 0;
  } catch {
    return memCounters.get(key) || 0;
  }
}

export function getUserDailyAiLimit(user) {
  if (typeof user?.dailyAiLimit === 'number' && Number.isFinite(user.dailyAiLimit) && user.dailyAiLimit >= 0) {
    return user.dailyAiLimit;
  }
  if (user?.role === 'admin' && user?.dailyAiLimit == null) {
    return null;
  }
  return env.DEFAULT_DAILY_AI_LIMIT ?? 100;
}

export async function getUserAiUsageToday(userId) {
  const key = `campusos:userai:${String(userId)}:${dayStamp()}`;
  return readKey(key);
}

/**
 * Checks and increments a user's daily AI request quota.
 * Admins bypass quota blocks only if dailyAiLimit is null; explicit limits always apply.
 */
export async function checkAndConsumeUserAiQuota(user, count = 1) {
  const userId = String(user?.id ?? user?._id ?? '');
  if (!userId) return { allowed: true, used: 0, limit: env.DEFAULT_DAILY_AI_LIMIT };

  const limit = getUserDailyAiLimit(user);
  if (limit === null) {
    return { allowed: true, used: 0, limit: null };
  }

  const key = `campusos:userai:${userId}:${dayStamp()}`;
  const nextUsed = await incrKey(key, count, 90000);

  if (nextUsed > limit) {
    await incrKey(key, -count, 90000).catch(() => {});
    return { allowed: false, used: Math.max(0, nextUsed - count), limit };
  }

  return { allowed: true, used: nextUsed, limit };
}

/**
 * Express middleware enforcing per-user daily AI limit on LLM-calling routes.
 */
export async function enforceDailyAiQuota(req, _res, next) {
  try {
    if (!req.user) return next();
    const check = await checkAndConsumeUserAiQuota(req.user, 1);
    if (!check.allowed) {
      return next(
        Errors.rateLimited(
          `Daily AI limit reached (${check.used}/${check.limit} requests today). Try again tomorrow or contact an admin.`,
        ),
      );
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Records provider-level AI usage telemetry (calls, tokens, errors, 429s, remaining headers)
 * for the Admin Panel AI Usage dashboard. Never stores prompts, content, or API keys.
 */
export async function recordAiUsage({
  provider = 'groq',
  model = '',
  tokens = 0,
  isError = false,
  is429 = false,
  remainingRequests = null,
  remainingTokens = null,
} = {}) {
  const stamp = dayStamp();
  const base = `campusos:aiusage:${provider}:${stamp}`;
  const ops = [incrKey(`${base}:calls`, 1, 7 * 86400)];
  if (tokens > 0) ops.push(incrKey(`${base}:tokens`, Math.round(tokens), 7 * 86400));
  if (isError) ops.push(incrKey(`${base}:errors`, 1, 7 * 86400));
  if (is429) ops.push(incrKey(`${base}:r429`, 1, 7 * 86400));
  await Promise.all(ops);

  const meta = {
    model: model || memProviderMeta.get(provider)?.model || '',
    remainingRequests:
      remainingRequests !== null ? remainingRequests : (memProviderMeta.get(provider)?.remainingRequests ?? null),
    remainingTokens:
      remainingTokens !== null ? remainingTokens : (memProviderMeta.get(provider)?.remainingTokens ?? null),
    updatedAt: new Date().toISOString(),
  };
  memProviderMeta.set(provider, meta);

  const redis = getReadyRedis();
  if (redis) {
    redis.set(`campusos:aiusage:${provider}:meta`, JSON.stringify(meta), 'EX', 86400).catch(() => {});
  }
}

export async function getAiUsageStats(date = new Date()) {
  const stamp = dayStamp(date);
  const providers = ['groq', 'nvidia'];
  const result = {};

  for (const provider of providers) {
    const base = `campusos:aiusage:${provider}:${stamp}`;
    const [calls, tokens, errors, rateLimits429] = await Promise.all([
      readKey(`${base}:calls`),
      readKey(`${base}:tokens`),
      readKey(`${base}:errors`),
      readKey(`${base}:r429`),
    ]);

    let meta = memProviderMeta.get(provider) || {};
    const redis = getReadyRedis();
    if (redis) {
      try {
        const raw = await redis.get(`campusos:aiusage:${provider}:meta`);
        if (raw) meta = JSON.parse(raw);
      } catch {
        // Fallback to in-memory meta
      }
    }

    result[provider] = {
      calls,
      tokens,
      errors,
      rateLimits429,
      model: meta.model || (provider === 'nvidia' ? env.NVIDIA_MODEL : env.GROQ_MODEL),
      remainingRequests: meta.remainingRequests ?? null,
      remainingTokens: meta.remainingTokens ?? null,
      updatedAt: meta.updatedAt ?? null,
    };
  }

  return {
    date: stamp,
    providers: result,
  };
}

export function __resetAiQuotaForTest() {
  memCounters.clear();
  memProviderMeta.clear();
}
