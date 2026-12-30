import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getCacheRedis, isCacheRedisReady } from './redis.service.js';

const memoryBuckets = new Map();

export function estimateTokens(text = '') {
  const len = String(text ?? '').length;
  return Math.max(1, Math.ceil(len / 4));
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function minuteKey(model, date = new Date()) {
  const stamp = `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}`;
  return `campusos:groq:${model}:min:${stamp}`;
}

function dayKey(model, date = new Date()) {
  const stamp = `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}`;
  return `campusos:groq:${model}:day:${stamp}`;
}

function nextMinuteMs(now = Date.now()) {
  return (Math.floor(now / 60000) + 1) * 60000;
}

function nextUtcMidnightMs(now = Date.now()) {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 5, 0);
}

function getHeader(headers, name) {
  if (!headers) return null;
  if (typeof headers.get === 'function') {
    return headers.get(name) ?? headers.get(name.toLowerCase()) ?? null;
  }
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return v;
  }
  return null;
}

export function isDailyQuotaError(err) {
  const msg = String(err?.message || err?.error?.message || '');
  if (/per day|\bTPD\b|\bRPD\b|daily/i.test(msg)) return true;
  const retryAfter = parseRetryAfterMs(err);
  return retryAfter !== null && retryAfter > 30 * 60 * 1000;
}

export function parseRetryAfterMs(err) {
  const raw =
    getHeader(err?.headers, 'retry-after') ??
    getHeader(err?.response?.headers, 'retry-after') ??
    null;

  if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
    const asNumber = Number(String(raw).trim());
    if (Number.isFinite(asNumber) && asNumber >= 0) {
      return Math.ceil(asNumber * 1000);
    }
    const asDate = Date.parse(String(raw).trim());
    if (Number.isFinite(asDate)) {
      return Math.max(0, asDate - Date.now());
    }
  }

  // Also parse "Please try again in XmYs" / "X.Xs" from Groq error message
  const msg = String(err?.message || err?.error?.message || '');
  const minSec = msg.match(/try again in\s*(?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i);
  if (minSec && (minSec[1] || minSec[2] || minSec[3])) {
    const hours = Number(minSec[1] || 0);
    const mins = Number(minSec[2] || 0);
    const secs = Number(minSec[3] || 0);
    const totalMs = Math.ceil((hours * 3600 + mins * 60 + secs) * 1000);
    if (totalMs > 0) return totalMs;
  }

  return null;
}

function getReadyRedis() {
  if (!isCacheRedisReady()) {
    getCacheRedis();
    if (!isCacheRedisReady()) return null;
  }
  return getCacheRedis();
}

function memGet(key) {
  const entry = memoryBuckets.get(key);
  if (!entry) return 0;
  if (entry.expiresAt <= Date.now()) {
    memoryBuckets.delete(key);
    return 0;
  }
  return entry.value;
}

function memIncr(key, amount, ttlSeconds) {
  const current = memGet(key);
  const next = current + amount;
  memoryBuckets.set(key, { value: next, expiresAt: Date.now() + ttlSeconds * 1000 });
  return next;
}

async function readCounter(redis, key) {
  if (!redis) return memGet(key);
  try {
    const raw = await redis.get(key);
    return raw ? Number.parseInt(raw, 10) || 0 : 0;
  } catch {
    return memGet(key);
  }
}

async function incrCounter(redis, key, amount, ttlSeconds) {
  if (!redis) return memIncr(key, amount, ttlSeconds);
  try {
    const val = await redis.incrby(key, amount);
    if (val === amount) {
      await redis.expire(key, ttlSeconds);
    }
    return val;
  } catch (err) {
    logger.warn({ errMessage: err?.message }, 'Groq limiter Redis incr failed; using memory');
    return memIncr(key, amount, ttlSeconds);
  }
}

/**
 * Shared Redis-backed Groq RPM/TPM/RPD/TPD limiter.
 * Background jobs (summaries) leave reserved capacity for interactive chat/MCQ/flashcards.
 */
export async function reserveGroqBudget({
  model = env.GROQ_MODEL,
  estimatedTokens = 1000,
  priority = 'interactive',
  now = Date.now(),
} = {}) {
  const redis = getReadyRedis();
  const date = new Date(now);
  const reqMinKey = `${minuteKey(model, date)}:req`;
  const tokMinKey = `${minuteKey(model, date)}:tok`;
  const reqDayKey = `${dayKey(model, date)}:req`;
  const tokDayKey = `${dayKey(model, date)}:tok`;

  const isBg = priority === 'background';
  const maxRpm = Math.max(1, env.GROQ_RPM_LIMIT - (isBg ? env.SUMMARY_RESERVED_RPM : 0));
  const maxTpm = Math.max(500, env.GROQ_TPM_LIMIT - (isBg ? env.SUMMARY_RESERVED_TPM : 0));
  const maxRpd = Math.max(1, env.GROQ_RPD_LIMIT - (isBg ? env.SUMMARY_RESERVED_RPD : 0));
  const maxTpd = Math.max(1000, env.GROQ_TPD_LIMIT);

  const [curRpm, curTpm, curRpd, curTpd] = await Promise.all([
    readCounter(redis, reqMinKey),
    readCounter(redis, tokMinKey),
    readCounter(redis, reqDayKey),
    readCounter(redis, tokDayKey),
  ]);

  if (curRpd + 1 > maxRpd || curTpd + estimatedTokens > maxTpd) {
    const resumeAt = nextUtcMidnightMs(now);
    return {
      allowed: false,
      reason: 'daily',
      retryAfterMs: Math.max(1000, resumeAt - now),
      resumeAt: new Date(resumeAt),
    };
  }

  if (curRpm + 1 > maxRpm || curTpm + estimatedTokens > maxTpm) {
    const resumeAt = nextMinuteMs(now) + 1500;
    return {
      allowed: false,
      reason: 'minute',
      retryAfterMs: Math.max(1000, resumeAt - now),
      resumeAt: new Date(resumeAt),
    };
  }

  await Promise.all([
    incrCounter(redis, reqMinKey, 1, 120),
    incrCounter(redis, tokMinKey, estimatedTokens, 120),
    incrCounter(redis, reqDayKey, 1, 90000),
    incrCounter(redis, tokDayKey, estimatedTokens, 90000),
  ]);

  return {
    allowed: true,
    reason: null,
    retryAfterMs: 0,
    resumeAt: null,
    reservedTokens: estimatedTokens,
  };
}

export async function reconcileGroqTokens({
  model = env.GROQ_MODEL,
  reservedTokens = 0,
  actualTokens = 0,
  now = Date.now(),
} = {}) {
  const diff = Math.round(actualTokens - reservedTokens);
  if (!Number.isFinite(diff) || diff <= 0) return;
  const redis = getReadyRedis();
  const date = new Date(now);
  await Promise.all([
    incrCounter(redis, `${minuteKey(model, date)}:tok`, diff, 120),
    incrCounter(redis, `${dayKey(model, date)}:tok`, diff, 90000),
  ]);
}

function nvidiaMinuteKey(model, date = new Date()) {
  const stamp = `${date.getUTCFullYear()}${pad2(date.getUTCMonth() + 1)}${pad2(date.getUTCDate())}${pad2(date.getUTCHours())}${pad2(date.getUTCMinutes())}`;
  return `campusos:nvidia:${model}:min:${stamp}:req`;
}

/**
 * Separate Redis-backed RPM limiter for NVIDIA NIM API (completely isolated from Groq quotas).
 */
export async function reserveNvidiaBudget({
  model = env.NVIDIA_MODEL,
  rpmLimit = env.NVIDIA_RPM_LIMIT,
  now = Date.now(),
} = {}) {
  const redis = getReadyRedis();
  const key = nvidiaMinuteKey(model, new Date(now));
  const maxRpm = Math.max(1, Number(rpmLimit) || env.NVIDIA_RPM_LIMIT || 30);
  const next = await incrCounter(redis, key, 1, 120);

  if (next > maxRpm) {
    await incrCounter(redis, key, -1, 120).catch(() => {});
    const resumeAt = nextMinuteMs(now) + 1500;
    return {
      allowed: false,
      reason: 'minute',
      retryAfterMs: Math.max(1000, resumeAt - now),
      resumeAt: new Date(resumeAt),
    };
  }

  return {
    allowed: true,
    reason: null,
    retryAfterMs: 0,
    resumeAt: null,
  };
}

export function __resetGroqLimiterForTest() {
  memoryBuckets.clear();
}

export function __resetNvidiaLimiterForTest() {
  memoryBuckets.clear();
}
