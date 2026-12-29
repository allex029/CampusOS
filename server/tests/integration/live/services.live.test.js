import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const runLive = process.env.RUN_LIVE_TESTS === 'true';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27018/campusos_live_test';
const MONGO_DB_NAME = process.env.MONGO_DB_NAME || 'campusos_live_test';
const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6380';
const CHROMA_URL = process.env.CHROMA_URL || 'http://127.0.0.1:8001';
const RUN_ID = crypto.randomBytes(4).toString('hex');
const CHROMA_COLLECTION = process.env.CHROMA_COLLECTION || `campusos_live_${RUN_ID}`;

function makeUnitVector(seed, dims = 8) {
  const vec = Array.from({ length: dims }, (_, i) => (i === seed % dims ? 1 : 0.01 * ((i + seed) % 5)));
  const norm = Math.sqrt(vec.reduce((sum, v) => sum + v * v, 0));
  return vec.map((v) => v / norm);
}

function waitForWorkerCompletion(worker, targetJobId, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timed out waiting for BullMQ job ${targetJobId} to complete`));
    }, timeoutMs);

    const onCompleted = (job, returnValue) => {
      if (job.id === targetJobId) {
        cleanup();
        resolve({ job, returnValue });
      }
    };

    const onFailed = (job, err) => {
      if (job?.id === targetJobId) {
        cleanup();
        reject(err || new Error(`BullMQ job ${targetJobId} failed`));
      }
    };

    const cleanup = () => {
      clearTimeout(timer);
      worker.off('completed', onCompleted);
      worker.off('failed', onFailed);
    };

    worker.on('completed', onCompleted);
    worker.on('failed', onFailed);
  });
}

async function waitForRedisReady(client, timeoutMs = 10000) {
  if (client.status === 'ready') return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for Redis connection'));
    }, timeoutMs);
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = (err) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timer);
      client.off('ready', onReady);
      client.off('error', onError);
    };
    client.once('ready', onReady);
    client.once('error', onError);
    if (client.status === 'wait') {
      client.connect().catch(onError);
    }
  });
}

describe.skipIf(!runLive)('Live services integration (MongoDB + GridFS + Redis + BullMQ + ChromaDB)', () => {
  let mongoose;
  let connectDB;
  let disconnectDB;
  let User;
  let Subject;
  let Assignment;
  let AttendanceRecord;
  let Document;
  let Notification;
  let createRedisClient;
  let closeRedis;
  let __setRedisClientsForTest;
  let buildAttendanceKey;
  let buildDashboardKey;
  let deleteCache;
  let getCache;
  let invalidateUserCaches;
  let setCache;
  let getRemindersQueue;
  let closeQueues;
  let cancelRemindersForSource;
  let scheduleAssignmentReminders;
  let startReminderWorker;
  let processReminderJob;
  let JOB_NAMES;
  let NOTIFICATION_TYPES;
  let REMINDER_OFFSETS_MS;
  let buildReminderJobId;
  let uploadBuffer;
  let downloadBuffer;
  let deleteFile;
  let getGridFsStorageStats;
  let addChunks;
  let getChromaClient;
  let pingChroma;
  let queryChunks;
  let deleteDocumentAssets;
  let getAttendanceSummary;
  let getDashboardData;

  let userA;
  let userB;
  let subjectA;
  let subjectB;
  let liveCacheRedis;
  let liveQueueRedis;
  const createdJobIds = [];
  const createdCacheKeys = [];

  beforeAll(async () => {
    // Ensure service modules pick up live container URLs when env.js initializes
    process.env.MONGO_URI = MONGO_URI;
    process.env.MONGO_DB_NAME = MONGO_DB_NAME;
    process.env.REDIS_URL = REDIS_URL;
    process.env.CHROMA_URL = CHROMA_URL;
    process.env.CHROMA_COLLECTION = CHROMA_COLLECTION;
    process.env.NODE_ENV = 'test';

    mongoose = (await import('mongoose')).default;
    ({ connectDB, disconnectDB } = await import('../../../src/config/db.js'));
    ({ User } = await import('../../../src/models/User.js'));
    ({ Subject } = await import('../../../src/models/Subject.js'));
    ({ Assignment } = await import('../../../src/models/Assignment.js'));
    ({ AttendanceRecord } = await import('../../../src/models/AttendanceRecord.js'));
    ({ Document } = await import('../../../src/models/Document.js'));
    ({ Notification } = await import('../../../src/models/Notification.js'));

    ({
      createRedisClient,
      closeRedis,
      __setRedisClientsForTest,
    } = await import('../../../src/services/redis.service.js'));
    ({
      buildAttendanceKey,
      buildDashboardKey,
      deleteCache,
      getCache,
      invalidateUserCaches,
      setCache,
    } = await import('../../../src/services/cache.service.js'));
    ({ getRemindersQueue, closeQueues } = await import('../../../src/services/queue.service.js'));
    ({
      cancelRemindersForSource,
      scheduleAssignmentReminders,
    } = await import('../../../src/services/reminder.service.js'));
    ({ startReminderWorker, processReminderJob } = await import('../../../src/workers/reminder.worker.js'));
    ({
      JOB_NAMES,
      NOTIFICATION_TYPES,
      REMINDER_OFFSETS_MS,
      buildReminderJobId,
    } = await import('../../../src/jobs/constants.js'));
    ({
      uploadBuffer,
      downloadBuffer,
      deleteFile,
      getGridFsStorageStats,
    } = await import('../../../src/services/gridfs.service.js'));
    ({
      addChunks,
      getChromaClient,
      pingChroma,
      queryChunks,
    } = await import('../../../src/services/chroma.service.js'));
    ({ deleteDocumentAssets } = await import('../../../src/services/rag.service.js'));
    ({ getAttendanceSummary } = await import('../../../src/services/attendance.service.js'));
    ({ getDashboardData } = await import('../../../src/services/dashboard.service.js'));

    await connectDB(MONGO_URI);

    // Ensure unique indexes exist on real MongoDB before running constraint assertions
    await Promise.all([
      User.syncIndexes(),
      Subject.syncIndexes(),
      Assignment.syncIndexes(),
      AttendanceRecord.syncIndexes(),
      Document.syncIndexes(),
      Notification.syncIndexes(),
    ]);

    liveCacheRedis = createRedisClient(REDIS_URL, {
      role: 'cache',
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
      connectTimeout: 5000,
    });
    liveQueueRedis = createRedisClient(REDIS_URL, {
      role: 'queue',
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      connectTimeout: 5000,
    });
    await Promise.all([waitForRedisReady(liveCacheRedis), waitForRedisReady(liveQueueRedis)]);
    __setRedisClientsForTest({ cache: liveCacheRedis, queue: liveQueueRedis });

    const chromaOk = await pingChroma();
    expect(chromaOk).toBe(true);

    userA = await User.create({
      firebaseUid: `live-uid-a-${RUN_ID}`,
      name: 'Alice Live',
      email: `alice-live-${RUN_ID}@example.com`,
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
    });

    userB = await User.create({
      firebaseUid: `live-uid-b-${RUN_ID}`,
      name: 'Bob Live',
      email: `bob-live-${RUN_ID}@example.com`,
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
      ragDocVersion: 1,
    });

    subjectA = await Subject.create({
      userId: userA._id,
      name: 'Algorithms',
      code: `CS${RUN_ID.slice(0, 4).toUpperCase()}`,
      color: '#4f46e5',
    });

    subjectB = await Subject.create({
      userId: userB._id,
      name: 'Algorithms B',
      code: `CS${RUN_ID.slice(0, 4).toUpperCase()}`,
      color: '#059669',
    });

    createdCacheKeys.push(
      buildDashboardKey(userA._id),
      buildAttendanceKey(userA._id),
      buildDashboardKey(userB._id),
      buildAttendanceKey(userB._id),
    );
  }, 60000);

  afterAll(async () => {
    try {
      if (getRemindersQueue) {
        const queue = getRemindersQueue();
        for (const jobId of createdJobIds) {
          const job = await queue.getJob(jobId).catch(() => null);
          if (job) await job.remove().catch(() => {});
        }
      }
    } catch {
      // Ignore cleanup errors
    }

    try {
      if (liveCacheRedis?.status === 'ready' && createdCacheKeys.length > 0) {
        await liveCacheRedis.del(...createdCacheKeys).catch(() => {});
      }
    } catch {
      // Ignore cleanup errors
    }

    try {
      if (getChromaClient) {
        const chroma = getChromaClient();
        await chroma.deleteCollection({ name: CHROMA_COLLECTION }).catch(() => {});
      }
    } catch {
      // Ignore cleanup errors
    }

    if (closeQueues) await closeQueues().catch(() => {});
    if (closeRedis) await closeRedis().catch(() => {});

    try {
      if (mongoose?.connection?.readyState === 1) {
        await Promise.all([
          Notification?.deleteMany({ userId: { $in: [userA?._id, userB?._id].filter(Boolean) } }),
          Document?.deleteMany({ userId: { $in: [userA?._id, userB?._id].filter(Boolean) } }),
          AttendanceRecord?.deleteMany({ userId: { $in: [userA?._id, userB?._id].filter(Boolean) } }),
          Assignment?.deleteMany({ userId: { $in: [userA?._id, userB?._id].filter(Boolean) } }),
          Subject?.deleteMany({ userId: { $in: [userA?._id, userB?._id].filter(Boolean) } }),
          User?.deleteMany({ _id: { $in: [userA?._id, userB?._id].filter(Boolean) } }),
        ]);
      }
    } catch {
      // Ignore cleanup errors
    }

    if (disconnectDB) await disconnectDB().catch(() => {});
  }, 60000);

  describe('1. MongoDB indexes & unique constraints', () => {
    it('rejects duplicate Subject { userId, code } with error code 11000', async () => {
      await expect(
        Subject.create({
          userId: userA._id,
          name: 'Duplicate Algorithms',
          code: subjectA.code.toLowerCase(),
        }),
      ).rejects.toMatchObject({ code: 11000 });
    });

    it('rejects duplicate AttendanceRecord { userId, subjectId, date, sessionNumber } with 11000 and normalizes UTC midnight', async () => {
      const morning = new Date('2026-03-10T04:15:00.000Z');
      const evening = new Date('2026-03-10T22:45:00.000Z');

      const first = await AttendanceRecord.create({
        userId: userA._id,
        subjectId: subjectA._id,
        date: morning,
        sessionNumber: 1,
        status: 'present',
      });
      expect(first.date.toISOString()).toBe('2026-03-10T00:00:00.000Z');

      await expect(
        AttendanceRecord.create({
          userId: userA._id,
          subjectId: subjectA._id,
          date: evening,
          sessionNumber: 1,
          status: 'absent',
        }),
      ).rejects.toMatchObject({ code: 11000 });

      const secondSession = await AttendanceRecord.create({
        userId: userA._id,
        subjectId: subjectA._id,
        date: evening,
        sessionNumber: 2,
        status: 'absent',
      });
      expect(secondSession.sessionNumber).toBe(2);
    });

    it('rejects duplicate Notification { userId, type, sourceId, scheduledFor } with 11000', async () => {
      const sourceId = new mongoose.Types.ObjectId();
      const scheduledFor = new Date('2026-04-01T10:00:00.000Z');

      await Notification.create({
        userId: userA._id,
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_24H,
        sourceType: 'assignment',
        sourceId,
        title: 'Assignment due in 24h',
        body: 'Submit your lab report.',
        scheduledFor,
      });

      await expect(
        Notification.create({
          userId: userA._id,
          type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_24H,
          sourceType: 'assignment',
          sourceId,
          title: 'Assignment due in 24h (dup)',
          body: 'Duplicate payload.',
          scheduledFor,
        }),
      ).rejects.toMatchObject({ code: 11000 });
    });
  });

  describe('2. BullMQ reminders lifecycle on real Redis (noeviction) + MongoDB', () => {
    it('confirms Redis runs with maxmemory-policy noeviction', async () => {
      const config = await liveQueueRedis.config('GET', 'maxmemory-policy');
      expect(config[0]).toBe('maxmemory-policy');
      expect(config[1]).toBe('noeviction');
    });

    it('schedules, replaces on deadline update, and cancels/removes reminders without duplicates', async () => {
      const baseNow = Date.now();
      const initialDue = new Date(baseNow + 30 * 60 * 60 * 1000);
      const updatedDue = new Date(baseNow + 54 * 60 * 60 * 1000);

      const assignment = await Assignment.create({
        userId: userA._id,
        subjectId: subjectA._id,
        title: `Live Lab ${RUN_ID}`,
        dueAt: initialDue,
        status: 'pending',
      });

      const queue = getRemindersQueue();
      const jobId24h = buildReminderJobId({
        userId: userA._id,
        sourceType: 'assignment',
        sourceId: assignment._id,
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_24H,
      });
      const jobId2h = buildReminderJobId({
        userId: userA._id,
        sourceType: 'assignment',
        sourceId: assignment._id,
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_2H,
      });
      createdJobIds.push(jobId24h, jobId2h);

      // Schedule initial reminders
      const scheduledIds = await scheduleAssignmentReminders(assignment, { now: baseNow });
      expect(scheduledIds).toEqual(expect.arrayContaining([jobId24h, jobId2h]));
      expect(scheduledIds).toHaveLength(2);
      expect(jobId24h.startsWith('rem-')).toBe(true);
      expect(jobId2h.startsWith('rem-')).toBe(true);

      const initialJob24 = await queue.getJob(jobId24h);
      expect(initialJob24).toBeTruthy();
      expect(await initialJob24.getState()).toBe('delayed');
      expect(initialJob24.data.scheduledFor).toBe(
        new Date(initialDue.getTime() - REMINDER_OFFSETS_MS.HOURS_24).toISOString(),
      );
      const initialDelay24 = initialJob24.opts.delay;

      // Update deadline -> job replaced with updated scheduledFor and delay (no duplicate)
      assignment.dueAt = updatedDue;
      await assignment.save();
      const rescheduledIds = await scheduleAssignmentReminders(assignment, { now: baseNow });
      expect(rescheduledIds).toEqual([jobId24h, jobId2h]);

      const delayedJobs = await queue.getDelayed(0, 500);
      const matchingJobs = delayedJobs.filter(
        (j) => j.data?.sourceId === String(assignment._id) && j.data?.userId === String(userA._id),
      );
      expect(matchingJobs).toHaveLength(2);

      const replacedJob24 = await queue.getJob(jobId24h);
      expect(replacedJob24.data.scheduledFor).toBe(
        new Date(updatedDue.getTime() - REMINDER_OFFSETS_MS.HOURS_24).toISOString(),
      );
      expect(replacedJob24.opts.delay).toBeGreaterThan(initialDelay24);

      // Mark completed -> jobs removed
      assignment.status = 'completed';
      await assignment.save();
      const completedIds = await scheduleAssignmentReminders(assignment, { now: baseNow });
      expect(completedIds).toEqual([]);
      expect(await queue.getJob(jobId24h)).toBeUndefined();
      expect(await queue.getJob(jobId2h)).toBeUndefined();

      // Re-schedule and cancel on delete -> jobs removed
      assignment.status = 'pending';
      await assignment.save();
      await scheduleAssignmentReminders(assignment, { now: baseNow });
      expect(await queue.getJob(jobId24h)).toBeTruthy();

      const removedCount = await cancelRemindersForSource(userA._id, 'assignment', assignment._id);
      expect(removedCount).toBe(2);
      expect(await queue.getJob(jobId24h)).toBeUndefined();
      expect(await queue.getJob(jobId2h)).toBeUndefined();
    });

    it('delivers reminder once and stays idempotent across worker restart', async () => {
      const sourceId = new mongoose.Types.ObjectId();
      const scheduledFor = new Date('2026-05-15T12:00:00.000Z').toISOString();
      const baseJobId = buildReminderJobId({
        userId: userA._id,
        sourceType: 'assignment',
        sourceId,
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_2H,
      });
      const replayJobId = `${baseJobId}-replay`;
      createdJobIds.push(baseJobId, replayJobId);

      const payload = {
        userId: String(userA._id),
        sourceType: 'assignment',
        sourceId: String(sourceId),
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_2H,
        title: 'Live Worker Reminder',
        body: 'Should persist exactly once across restart.',
        scheduledFor,
      };

      const queue = getRemindersQueue();

      // First worker processes the job
      const workerConn1 = createRedisClient(REDIS_URL, {
        role: 'queue',
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      });
      await waitForRedisReady(workerConn1);
      const worker1 = startReminderWorker(workerConn1);
      const firstDone = waitForWorkerCompletion(worker1, baseJobId);

      await queue.add(JOB_NAMES.SEND_REMINDER, payload, { jobId: baseJobId, delay: 50 });
      const firstResult = await firstDone;
      expect(firstResult.returnValue).toMatchObject({ created: true, duplicate: false });

      // Simulate worker restart
      await worker1.close();
      await workerConn1.quit();

      const countAfterFirst = await Notification.countDocuments({
        userId: userA._id,
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_2H,
        sourceId,
        scheduledFor: new Date(scheduledFor),
      });
      expect(countAfterFirst).toBe(1);

      // Second worker replays identical payload with a new BullMQ jobId
      const workerConn2 = createRedisClient(REDIS_URL, {
        role: 'queue',
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
      });
      await waitForRedisReady(workerConn2);
      const worker2 = startReminderWorker(workerConn2);
      const secondDone = waitForWorkerCompletion(worker2, replayJobId);

      await queue.add(JOB_NAMES.SEND_REMINDER, payload, { jobId: replayJobId, delay: 20 });
      const secondResult = await secondDone;
      expect(secondResult.returnValue).toMatchObject({ created: false, duplicate: true });

      await worker2.close();
      await workerConn2.quit();

      // Direct processor call also stays idempotent
      const directResult = await processReminderJob({ id: 'direct-replay', data: payload });
      expect(directResult).toMatchObject({ created: false, duplicate: true });

      const finalCount = await Notification.countDocuments({
        userId: userA._id,
        type: NOTIFICATION_TYPES.ASSIGNMENT_DUE_2H,
        sourceId,
        scheduledFor: new Date(scheduledFor),
      });
      expect(finalCount).toBe(1);
    });
  });

  describe('3. Document lifecycle against real MongoDB + GridFS + ChromaDB + Redis', () => {
    it('enforces userId isolation in ChromaDB and cleans up all assets on deleteDocumentAssets', async () => {
      const pdfBytesA = Buffer.from(`%PDF-1.4\nAlice secret lecture notes ${RUN_ID}\n%%EOF`);
      const pdfBytesB = Buffer.from(`%PDF-1.4\nBob private notes ${RUN_ID}\n%%EOF`);

      const uploadA = await uploadBuffer({
        buffer: pdfBytesA,
        filename: 'alice-notes.pdf',
        metadata: { userId: String(userA._id), subjectId: String(subjectA._id) },
      });
      const uploadB = await uploadBuffer({
        buffer: pdfBytesB,
        filename: 'bob-notes.pdf',
        metadata: { userId: String(userB._id), subjectId: String(subjectB._id) },
      });

      const downloadedA = await downloadBuffer(uploadA.fileId);
      expect(downloadedA.equals(pdfBytesA)).toBe(true);

      const docA = await Document.create({
        userId: userA._id,
        subjectId: subjectA._id,
        fileId: uploadA.fileId,
        name: 'alice-notes.pdf',
        sizeBytes: pdfBytesA.length,
        mimeType: 'application/pdf',
        pageCount: 1,
        chunkCount: 2,
        status: 'ready',
        checksum: crypto.createHash('sha256').update(pdfBytesA).digest('hex'),
      });

      const docB = await Document.create({
        userId: userB._id,
        subjectId: subjectB._id,
        fileId: uploadB.fileId,
        name: 'bob-notes.pdf',
        sizeBytes: pdfBytesB.length,
        mimeType: 'application/pdf',
        pageCount: 1,
        chunkCount: 1,
        status: 'ready',
        checksum: crypto.createHash('sha256').update(pdfBytesB).digest('hex'),
      });

      const vecA = makeUnitVector(1);
      const vecB = makeUnitVector(4);

      await addChunks({
        chunks: [
          {
            id: `${docA._id}:0`,
            text: `Alice secret dynamic programming recurrence ${RUN_ID}`,
            metadata: {
              userId: String(userA._id),
              subjectId: String(subjectA._id),
              documentId: String(docA._id),
              documentName: docA.name,
              page: 1,
              chunkIndex: 0,
            },
          },
          {
            id: `${docA._id}:1`,
            text: `Alice memoization table proof ${RUN_ID}`,
            metadata: {
              userId: String(userA._id),
              subjectId: String(subjectA._id),
              documentId: String(docA._id),
              documentName: docA.name,
              page: 1,
              chunkIndex: 1,
            },
          },
          {
            id: `${docB._id}:0`,
            text: `Bob graph traversal notes ${RUN_ID}`,
            metadata: {
              userId: String(userB._id),
              subjectId: String(subjectB._id),
              documentId: String(docB._id),
              documentName: docB.name,
              page: 1,
              chunkIndex: 0,
            },
          },
        ],
        embeddings: [vecA, vecA, vecB],
      });

      // User A can retrieve their own chunks
      const hitsA = await queryChunks({
        userId: String(userA._id),
        scope: { type: 'all' },
        queryEmbedding: vecA,
        topK: 5,
      });
      expect(hitsA.length).toBe(2);
      expect(hitsA.every((h) => h.metadata.userId === String(userA._id))).toBe(true);
      expect(hitsA[0].score).toBeGreaterThan(0.95);

      // User B gets 0 hits for User A's document (both all-scope and explicit docId scope)
      const hitsBForDocA = await queryChunks({
        userId: String(userB._id),
        scope: { type: 'document', documentId: String(docA._id) },
        queryEmbedding: vecA,
        topK: 5,
      });
      expect(hitsBForDocA).toHaveLength(0);

      const hitsBAll = await queryChunks({
        userId: String(userB._id),
        scope: { type: 'all' },
        queryEmbedding: vecA,
        topK: 5,
      });
      expect(hitsBAll.every((h) => h.metadata.userId === String(userB._id))).toBe(true);
      expect(hitsBAll.some((h) => h.metadata.documentId === String(docA._id))).toBe(false);

      // Seed dashboard cache for User A and capture initial ragDocVersion
      const dashKeyA = buildDashboardKey(userA._id);
      expect(await setCache(dashKeyA, { stats: { documentCount: 1 } }, 120)).toBe(true);
      expect(await getCache(dashKeyA)).toEqual({ stats: { documentCount: 1 } });

      const userABefore = await User.findById(userA._id).lean();
      const versionBefore = userABefore.ragDocVersion;

      // Delete User A's document assets
      await deleteDocumentAssets({ userId: String(userA._id), document: docA });

      // GridFS file gone
      await expect(downloadBuffer(uploadA.fileId)).rejects.toMatchObject({ statusCode: 404 });
      const filesLeft = await mongoose.connection.db
        .collection('documents.files')
        .countDocuments({ _id: uploadA.fileId });
      expect(filesLeft).toBe(0);

      // ChromaDB chunks gone for docA
      const remainingA = await queryChunks({
        userId: String(userA._id),
        scope: { type: 'document', documentId: String(docA._id) },
        queryEmbedding: vecA,
        topK: 5,
      });
      expect(remainingA).toHaveLength(0);

      // MongoDB Document deleted
      expect(await Document.findById(docA._id)).toBeNull();

      // users.ragDocVersion incremented
      const userAAfter = await User.findById(userA._id).lean();
      expect(userAAfter.ragDocVersion).toBe(versionBefore + 1);

      // campusos:dash:{userId} cache key deleted
      expect(await getCache(dashKeyA)).toBeNull();
      expect(await liveCacheRedis.exists(dashKeyA)).toBe(0);

      // User B's assets untouched
      const bobHits = await queryChunks({
        userId: String(userB._id),
        scope: { type: 'document', documentId: String(docB._id) },
        queryEmbedding: vecB,
        topK: 5,
      });
      expect(bobHits).toHaveLength(1);
    });
  });

  describe('4. Redis caching & graceful degradation when Redis is unavailable', () => {
    it('supports cache write, read, TTL, delete, and invalidation on live Redis', async () => {
      const dashKey = buildDashboardKey(userB._id);
      const attKey = buildAttendanceKey(userB._id);
      const payload = { ok: true, count: 42, nested: { runId: RUN_ID } };

      expect(await setCache(dashKey, payload, 120)).toBe(true);
      expect(await getCache(dashKey)).toEqual(payload);
      expect(await liveCacheRedis.ttl(dashKey)).toBeGreaterThan(0);

      expect(await deleteCache(dashKey)).toBe(true);
      expect(await getCache(dashKey)).toBeNull();

      expect(await setCache(dashKey, { a: 1 }, 120)).toBe(true);
      expect(await setCache(attKey, { b: 2 }, 120)).toBe(true);
      expect(await invalidateUserCaches(userB._id, ['dashboard', 'attendance'])).toBe(true);
      expect(await getCache(dashKey)).toBeNull();
      expect(await getCache(attKey)).toBeNull();
    });

    it('degrades gracefully without throwing or hanging when Redis is unreachable', async () => {
      const deadRedis = createRedisClient('redis://127.0.0.1:1', {
        role: 'cache',
        enableOfflineQueue: false,
        maxRetriesPerRequest: 1,
        connectTimeout: 500,
        retryStrategy: () => null,
      });

      await deadRedis.connect().catch(() => {});

      const dashKey = buildDashboardKey(userA._id);
      __setRedisClientsForTest({ cache: deadRedis, queue: null });

      try {
        const startedAt = Date.now();

        expect(await getCache(dashKey)).toBeNull();
        expect(await setCache(dashKey, { test: true }, 60)).toBe(false);
        expect(await deleteCache(dashKey)).toBe(false);
        expect(await invalidateUserCaches(userA._id)).toBe(false);

        const summary = await getAttendanceSummary(String(userA._id), 75);
        expect(summary.threshold).toBe(75);
        expect(summary.overall.present).toBeGreaterThanOrEqual(1);
        expect(summary.overall.absent).toBeGreaterThanOrEqual(1);
        expect(summary.subjects.some((s) => s.subjectId === String(subjectA._id))).toBe(true);

        const dashboard = await getDashboardData({
          userId: String(userA._id),
          timezone: 'Asia/Kolkata',
          threshold: 75,
        });
        expect(dashboard.attendanceSummary.overall.totalClasses).toBe(summary.overall.totalClasses);
        expect(Array.isArray(dashboard.pendingAssignments)).toBe(true);
        expect(dashboard.stats).toMatchObject({
          pendingCount: expect.any(Number),
          upcomingExamCount: expect.any(Number),
          documentCount: expect.any(Number),
          todayStudyMinutes: expect.any(Number),
        });

        expect(Date.now() - startedAt).toBeLessThan(10000);
      } finally {
        __setRedisClientsForTest({ cache: liveCacheRedis, queue: liveQueueRedis });
        deadRedis.disconnect();
      }
    });
  });

  describe('5. GridFS admin storage metrics lifecycle', () => {
    it('tracks uploaded file count and exact byte length and returns to baseline on delete', async () => {
      const baseline = await getGridFsStorageStats();
      const payload = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n');

      const { fileId, length } = await uploadBuffer({
        buffer: payload,
        filename: 'admin-storage-live-test.pdf',
        metadata: { userId: String(userA._id) },
      });
      expect(length).toBe(payload.length);

      try {
        const afterUpload = await getGridFsStorageStats();
        expect(afterUpload.fileCount).toBe(baseline.fileCount + 1);
        expect(afterUpload.storageBytes).toBe(baseline.storageBytes + payload.length);
      } finally {
        const deleted = await deleteFile(fileId);
        expect(deleted).toBe(true);
      }

      const afterDelete = await getGridFsStorageStats();
      expect(afterDelete.fileCount).toBe(baseline.fileCount);
      expect(afterDelete.storageBytes).toBe(baseline.storageBytes);
    });
  });
});
