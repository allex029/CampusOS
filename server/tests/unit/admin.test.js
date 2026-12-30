import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import express from 'express';

const reminderMocks = vi.hoisted(() => ({
  enqueueSummaryJob: vi.fn(),
  cancelSummaryJob: vi.fn(),
}));

const redisMocks = vi.hoisted(() => ({
  pingRedis: vi.fn(),
  isCacheRedisReady: vi.fn(),
  getCacheRedis: vi.fn(),
}));

vi.mock('../../src/services/reminder.service.js', () => ({
  enqueueSummaryJob: reminderMocks.enqueueSummaryJob,
  cancelSummaryJob: reminderMocks.cancelSummaryJob,
}));

vi.mock('../../src/services/redis.service.js', () => ({
  pingRedis: redisMocks.pingRedis,
  isCacheRedisReady: redisMocks.isCacheRedisReady,
  getCacheRedis: redisMocks.getCacheRedis,
}));

import { env } from '../../src/config/env.js';
import { createApp } from '../../src/app.js';
import {
  __resetAiQuotaForTest,
  enforceDailyAiQuota,
  recordAiUsage,
} from '../../src/middleware/aiQuota.js';
import { Announcement } from '../../src/models/Announcement.js';
import { AuditLog } from '../../src/models/AuditLog.js';
import { Document } from '../../src/models/Document.js';
import { Notification } from '../../src/models/Notification.js';
import { SummaryJob } from '../../src/models/SummaryJob.js';
import { User } from '../../src/models/User.js';

function makeQueryChain(result) {
  const chain = {
    select: vi.fn().mockReturnThis(),
    sort: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    catch: (reject) => Promise.resolve(result).catch(reject),
  };
  return chain;
}

describe('Admin Panel API & Security', () => {
  const adminId = new mongoose.Types.ObjectId();
  const studentId = new mongoose.Types.ObjectId();
  const jobId = new mongoose.Types.ObjectId();
  const docId = new mongoose.Types.ObjectId();
  const annId = new mongoose.Types.ObjectId();

  const adminToken = 'Bearer test:admin-uid:admin@campus.test:Admin User:verified';
  const studentToken = 'Bearer test:student-uid:student@campus.test:Student User:verified';

  let app;
  let originalAdminEmails;
  let originalFetch;

  beforeEach(() => {
    vi.clearAllMocks();
    __resetAiQuotaForTest();
    originalAdminEmails = env.adminEmails;
    originalFetch = global.fetch;
    env.adminEmails = ['admin@campus.test'];

    vi.spyOn(User, 'updateOne').mockResolvedValue({ acknowledged: true });
    vi.spyOn(AuditLog, 'create').mockImplementation(async (doc) => ({
      _id: new mongoose.Types.ObjectId(),
      ...doc,
      createdAt: new Date(),
      toJSON() {
        return { ...this, id: String(this._id), actorId: String(this.actorId) };
      },
    }));

    redisMocks.pingRedis.mockResolvedValue(true);
    redisMocks.isCacheRedisReady.mockReturnValue(false);
    redisMocks.getCacheRedis.mockReturnValue(null);
    reminderMocks.enqueueSummaryJob.mockResolvedValue({ id: `sum-${jobId}` });
    reminderMocks.cancelSummaryJob.mockResolvedValue(true);

    app = createApp();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    env.adminEmails = originalAdminEmails;
    global.fetch = originalFetch;
  });

  function mockAuthenticatedUser(doc) {
    return vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(doc);
  }

  function makeAdminUserDoc(overrides = {}) {
    return {
      _id: adminId,
      firebaseUid: 'admin-uid',
      name: 'Admin User',
      email: 'admin@campus.test',
      role: 'admin',
      isBlocked: false,
      dailyAiLimit: null,
      lastActiveAt: new Date(),
      createdAt: new Date(),
      ...overrides,
    };
  }

  function makeStudentUserDoc(overrides = {}) {
    return {
      _id: studentId,
      firebaseUid: 'student-uid',
      name: 'Student User',
      email: 'student@campus.test',
      role: 'student',
      isBlocked: false,
      blockedReason: '',
      blockedAt: null,
      dailyAiLimit: null,
      lastActiveAt: new Date(),
      createdAt: new Date(),
      ...overrides,
    };
  }

  it('rejects non-admin users with 403 FORBIDDEN on all admin endpoints', async () => {
    mockAuthenticatedUser(makeStudentUserDoc());

    const endpoints = [
      ['get', '/api/v1/admin/overview'],
      ['get', '/api/v1/admin/ai-usage'],
      ['get', '/api/v1/admin/jobs'],
      ['post', `/api/v1/admin/jobs/${jobId}/retry`],
      ['post', `/api/v1/admin/jobs/${jobId}/cancel`],
      ['get', '/api/v1/admin/users'],
      ['patch', `/api/v1/admin/users/${studentId}/block`],
      ['patch', `/api/v1/admin/users/${studentId}/unblock`],
      ['patch', `/api/v1/admin/users/${studentId}/quota`],
      ['get', '/api/v1/admin/health'],
      ['get', '/api/v1/admin/announcements'],
      ['post', '/api/v1/admin/announcements'],
      ['delete', `/api/v1/admin/announcements/${annId}`],
      ['get', '/api/v1/admin/audit-logs'],
    ];

    for (const [method, path] of endpoints) {
      const res = await request(app)[method](path).set('Authorization', studentToken);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('refuses admin role when ADMIN_EMAILS matches an unverified email token', async () => {
    const upsertSpy = mockAuthenticatedUser(makeStudentUserDoc({ email: 'admin@campus.test', role: 'student' }));
    const unverifiedAdminToken = 'Bearer test:unv-uid:admin@campus.test:Fake Admin:unverified';

    const res = await request(app)
      .get('/api/v1/admin/overview')
      .set('Authorization', unverifiedAdminToken);

    expect(res.status).toBe(403);
    expect(upsertSpy).toHaveBeenCalledTimes(1);
    const updateArg = upsertSpy.mock.calls[0][1];
    expect(updateArg.$set).toBeUndefined();
    expect(updateArg.$setOnInsert.role).toBeUndefined();
  });

  it('prevents self-assigning role, isBlocked, or dailyAiLimit via PATCH /api/v1/me', async () => {
    mockAuthenticatedUser(makeStudentUserDoc());

    const forbiddenPayloads = [
      { role: 'admin' },
      { isBlocked: false },
      { blockedReason: 'none' },
      { blockedAt: null },
      { dailyAiLimit: 9999 },
    ];

    for (const body of forbiddenPayloads) {
      const res = await request(app)
        .patch('/api/v1/me')
        .set('Authorization', studentToken)
        .send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('rejects blocked users immediately with 403 FORBIDDEN on next request', async () => {
    mockAuthenticatedUser(
      makeStudentUserDoc({ isBlocked: true, blockedReason: 'Policy violation' }),
    );
    const findByIdSpy = vi.spyOn(User, 'findById');

    const res = await request(app).get('/api/v1/me').set('Authorization', studentToken);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(findByIdSpy).not.toHaveBeenCalled();
  });

  it('enforces daily AI limit and returns 429 RATE_LIMITED', async () => {
    const miniApp = express();
    miniApp.use((req, _res, next) => {
      req.user = { id: String(studentId), dailyAiLimit: 1 };
      next();
    });
    miniApp.post('/llm', enforceDailyAiQuota, (_req, res) => res.json({ ok: true }));
    miniApp.use((err, _req, res, _next) => {
      res.status(err.statusCode || 500).json({ error: { code: err.code, message: err.message } });
    });

    const first = await request(miniApp).post('/llm');
    expect(first.status).toBe(200);

    const second = await request(miniApp).post('/llm');
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe('RATE_LIMITED');
  });

  it('returns overview counts and defaults GridFS storageBytes to 0 when collection is missing', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    vi.spyOn(User, 'countDocuments')
      .mockResolvedValueOnce(12)
      .mockResolvedValueOnce(7)
      .mockResolvedValueOnce(1);
    vi.spyOn(Document, 'countDocuments').mockResolvedValueOnce(25);
    vi.spyOn(SummaryJob, 'aggregate').mockResolvedValueOnce([
      { _id: 'completed', count: 10 },
      { _id: 'failed', count: 2 },
    ]);

    const res = await request(app).get('/api/v1/admin/overview').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.data.users).toEqual({ total: 12, activeLast7d: 7, blocked: 1 });
    expect(res.body.data.documents).toEqual({ total: 25, storageBytes: 0, gridfsFiles: 0 });
    expect(res.body.data.summaryJobs.total).toBe(12);
    expect(res.body.data.summaryJobs.byStatus.completed).toBe(10);
    expect(res.body.data.summaryJobs.byStatus.failed).toBe(2);
    expect(res.body.data.summaryJobs.byStatus.queued).toBe(0);
  });

  it('aggregates GridFS storage from documents.files (shared GRIDFS_BUCKETS) rather than fs.files', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    vi.spyOn(User, 'countDocuments')
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(0);
    vi.spyOn(Document, 'countDocuments').mockResolvedValueOnce(1);
    vi.spyOn(SummaryJob, 'aggregate').mockResolvedValueOnce([]);

    const requestedCollections = [];
    const origDescriptor = Object.getOwnPropertyDescriptor(mongoose.connection, 'db');
    Object.defineProperty(mongoose.connection, 'db', {
      configurable: true,
      value: {
        collection(name) {
          requestedCollections.push(name);
          return {
            aggregate() {
              return {
                async toArray() {
                  return name === 'documents.files'
                    ? [{ _id: null, totalBytes: 32971, fileCount: 1 }]
                    : [];
                },
              };
            },
          };
        },
      },
    });

    try {
      const res = await request(app).get('/api/v1/admin/overview').set('Authorization', adminToken);
      expect(res.status).toBe(200);
      expect(requestedCollections).toContain('documents.files');
      expect(requestedCollections).not.toContain('fs.files');
      expect(res.body.data.documents).toEqual({
        total: 1,
        storageBytes: 32971,
        gridfsFiles: 1,
      });
    } finally {
      if (origDescriptor) {
        Object.defineProperty(mongoose.connection, 'db', origDescriptor);
      } else {
        delete mongoose.connection.db;
      }
    }
  });

  it('returns AI usage telemetry from getAiUsageStats', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    await recordAiUsage({
      provider: 'groq',
      model: 'openai/gpt-oss-20b',
      tokens: 1500,
      remainingRequests: 95,
      remainingTokens: 6000,
    });
    await recordAiUsage({
      provider: 'nvidia',
      model: 'nvidia/nemotron',
      tokens: 800,
      isError: true,
      is429: true,
    });

    const res = await request(app).get('/api/v1/admin/ai-usage').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.data.providers.groq.calls).toBe(1);
    expect(res.body.data.providers.groq.tokens).toBe(1500);
    expect(res.body.data.providers.groq.remainingRequests).toBe(95);
    expect(res.body.data.providers.nvidia.rateLimits429).toBe(1);
    expect(res.body.data.providers.nvidia.errors).toBe(1);
  });

  it('never exposes batches, reduceNodes, or summary text in GET /admin/jobs', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    const rawJob = {
      _id: jobId,
      userId: studentId,
      documentId: docId,
      documentName: 'Private_Notes.pdf',
      scope: 'whole',
      startPage: 1,
      endPage: 5,
      status: 'failed',
      phase: 'mapping',
      totalBatches: 2,
      completedBatches: 1,
      batches: [{ index: 0, partialSummary: 'SECRET_PDF_TEXT_MUST_NOT_LEAK' }],
      reduceNodes: [{ index: 0, summary: 'SECRET_REDUCE_TEXT' }],
      error: 'Rate limit exceeded',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const findSpy = vi.spyOn(SummaryJob, 'find').mockReturnValue(makeQueryChain([rawJob]));
    vi.spyOn(SummaryJob, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app)
      .get('/api/v1/admin/jobs?status=failed')
      .set('Authorization', adminToken);

    expect(res.status).toBe(200);
    expect(findSpy).toHaveBeenCalledWith({ status: 'failed' });
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('SECRET_PDF_TEXT_MUST_NOT_LEAK');
    expect(serialized).not.toContain('SECRET_REDUCE_TEXT');
    expect(res.body.data[0].batches).toBeUndefined();
    expect(res.body.data[0].reduceNodes).toBeUndefined();
    expect(res.body.data[0].documentName).toBe('Private_Notes.pdf');
  });

  it('retries and cancels summary jobs and writes AuditLog entries', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    const jobDoc = {
      _id: jobId,
      userId: studentId,
      documentId: docId,
      documentName: 'Lecture.pdf',
      status: 'failed',
      resumeAttempt: 0,
      error: 'timeout',
      resumeAt: null,
      save: vi.fn().mockResolvedValue(true),
    };

    vi.spyOn(SummaryJob, 'findById').mockReturnValue(makeQueryChain(jobDoc));

    const retryRes = await request(app)
      .post(`/api/v1/admin/jobs/${jobId}/retry`)
      .set('Authorization', adminToken);
    expect(retryRes.status).toBe(202);
    expect(jobDoc.status).toBe('queued');
    expect(jobDoc.resumeAttempt).toBe(1);
    expect(reminderMocks.enqueueSummaryJob).toHaveBeenCalledWith({
      summaryJobId: String(jobId),
      userId: String(studentId),
      documentId: String(docId),
      resumeAttempt: 1,
    });
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'job.retry',
        targetType: 'summary_job',
        targetId: String(jobId),
      }),
    );

    const cancelRes = await request(app)
      .post(`/api/v1/admin/jobs/${jobId}/cancel`)
      .set('Authorization', adminToken);
    expect(cancelRes.status).toBe(200);
    expect(jobDoc.status).toBe('cancelled');
    expect(reminderMocks.cancelSummaryJob).toHaveBeenCalledWith(String(jobId), 1);
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'job.cancel',
        targetType: 'summary_job',
        targetId: String(jobId),
      }),
    );
  });

  it('lists users with regex-escaped search and metadata only', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    const userDoc = makeStudentUserDoc({ email: 'a.b+1@campus.test', name: 'Alice' });
    const findSpy = vi.spyOn(User, 'find').mockReturnValue(makeQueryChain([userDoc]));
    vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app)
      .get(`/api/v1/admin/users?q=${encodeURIComponent('a.b+1')}`)
      .set('Authorization', adminToken);

    expect(res.status).toBe(200);
    const filter = findSpy.mock.calls[0][0];
    expect(filter.$or[0].email.source).toBe('a\\.b\\+1');
    expect(res.body.data[0].firebaseUid).toBeUndefined();
    expect(res.body.data[0].aiUsedToday).toBe(0);
    expect(res.body.data[0].email).toBe('a.b+1@campus.test');
  });

  it('rejects admin self-block with 400 BAD_REQUEST', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());

    const res = await request(app)
      .patch(`/api/v1/admin/users/${adminId}/block`)
      .set('Authorization', adminToken)
      .send({ reason: 'oops' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(AuditLog.create).not.toHaveBeenCalled();
  });

  it('blocks, unblocks, and updates user quota with AuditLog entries', async () => {
    const adminDoc = makeAdminUserDoc();
    const studentDoc = makeStudentUserDoc();
    const upsertSpy = vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(adminDoc);
    vi.spyOn(User, 'findById').mockResolvedValue(studentDoc);
    vi.spyOn(User, 'findByIdAndUpdate')
      .mockResolvedValueOnce({ ...studentDoc, isBlocked: true, blockedReason: 'spam', blockedAt: new Date() })
      .mockResolvedValueOnce({ ...studentDoc, isBlocked: false, blockedReason: '', blockedAt: null })
      .mockResolvedValueOnce({ ...studentDoc, dailyAiLimit: 250 });

    const blockRes = await request(app)
      .patch(`/api/v1/admin/users/${studentId}/block`)
      .set('Authorization', adminToken)
      .send({ reason: 'spam' });
    expect(blockRes.status).toBe(200);
    expect(blockRes.body.data.isBlocked).toBe(true);
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'user.block',
        targetType: 'user',
        targetId: String(studentId),
      }),
    );

    const unblockRes = await request(app)
      .patch(`/api/v1/admin/users/${studentId}/unblock`)
      .set('Authorization', adminToken);
    expect(unblockRes.status).toBe(200);
    expect(unblockRes.body.data.isBlocked).toBe(false);
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'user.unblock',
        targetType: 'user',
        targetId: String(studentId),
      }),
    );

    const quotaRes = await request(app)
      .patch(`/api/v1/admin/users/${studentId}/quota`)
      .set('Authorization', adminToken)
      .send({ dailyAiLimit: 250 });
    expect(quotaRes.status).toBe(200);
    expect(quotaRes.body.data.dailyAiLimit).toBe(250);
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'user.quota',
        targetType: 'user',
        targetId: String(studentId),
        metadata: expect.objectContaining({ dailyAiLimit: 250 }),
      }),
    );

    expect(upsertSpy).toHaveBeenCalled();
  });

  it('checks ChromaDB heartbeat fallback (/api/v1/heartbeat) and stale worker heartbeat', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    const staleTs = new Date(Date.now() - 120 * 1000).toISOString();
    redisMocks.isCacheRedisReady.mockReturnValue(true);
    redisMocks.getCacheRedis.mockReturnValue({
      get: vi.fn().mockResolvedValue(JSON.stringify({ timestamp: staleTs, pid: 42 })),
    });

    global.fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });

    const res = await request(app).get('/api/v1/admin/health').set('Authorization', adminToken);
    expect(res.status).toBe(200);
    expect(res.body.data.checks.chroma).toEqual({ status: 'up', endpoint: 'v1' });
    expect(res.body.data.checks.worker.stale).toBe(true);
    expect(res.body.data.checks.worker.status).toBe('stale');
    expect(res.body.data.checks.worker.ageSeconds).toBeGreaterThanOrEqual(119);
  });

  it('creates and deletes announcements with linked notifications and AuditLog entries', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    const annDoc = {
      _id: annId,
      authorId: adminId,
      authorEmail: 'admin@campus.test',
      title: 'Maintenance',
      body: 'Brief downtime tonight.',
      sentCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      save: vi.fn().mockResolvedValue(true),
      toJSON() {
        return {
          id: String(this._id),
          authorId: String(this.authorId),
          authorEmail: this.authorEmail,
          title: this.title,
          body: this.body,
          sentCount: this.sentCount,
          createdAt: this.createdAt,
          updatedAt: this.updatedAt,
        };
      },
    };

    vi.spyOn(Announcement, 'create').mockResolvedValueOnce(annDoc);
    vi.spyOn(User, 'find').mockReturnValueOnce(
      makeQueryChain([{ _id: studentId }, { _id: adminId }]),
    );
    const insertManySpy = vi
      .spyOn(Notification, 'insertMany')
      .mockResolvedValueOnce([{ _id: new mongoose.Types.ObjectId() }, { _id: new mongoose.Types.ObjectId() }]);

    const createRes = await request(app)
      .post('/api/v1/admin/announcements')
      .set('Authorization', adminToken)
      .send({ title: 'Maintenance', body: 'Brief downtime tonight.' });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.sentCount).toBe(2);
    expect(insertManySpy).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'announcement',
          sourceType: 'announcement',
          sourceId: annId,
        }),
      ]),
      { ordered: false },
    );
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'announcement.create',
        targetType: 'announcement',
        targetId: String(annId),
      }),
    );

    vi.spyOn(Announcement, 'findByIdAndDelete').mockResolvedValueOnce(annDoc);
    const deleteNotifsSpy = vi
      .spyOn(Notification, 'deleteMany')
      .mockResolvedValueOnce({ deletedCount: 2 });

    const delRes = await request(app)
      .delete(`/api/v1/admin/announcements/${annId}`)
      .set('Authorization', adminToken);

    expect(delRes.status).toBe(200);
    expect(deleteNotifsSpy).toHaveBeenCalledWith({
      sourceType: 'announcement',
      sourceId: annId,
    });
    expect(AuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'announcement.delete',
        targetType: 'announcement',
        targetId: String(annId),
      }),
    );
  });

  it('returns paginated read-only audit logs', async () => {
    mockAuthenticatedUser(makeAdminUserDoc());
    const entry = {
      _id: new mongoose.Types.ObjectId(),
      actorId: adminId,
      actorEmail: 'admin@campus.test',
      action: 'user.block',
      targetType: 'user',
      targetId: String(studentId),
      metadata: { reason: 'spam' },
      createdAt: new Date(),
      toJSON() {
        return {
          id: String(this._id),
          actorId: String(this.actorId),
          actorEmail: this.actorEmail,
          action: this.action,
          targetType: this.targetType,
          targetId: this.targetId,
          metadata: this.metadata,
          createdAt: this.createdAt,
        };
      },
    };
    vi.spyOn(AuditLog, 'find').mockReturnValueOnce(makeQueryChain([entry]));
    vi.spyOn(AuditLog, 'countDocuments').mockResolvedValueOnce(1);

    const res = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', adminToken);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].action).toBe('user.block');
    expect(res.body.pagination.total).toBe(1);
  });

  it('preserves sortBy query param on /admin/users, accepts empty block body, and bypasses quota for admins without explicit limit', async () => {
    const adminDoc = makeAdminUserDoc({ dailyAiLimit: null });
    const studentDoc = makeStudentUserDoc();
    vi.spyOn(User, 'findOneAndUpdate').mockResolvedValue(adminDoc);
    const findChain = makeQueryChain([studentDoc]);
    vi.spyOn(User, 'find').mockReturnValueOnce(findChain);
    vi.spyOn(User, 'countDocuments').mockResolvedValueOnce(1);

    const listRes = await request(app)
      .get('/api/v1/admin/users?sortBy=email&sortOrder=asc')
      .set('Authorization', adminToken);
    expect(listRes.status).toBe(200);
    expect(findChain.sort).toHaveBeenCalledWith({ email: 1 });

    vi.spyOn(User, 'findByIdAndUpdate').mockResolvedValueOnce({
      ...studentDoc,
      isBlocked: true,
      blockedReason: '',
      blockedAt: new Date(),
    });
    const blockRes = await request(app)
      .patch(`/api/v1/admin/users/${studentId}/block`)
      .set('Authorization', adminToken);
    expect(blockRes.status).toBe(200);
    expect(blockRes.body.data.isBlocked).toBe(true);

    const miniApp = express();
    miniApp.use((req, _res, next) => {
      req.user = { id: String(adminId), role: 'admin', dailyAiLimit: null };
      next();
    });
    miniApp.post('/llm', enforceDailyAiQuota, (_req, res) => res.json({ ok: true }));
    const adminLlmRes = await request(miniApp).post('/llm');
    expect(adminLlmRes.status).toBe(200);
  });
});
