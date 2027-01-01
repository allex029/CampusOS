import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { getAiUsageStats, getUserAiUsageToday } from '../middleware/aiQuota.js';
import { Announcement } from '../models/Announcement.js';
import { AuditLog, recordAuditLog } from '../models/AuditLog.js';
import { Document } from '../models/Document.js';
import { Notification } from '../models/Notification.js';
import { SummaryJob } from '../models/SummaryJob.js';
import { User } from '../models/User.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import { buildChromaAuthHeaders, getChromaBaseUrl } from '../services/chroma.service.js';
import { isWeaviateActive } from '../services/vector.service.js';
import { pingWeaviate } from '../services/weaviate.service.js';
import { getGridFsStorageStats } from '../services/gridfs.service.js';
import { getCacheRedis, isCacheRedisReady, pingRedis } from '../services/redis.service.js';
import { cancelSummaryJob, enqueueSummaryJob } from '../services/reminder.service.js';
import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';

const ALL_JOB_STATUSES = [
  'queued',
  'processing',
  'paused',
  'completed',
  'failed',
  'cancelled',
];

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const CHROMA_TIMEOUT_MS = 2000;
const WORKER_HEARTBEAT_KEY = 'campusos:worker:heartbeat';
const WORKER_STALE_SECONDS = 60;

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toSafeJobMetadata(doc) {
  const raw = typeof doc?.toJSON === 'function' ? doc.toJSON() : { ...doc };
  const id = String(raw.id ?? raw._id ?? '');
  return {
    id,
    jobId: id,
    userId: raw.userId ? String(raw.userId) : null,
    documentId: raw.documentId ? String(raw.documentId) : null,
    documentName: raw.documentName ?? '',
    scope: raw.scope ?? 'whole',
    startPage: raw.startPage ?? 1,
    endPage: raw.endPage ?? 1,
    totalDocPages: raw.totalDocPages ?? 0,
    pagesCovered: raw.pagesCovered ?? '',
    provider: raw.provider ?? 'nvidia',
    model: raw.model ?? '',
    resumeAttempt: raw.resumeAttempt ?? 0,
    promptVersion: raw.promptVersion ?? 'v2',
    status: raw.status ?? 'queued',
    phase: raw.phase ?? 'batching',
    totalBatches: raw.totalBatches ?? 0,
    completedBatches: raw.completedBatches ?? 0,
    reduceLevel: raw.reduceLevel ?? 0,
    callCount: raw.callCount ?? 0,
    tokensUsed: raw.tokensUsed ?? 0,
    estimatedRemainingSeconds: raw.estimatedRemainingSeconds ?? 0,
    resumeAt: raw.resumeAt ?? null,
    error: raw.error ?? null,
    summaryId: raw.summaryId ? String(raw.summaryId) : null,
    cacheHit: Boolean(raw.cacheHit),
    cancelledAt: raw.cancelledAt ?? null,
    createdAt: raw.createdAt ?? null,
    updatedAt: raw.updatedAt ?? null,
  };
}

function toAdminUserMetadata(doc, aiUsedToday = 0) {
  const raw = typeof doc?.toJSON === 'function' ? doc.toJSON() : doc;
  return {
    id: String(raw.id ?? raw._id),
    name: raw.name ?? '',
    email: raw.email ?? '',
    role: raw.role === 'admin' ? 'admin' : 'student',
    isBlocked: Boolean(raw.isBlocked),
    blockedReason: raw.blockedReason ?? '',
    blockedAt: raw.blockedAt ?? null,
    dailyAiLimit: raw.dailyAiLimit ?? null,
    lastActiveAt: raw.lastActiveAt ?? null,
    createdAt: raw.createdAt ?? null,
    aiUsedToday: Number.isFinite(aiUsedToday) ? aiUsedToday : 0,
  };
}

async function getGridFsStorageBytes() {
  try {
    const { storageBytes, fileCount } = await getGridFsStorageStats();
    return { storageBytes, fileCount };
  } catch (err) {
    logger.warn({ errMessage: err?.message }, 'GridFS storage aggregation failed; defaulting to 0');
    return { storageBytes: 0, fileCount: 0 };
  }
}

export async function getOverview(_req, res, next) {
  try {
    const sevenDaysAgo = new Date(Date.now() - SEVEN_DAYS_MS);

    const [
      totalUsers,
      activeUsers7d,
      blockedUsers,
      documentsCount,
      jobStatusRows,
      gridfsStats,
    ] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ lastActiveAt: { $gte: sevenDaysAgo } }),
      User.countDocuments({ isBlocked: true }),
      Document.countDocuments({}),
      SummaryJob.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
      getGridFsStorageBytes(),
    ]);

    const summaryJobsByStatus = {};
    for (const status of ALL_JOB_STATUSES) {
      summaryJobsByStatus[status] = 0;
    }
    let summaryJobsTotal = 0;
    for (const row of jobStatusRows || []) {
      const key = row?._id;
      const count = Number(row?.count) || 0;
      if (key && key in summaryJobsByStatus) {
        summaryJobsByStatus[key] = count;
      }
      summaryJobsTotal += count;
    }

    return res.status(200).json({
      data: {
        users: {
          total: totalUsers,
          activeLast7d: activeUsers7d,
          blocked: blockedUsers,
        },
        documents: {
          total: documentsCount,
          storageBytes: gridfsStats.storageBytes,
          gridfsFiles: gridfsStats.fileCount,
        },
        summaryJobs: {
          total: summaryJobsTotal,
          byStatus: summaryJobsByStatus,
        },
        generatedAt: new Date().toISOString(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getAiUsage(_req, res, next) {
  try {
    const stats = await getAiUsageStats();
    return res.status(200).json({ data: stats });
  } catch (err) {
    return next(err);
  }
}

export async function listJobs(req, res, next) {
  try {
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt', 'updatedAt'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const filter = {};
    if (queryParams.status) {
      filter.status = queryParams.status;
    }

    const [items, total] = await Promise.all([
      SummaryJob.find(filter)
        .select('-batches -reduceNodes')
        .sort(sort)
        .skip(skip)
        .limit(limit),
      SummaryJob.countDocuments(filter),
    ]);

    return sendPaginated(
      res,
      items.map((item) => toSafeJobMetadata(item)),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}

export async function retryJob(req, res, next) {
  try {
    const job = await SummaryJob.findById(req.params.id).select('-batches -reduceNodes');
    if (!job) {
      throw Errors.notFound('Summary job not found.');
    }

    if (!['paused', 'failed', 'cancelled'].includes(job.status)) {
      throw Errors.conflict(`Cannot retry a job in "${job.status}" state.`);
    }

    const previousStatus = job.status;
    job.status = 'queued';
    job.error = null;
    job.resumeAt = null;
    job.resumeAttempt = (job.resumeAttempt || 0) + 1;
    await job.save();

    const enqueued = await enqueueSummaryJob({
      summaryJobId: String(job._id),
      userId: String(job.userId),
      documentId: String(job.documentId),
      resumeAttempt: job.resumeAttempt,
    });

    if (!enqueued) {
      job.status = 'failed';
      job.error = 'Summary queue is temporarily unavailable. Please try again.';
      await job.save();
      throw Errors.serviceUnavailable('Summary queue is temporarily unavailable.');
    }

    await recordAuditLog({
      actor: req.user,
      action: 'job.retry',
      targetType: 'summary_job',
      targetId: String(job._id),
      metadata: {
        documentId: String(job.documentId),
        documentName: job.documentName ?? '',
        previousStatus,
        resumeAttempt: job.resumeAttempt,
      },
    });

    return res.status(202).json({ data: toSafeJobMetadata(job) });
  } catch (err) {
    return next(err);
  }
}

export async function cancelJob(req, res, next) {
  try {
    const job = await SummaryJob.findById(req.params.id).select('-batches -reduceNodes');
    if (!job) {
      throw Errors.notFound('Summary job not found.');
    }

    if (job.status === 'completed') {
      throw Errors.conflict('Completed summary jobs cannot be cancelled.');
    }

    const previousStatus = job.status;
    if (job.status !== 'cancelled') {
      job.status = 'cancelled';
      job.cancelledAt = new Date();
      job.estimatedRemainingSeconds = 0;
      await job.save();
    }

    await cancelSummaryJob(String(job._id), job.resumeAttempt || 0);

    await recordAuditLog({
      actor: req.user,
      action: 'job.cancel',
      targetType: 'summary_job',
      targetId: String(job._id),
      metadata: {
        documentId: String(job.documentId),
        documentName: job.documentName ?? '',
        previousStatus,
      },
    });

    return res.status(200).json({ data: toSafeJobMetadata(job) });
  } catch (err) {
    return next(err);
  }
}

export async function listUsers(req, res, next) {
  try {
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt', 'lastActiveAt', 'email'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const filter = {};
    if (queryParams.q) {
      const escaped = escapeRegex(queryParams.q);
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ email: regex }, { name: regex }];
    }
    if (queryParams.role) {
      filter.role = queryParams.role;
    }
    if (queryParams.blocked === 'true') {
      filter.isBlocked = true;
    } else if (queryParams.blocked === 'false') {
      filter.isBlocked = false;
    }

    const [users, total] = await Promise.all([
      User.find(filter)
        .select('name email role isBlocked blockedReason blockedAt dailyAiLimit lastActiveAt createdAt')
        .sort(sort)
        .skip(skip)
        .limit(limit),
      User.countDocuments(filter),
    ]);

    const data = await Promise.all(
      users.map(async (user) => {
        const uid = String(user._id ?? user.id);
        const aiUsedToday = await getUserAiUsageToday(uid).catch(() => 0);
        return toAdminUserMetadata(user, aiUsedToday);
      }),
    );

    return sendPaginated(res, data, page, limit, total);
  } catch (err) {
    return next(err);
  }
}

export async function blockUser(req, res, next) {
  try {
    const targetId = String(req.params.id);
    if (targetId === String(req.user.id)) {
      throw Errors.badRequest('Administrators cannot block their own account.');
    }

    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    const updated = await User.findByIdAndUpdate(
      targetId,
      {
        $set: {
          isBlocked: true,
          blockedReason: reason,
          blockedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      throw Errors.notFound('User not found.');
    }

    await recordAuditLog({
      actor: req.user,
      action: 'user.block',
      targetType: 'user',
      targetId: String(updated._id),
      metadata: {
        email: updated.email,
        reason,
      },
    });

    const aiUsedToday = await getUserAiUsageToday(String(updated._id)).catch(() => 0);
    return res.status(200).json({ data: toAdminUserMetadata(updated, aiUsedToday) });
  } catch (err) {
    return next(err);
  }
}

export async function unblockUser(req, res, next) {
  try {
    const targetId = String(req.params.id);
    const updated = await User.findByIdAndUpdate(
      targetId,
      {
        $set: {
          isBlocked: false,
          blockedReason: '',
          blockedAt: null,
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      throw Errors.notFound('User not found.');
    }

    await recordAuditLog({
      actor: req.user,
      action: 'user.unblock',
      targetType: 'user',
      targetId: String(updated._id),
      metadata: {
        email: updated.email,
      },
    });

    const aiUsedToday = await getUserAiUsageToday(String(updated._id)).catch(() => 0);
    return res.status(200).json({ data: toAdminUserMetadata(updated, aiUsedToday) });
  } catch (err) {
    return next(err);
  }
}

export async function updateUserQuota(req, res, next) {
  try {
    const targetId = String(req.params.id);
    const existing = await User.findById(targetId);
    if (!existing) {
      throw Errors.notFound('User not found.');
    }

    const previousLimit = existing.dailyAiLimit ?? null;
    const dailyAiLimit = req.body.dailyAiLimit;

    const updated = await User.findByIdAndUpdate(
      targetId,
      { $set: { dailyAiLimit } },
      { returnDocument: 'after', runValidators: true },
    );

    await recordAuditLog({
      actor: req.user,
      action: 'user.quota',
      targetType: 'user',
      targetId: String(updated._id),
      metadata: {
        email: updated.email,
        previousLimit,
        dailyAiLimit,
      },
    });

    const aiUsedToday = await getUserAiUsageToday(String(updated._id)).catch(() => 0);
    return res.status(200).json({ data: toAdminUserMetadata(updated, aiUsedToday) });
  } catch (err) {
    return next(err);
  }
}

async function checkVectorDbHeartbeat() {
  if (isWeaviateActive()) {
    const up = await pingWeaviate({ timeoutMs: CHROMA_TIMEOUT_MS });
    return { status: up ? 'up' : 'down', endpoint: up ? 'weaviate' : null };
  }
  const baseUrl = getChromaBaseUrl();
  const headers = buildChromaAuthHeaders();
  const endpoints = [`${baseUrl}/api/v2/heartbeat`, `${baseUrl}/api/v1/heartbeat`];

  for (const url of endpoints) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), CHROMA_TIMEOUT_MS);
    try {
      const resp = await fetch(url, {
        signal: ctrl.signal,
        ...(Object.keys(headers).length > 0 ? { headers } : {}),
      });
      if (resp.ok) {
        return { status: 'up', endpoint: url.endsWith('/v2/heartbeat') ? 'v2' : 'v1' };
      }
    } catch {
      // Try fallback endpoint
    } finally {
      clearTimeout(timer);
    }
  }
  return { status: 'down', endpoint: null };
}

async function checkWorkerHeartbeat() {
  try {
    if (!isCacheRedisReady()) {
      return { status: 'unknown', lastHeartbeatAt: null, ageSeconds: null, stale: true, pid: null };
    }
    const client = getCacheRedis();
    const raw = await client.get(WORKER_HEARTBEAT_KEY);
    if (!raw) {
      return { status: 'down', lastHeartbeatAt: null, ageSeconds: null, stale: true, pid: null };
    }
    const parsed = JSON.parse(raw);
    const ts = parsed?.timestamp ? new Date(parsed.timestamp).getTime() : Number.NaN;
    const ageSeconds = Number.isFinite(ts)
      ? Math.max(0, Math.round((Date.now() - ts) / 1000))
      : null;
    const stale = ageSeconds === null || ageSeconds > WORKER_STALE_SECONDS;
    return {
      status: stale ? 'stale' : 'up',
      lastHeartbeatAt: parsed?.timestamp ?? null,
      ageSeconds,
      stale,
      pid: parsed?.pid ?? null,
    };
  } catch {
    return { status: 'unknown', lastHeartbeatAt: null, ageSeconds: null, stale: true, pid: null };
  }
}

export async function getSystemHealth(_req, res, next) {
  try {
    const mongoUp = mongoose.connection?.readyState === 1;
    const [redisUp, chroma, worker] = await Promise.all([
      pingRedis().catch(() => false),
      checkVectorDbHeartbeat(),
      checkWorkerHeartbeat(),
    ]);

    const checks = {
      mongo: { status: mongoUp ? 'up' : 'down' },
      redis: { status: redisUp ? 'up' : 'down' },
      chroma,
      worker,
    };

    const allHealthy = mongoUp && redisUp && chroma.status === 'up' && worker.status === 'up';
    return res.status(200).json({
      data: {
        status: allHealthy ? 'healthy' : 'degraded',
        checks,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listAnnouncements(req, res, next) {
  try {
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const [items, total] = await Promise.all([
      Announcement.find({}).sort(sort).skip(skip).limit(limit),
      Announcement.countDocuments({}),
    ]);

    return sendPaginated(
      res,
      items.map((item) => item.toJSON()),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}

export async function createAnnouncement(req, res, next) {
  try {
    const { title, body } = req.body;
    const now = new Date();

    const announcement = await Announcement.create({
      authorId: req.user.id,
      authorEmail: req.user.email,
      title,
      body,
      sentCount: 0,
    });

    const recipients = await User.find({ isBlocked: { $ne: true } }).select('_id');
    let sentCount = 0;

    if (recipients.length > 0) {
      const notifications = recipients.map((user) => ({
        userId: user._id,
        type: 'announcement',
        sourceType: 'announcement',
        sourceId: announcement._id,
        title,
        body,
        scheduledFor: now,
        sentAt: now,
        readAt: null,
      }));
      const inserted = await Notification.insertMany(notifications, { ordered: false });
      sentCount = Array.isArray(inserted) ? inserted.length : recipients.length;
      await Promise.allSettled(
        recipients.map((user) => invalidateUserCaches(String(user._id), ['dashboard'])),
      );
    }

    announcement.sentCount = sentCount;
    await announcement.save();

    await recordAuditLog({
      actor: req.user,
      action: 'announcement.create',
      targetType: 'announcement',
      targetId: String(announcement._id),
      metadata: {
        title,
        sentCount,
      },
    });

    return res.status(201).json({ data: announcement.toJSON() });
  } catch (err) {
    return next(err);
  }
}

export async function deleteAnnouncement(req, res, next) {
  try {
    const deleted = await Announcement.findByIdAndDelete(req.params.id);
    if (!deleted) {
      throw Errors.notFound('Announcement not found.');
    }

    const notifResult = await Notification.deleteMany({
      sourceType: 'announcement',
      sourceId: deleted._id,
    });

    await recordAuditLog({
      actor: req.user,
      action: 'announcement.delete',
      targetType: 'announcement',
      targetId: String(deleted._id),
      metadata: {
        title: deleted.title,
        deletedNotifications: Number(notifResult?.deletedCount) || 0,
      },
    });

    return res.status(200).json({
      data: {
        id: String(deleted._id),
        deleted: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listAuditLogs(req, res, next) {
  try {
    const queryParams = req.validatedQuery ?? req.query;
    const { page, limit, skip, sort } = parsePagination(queryParams, {
      allowedSortBy: ['createdAt'],
      defaultSortBy: 'createdAt',
      defaultSortOrder: -1,
    });

    const filter = {};
    if (queryParams.action) {
      filter.action = queryParams.action;
    }
    if (queryParams.targetType) {
      filter.targetType = queryParams.targetType;
    }

    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort(sort).skip(skip).limit(limit),
      AuditLog.countDocuments(filter),
    ]);

    return sendPaginated(
      res,
      items.map((item) => item.toJSON()),
      page,
      limit,
      total,
    );
  } catch (err) {
    return next(err);
  }
}
