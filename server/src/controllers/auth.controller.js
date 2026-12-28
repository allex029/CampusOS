import { User, normalizeUser } from '../models/User.js';
import { invalidateUserCaches } from '../services/cache.service.js';
import { logger } from '../config/logger.js';
import { Errors } from '../utils/AppError.js';

const ALLOWED_PROFILE_FIELDS = [
  'name',
  'course',
  'semester',
  'timezone',
  'attendanceThreshold',
  'useGeneralFallback',
];

export async function getMe(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return next(Errors.notFound('User not found'));
    }
    return res.status(200).json({ data: normalizeUser(user) });
  } catch (err) {
    return next(err);
  }
}

export async function updateMe(req, res, next) {
  try {
    const updates = {};
    for (const field of ALLOWED_PROFILE_FIELDS) {
      if (req.body?.[field] !== undefined) {
        updates[field] = req.body[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      const current = await User.findById(req.user.id);
      if (!current) {
        return next(Errors.notFound('User not found'));
      }
      return res.status(200).json({ data: normalizeUser(current) });
    }

    const previousThreshold = req.user.attendanceThreshold;
    const previousTimezone = req.user.timezone;
    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { $set: updates },
      { returnDocument: 'after', runValidators: true },
    );

    if (!updated) {
      return next(Errors.notFound('User not found'));
    }

    const thresholdChanged =
      updates.attendanceThreshold !== undefined &&
      updated.attendanceThreshold !== previousThreshold;
    const timezoneChanged =
      updates.timezone !== undefined && updated.timezone !== previousTimezone;

    if (thresholdChanged || timezoneChanged) {
      const scopes = thresholdChanged ? ['attendance', 'dashboard'] : ['dashboard'];
      try {
        await invalidateUserCaches(req.user.id, scopes);
      } catch (cacheErr) {
        logger.warn({ err: cacheErr, userId: req.user.id }, 'Failed to invalidate user caches');
      }
    }

    return res.status(200).json({ data: normalizeUser(updated) });
  } catch (err) {
    return next(err);
  }
}
