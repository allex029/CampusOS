import { Notification } from '../models/Notification.js';
import { logger } from '../config/logger.js';
import { invalidateUserCaches } from './cache.service.js';

function isDuplicateKeyError(err) {
  return err?.code === 11000 || err?.cause?.code === 11000;
}

function serialize(doc) {
  if (!doc) return null;
  if (typeof doc.toJSON === 'function') return doc.toJSON();
  return doc;
}

/**
 * Idempotently creates a notification using the unique index
 * { userId: 1, type: 1, sourceId: 1, scheduledFor: 1 }.
 * Duplicate key (11000) is treated as a safe no-op so retries/restarts
 * never deliver the same reminder twice.
 */
export async function createNotificationOnce(
  { userId, type, sourceType, sourceId, title, body, scheduledFor, sentAt = new Date() },
  { model = Notification, invalidateCache = invalidateUserCaches } = {},
) {
  const scheduledDate = scheduledFor instanceof Date ? scheduledFor : new Date(scheduledFor);
  const docPayload = {
    userId,
    type,
    sourceType,
    sourceId,
    title: String(title).slice(0, 160),
    body: String(body).slice(0, 500),
    scheduledFor: scheduledDate,
    sentAt: sentAt ? (sentAt instanceof Date ? sentAt : new Date(sentAt)) : null,
    readAt: null,
  };

  try {
    const created = await model.create(docPayload);
    await invalidateCache(String(userId), ['dashboard']).catch((err) => {
      logger.warn({ errMessage: err?.message }, 'Failed to invalidate dashboard cache after notification');
    });
    return {
      created: true,
      duplicate: false,
      notification: serialize(created),
    };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      logger.debug(
        { userId: String(userId), type, sourceId: String(sourceId) },
        'Duplicate notification ignored (already created)',
      );
      return {
        created: false,
        duplicate: true,
        notification: null,
      };
    }
    throw err;
  }
}

export async function listNotifications(
  { userId, unreadOnly = false, skip = 0, limit = 20, sort = { scheduledFor: -1 } },
  { model = Notification } = {},
) {
  const filter = { userId };
  if (unreadOnly) {
    filter.readAt = null;
  }

  const [items, total, unreadCount] = await Promise.all([
    model.find(filter).sort(sort).skip(skip).limit(limit),
    model.countDocuments(filter),
    model.countDocuments({ userId, readAt: null }),
  ]);

  return {
    data: items.map(serialize),
    total,
    unreadCount,
  };
}

export async function markNotificationRead(
  { userId, notificationId },
  { model = Notification, invalidateCache = invalidateUserCaches } = {},
) {
  const existing = await model.findOne({ _id: notificationId, userId });
  if (!existing) return null;

  if (!existing.readAt) {
    existing.readAt = new Date();
    await existing.save();
    await invalidateCache(String(userId), ['dashboard']).catch((err) => {
      logger.warn({ errMessage: err?.message }, 'Failed to invalidate dashboard cache on mark read');
    });
  }

  return serialize(existing);
}

export async function markAllNotificationsRead(
  { userId },
  { model = Notification, invalidateCache = invalidateUserCaches } = {},
) {
  const result = await model.updateMany(
    { userId, readAt: null },
    { $set: { readAt: new Date() } },
  );
  const updatedCount = result?.modifiedCount ?? 0;

  if (updatedCount > 0) {
    await invalidateCache(String(userId), ['dashboard']).catch((err) => {
      logger.warn({ errMessage: err?.message }, 'Failed to invalidate dashboard cache on read-all');
    });
  }

  return { updatedCount };
}
