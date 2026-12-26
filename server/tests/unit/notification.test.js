import { describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import mongoose from 'mongoose';
import { Notification } from '../../src/models/Notification.js';
import {
  createNotificationOnce,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../src/services/notification.service.js';
import { processReminderJob } from '../../src/workers/reminder.worker.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
} from '../../src/validators/notification.validator.js';
import notificationsRoutes from '../../src/routes/notifications.routes.js';

describe('Notification Mongoose schema', () => {
  it('defines exact collection name, unique compound index, list index, and toJSON transform', () => {
    expect(Notification.collection.collectionName).toBe('notifications');

    const indexes = Notification.schema.indexes();
    const hasUniqueDedupeIndex = indexes.some(
      ([fields, options]) =>
        fields.userId === 1 &&
        fields.type === 1 &&
        fields.sourceId === 1 &&
        fields.scheduledFor === 1 &&
        options?.unique === true,
    );
    const hasReadListIndex = indexes.some(
      ([fields]) =>
        fields.userId === 1 && fields.readAt === 1 && fields.scheduledFor === -1,
    );

    expect(hasUniqueDedupeIndex).toBe(true);
    expect(hasReadListIndex).toBe(true);

    const id = new mongoose.Types.ObjectId();
    const doc = new Notification({
      _id: id,
      userId: new mongoose.Types.ObjectId(),
      type: 'assignment_due_24h',
      sourceType: 'assignment',
      sourceId: new mongoose.Types.ObjectId(),
      title: 'Due soon',
      body: 'Submit lab report',
      scheduledFor: new Date('2026-12-27T10:00:00.000Z'),
    });
    const json = doc.toJSON();
    expect(json.id).toBe(String(id));
    expect(json._id).toBeUndefined();
    expect(json.__v).toBeUndefined();
    expect(json.readAt).toBeNull();
  });
});

describe('Notification idempotency & worker handler', () => {
  const basePayload = {
    userId: '507f1f77bcf86cd799439011',
    sourceType: 'assignment',
    sourceId: '507f1f77bcf86cd799439012',
    type: 'assignment_due_24h',
    title: 'Lab due in 24h',
    body: 'Submit your lab report.',
    scheduledFor: '2026-12-27T10:00:00.000Z',
  };

  it('creates notification once and treats duplicate key 11000 as a safe no-op', async () => {
    const seen = new Set();
    const invalidateCache = vi.fn(async () => true);
    const mockModel = {
      create: vi.fn(async (doc) => {
        const key = `${doc.userId}:${doc.type}:${doc.sourceId}:${doc.scheduledFor.toISOString()}`;
        if (seen.has(key)) {
          const err = new Error('E11000 duplicate key error');
          err.code = 11000;
          throw err;
        }
        seen.add(key);
        return { ...doc, id: 'notif-1', toJSON: () => ({ ...doc, id: 'notif-1' }) };
      }),
    };

    const first = await createNotificationOnce(basePayload, {
      model: mockModel,
      invalidateCache,
    });
    const second = await createNotificationOnce(basePayload, {
      model: mockModel,
      invalidateCache,
    });

    expect(first.created).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(first.notification.id).toBe('notif-1');
    expect(second).toEqual({ created: false, duplicate: true, notification: null });
    expect(invalidateCache).toHaveBeenCalledTimes(1);
    expect(invalidateCache).toHaveBeenCalledWith(basePayload.userId, ['dashboard']);
  });

  it('processReminderJob invokes createNotificationOnce and rejects malformed payloads', async () => {
    const createNotification = vi.fn(async () => ({ created: true, duplicate: false }));
    const res = await processReminderJob(
      { id: 'job-1', data: basePayload },
      { createNotification },
    );
    expect(res.created).toBe(true);
    expect(createNotification).toHaveBeenCalledTimes(1);

    await expect(
      processReminderJob({ id: 'job-bad', data: { userId: 'u1' } }, { createNotification }),
    ).rejects.toThrow(/Invalid reminder job payload/);
  });

  it('supports listing with unreadOnly/unreadCount, mark read, and mark all read', async () => {
    const docs = [
      {
        id: 'n1',
        userId: 'u1',
        readAt: null,
        save: vi.fn(async function save() {
          return this;
        }),
        toJSON() {
          return { id: this.id, userId: this.userId, readAt: this.readAt };
        },
      },
    ];
    const chain = {
      sort: vi.fn().mockReturnThis(),
      skip: vi.fn().mockReturnThis(),
      limit: vi.fn(async () => docs),
    };
    const mockModel = {
      find: vi.fn(() => chain),
      countDocuments: vi.fn(async (filter) => (filter.readAt === null ? 3 : 5)),
      findOne: vi.fn(async ({ _id, userId }) => (_id === 'n1' && userId === 'u1' ? docs[0] : null)),
      updateMany: vi.fn(async () => ({ modifiedCount: 2 })),
    };
    const invalidateCache = vi.fn(async () => true);

    const list = await listNotifications(
      { userId: 'u1', unreadOnly: true, skip: 0, limit: 10 },
      { model: mockModel },
    );
    expect(list.unreadCount).toBe(3);
    expect(mockModel.find).toHaveBeenCalledWith({ userId: 'u1', readAt: null });

    const missing = await markNotificationRead(
      { userId: 'u2', notificationId: 'n1' },
      { model: mockModel, invalidateCache },
    );
    expect(missing).toBeNull();

    const updated = await markNotificationRead(
      { userId: 'u1', notificationId: 'n1' },
      { model: mockModel, invalidateCache },
    );
    expect(updated.readAt).toBeInstanceOf(Date);
    expect(invalidateCache).toHaveBeenCalledWith('u1', ['dashboard']);

    const readAll = await markAllNotificationsRead(
      { userId: 'u1' },
      { model: mockModel, invalidateCache },
    );
    expect(readAll).toEqual({ updatedCount: 2 });
  });
});

describe('Notification validators & routes', () => {
  it('validates query params and ObjectId format', () => {
    const parsed = listNotificationsQuerySchema.parse({
      page: '2',
      limit: '15',
      unreadOnly: 'true',
      sortBy: 'createdAt',
      sortOrder: 'asc',
    });
    expect(parsed).toEqual({
      page: 2,
      limit: 15,
      unreadOnly: true,
      sortBy: 'createdAt',
      sortOrder: 'asc',
    });

    expect(() => notificationIdParamSchema.parse({ id: 'bad-id' })).toThrow();
    expect(notificationIdParamSchema.parse({ id: '507f1f77bcf86cd799439011' }).id).toBe(
      '507f1f77bcf86cd799439011',
    );
  });

  it('rejects invalid ObjectId on PATCH /notifications/:id/read with 400 VALIDATION_ERROR', async () => {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: '507f1f77bcf86cd799439011' };
      req.id = 'req-1';
      next();
    });
    app.use('/api/v1', notificationsRoutes);
    app.use((err, req, res, _next) => {
      res.status(err.statusCode ?? 500).json({
        error: { code: err.code ?? 'INTERNAL_ERROR', message: err.message, requestId: req.id },
      });
    });

    const res = await request(app).patch('/api/v1/notifications/not-an-id/read');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
