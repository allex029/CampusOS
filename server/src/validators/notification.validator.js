import { z } from 'zod';

const objectIdRegex = /^[a-fA-F0-9]{24}$/;

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  unreadOnly: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  sortBy: z.enum(['scheduledFor', 'createdAt', 'readAt']).optional().default('scheduledFor'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

export const notificationIdParamSchema = z.object({
  id: z.string().regex(objectIdRegex, 'Must be a valid 24-character hex ID'),
});
