import crypto from 'node:crypto';
import { logger } from '../config/logger.js';
import { getCacheRedis, isCacheRedisReady, pingRedis } from './redis.service.js';

export { pingRedis };

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export function normalizeQuestion(question = '') {
  return String(question)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[?.!,;:]+$/g, '')
    .trim();
}

export function hashQuestion(question = '') {
  const normalized = normalizeQuestion(question);
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

export function buildDashboardKey(userId) {
  return `campusos:dash:${String(userId)}`;
}

export function buildAttendanceKey(userId) {
  return `campusos:att:${String(userId)}`;
}

export function buildSummaryKey({
  userId,
  docVersion,
  startPage,
  endPage,
  provider = 'nvidia',
  model,
  promptVersion,
}) {
  return `campusos:sum:${String(userId)}:${String(docVersion || '1')}:${startPage}-${endPage}:${String(provider)}:${model}:${promptVersion}`;
}

export function buildAnswerKey({
  userId,
  scopeHash,
  docVersion,
  ragDocVersion,
  question,
  normalizedQuestion,
  questionHash,
  model,
  promptVersion,
  answerMode,
  useGeneralFallback,
}) {
  const version = docVersion ?? ragDocVersion ?? 1;
  let qHash;
  if (questionHash) {
    qHash = String(questionHash).toLowerCase();
  } else if (typeof normalizedQuestion === 'string' && SHA256_HEX_RE.test(normalizedQuestion)) {
    qHash = normalizedQuestion.toLowerCase();
  } else {
    qHash = hashQuestion(normalizedQuestion ?? question ?? '');
  }
  const mode =
    answerMode ??
    (typeof useGeneralFallback === 'boolean' ? (useGeneralFallback ? 'fb-on' : 'fb-off') : 'fb-on');
  return `campusos:ans:${String(userId)}:${scopeHash}:${version}:${qHash}:${model}:${promptVersion}:${mode}`;
}

function getReadyCacheClient() {
  if (!isCacheRedisReady()) {
    // Trigger lazy connect attempt without blocking caller
    getCacheRedis();
    if (!isCacheRedisReady()) return null;
  }
  return getCacheRedis();
}

export async function getCache(key) {
  const client = getReadyCacheClient();
  if (!client) return null;
  try {
    const raw = await client.get(key);
    if (raw === null || raw === undefined) return null;
    return JSON.parse(raw);
  } catch (err) {
    logger.warn({ key, errMessage: err?.message }, 'Cache read failed; falling back to DB');
    return null;
  }
}

export async function setCache(key, value, ttlSeconds) {
  const client = getReadyCacheClient();
  if (!client) return false;
  try {
    const serialized = JSON.stringify(value);
    const ttl = Number(ttlSeconds);
    if (Number.isFinite(ttl) && ttl > 0) {
      await client.set(key, serialized, 'EX', Math.floor(ttl));
    } else {
      await client.set(key, serialized);
    }
    return true;
  } catch (err) {
    logger.warn({ key, errMessage: err?.message }, 'Cache write failed; continuing without cache');
    return false;
  }
}

export async function deleteCache(key) {
  const client = getReadyCacheClient();
  if (!client) return false;
  try {
    await client.del(key);
    return true;
  } catch (err) {
    logger.warn({ key, errMessage: err?.message }, 'Cache delete failed');
    return false;
  }
}

export async function invalidateUserCaches(userId, scopes = ['dashboard', 'attendance']) {
  if (!userId) return false;
  const keys = [];
  for (const scope of scopes) {
    if (scope === 'dashboard') keys.push(buildDashboardKey(userId));
    if (scope === 'attendance') keys.push(buildAttendanceKey(userId));
  }
  if (keys.length === 0) return true;

  const client = getReadyCacheClient();
  if (!client) return false;
  try {
    await client.del(...keys);
    return true;
  } catch (err) {
    logger.warn({ userId: String(userId), scopes, errMessage: err?.message }, 'Cache invalidation failed');
    return false;
  }
}
