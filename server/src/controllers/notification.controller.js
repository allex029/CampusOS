import { Errors } from '../utils/AppError.js';
import { parsePagination, sendPaginated } from '../utils/pagination.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notification.service.js';

export async function getNotifications(req, res, next) {
  try {
    const query = req.validatedQuery ?? req.query ?? {};
    const { page, limit, skip, sort } = parsePagination(query, {
      allowedSortBy: ['scheduledFor', 'createdAt', 'readAt'],
      defaultSortBy: 'scheduledFor',
      defaultSortOrder: -1,
    });
    const unreadOnly = query.unreadOnly === true || query.unreadOnly === 'true' || query.unreadOnly === '1';

    const { data, total, unreadCount } = await listNotifications({
      userId: req.user.id,
      unreadOnly,
      skip,
      limit,
      sort,
    });

    return sendPaginated(res, data, page, limit, total, { unreadCount });
  } catch (err) {
    return next(err);
  }
}

export async function readNotification(req, res, next) {
  try {
    const updated = await markNotificationRead({
      userId: req.user.id,
      notificationId: req.params.id,
    });

    if (!updated) {
      return next(Errors.notFound('Notification not found'));
    }

    return res.status(200).json({ data: updated });
  } catch (err) {
    return next(err);
  }
}

export async function readAllNotifications(req, res, next) {
  try {
    const result = await markAllNotificationsRead({ userId: req.user.id });
    return res.status(200).json({ data: result });
  } catch (err) {
    return next(err);
  }
}
