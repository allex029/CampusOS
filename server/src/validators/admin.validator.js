import { z } from 'zod';

const SUMMARY_JOB_STATUSES = [
  'queued',
  'processing',
  'paused',
  'completed',
  'failed',
  'cancelled',
];

export const paginationQueryFields = {
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
};

export const adminJobsQuerySchema = z.object({
  ...paginationQueryFields,
  sortBy: z.enum(['createdAt', 'updatedAt']).optional(),
  status: z.enum(SUMMARY_JOB_STATUSES).optional(),
});

export const adminUsersQuerySchema = z.object({
  ...paginationQueryFields,
  sortBy: z.enum(['createdAt', 'lastActiveAt', 'email']).optional(),
  q: z.string().trim().max(120).optional(),
  role: z.enum(['student', 'admin']).optional(),
  blocked: z.enum(['true', 'false']).optional(),
});

export const blockUserSchema = z.preprocess(
  (value) => value ?? {},
  z
    .object({
      reason: z
        .string()
        .trim()
        .max(300, 'Block reason must be at most 300 characters')
        .optional()
        .default(''),
    })
    .strict(),
);

export const updateQuotaSchema = z
  .object({
    dailyAiLimit: z.union([
      z
        .number()
        .int('Daily AI limit must be an integer')
        .min(0, 'Daily AI limit must be at least 0')
        .max(10000, 'Daily AI limit must be at most 10000'),
      z.null(),
    ]),
  })
  .strict();

export const createAnnouncementSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(160, 'Title must be at most 160 characters'),
    body: z
      .string()
      .trim()
      .min(1, 'Message body is required')
      .max(500, 'Message body must be at most 500 characters'),
  })
  .strict();

export const adminListQuerySchema = z.object({
  ...paginationQueryFields,
  sortBy: z.enum(['createdAt']).optional(),
});

export const adminAuditLogsQuerySchema = z.object({
  ...paginationQueryFields,
  sortBy: z.enum(['createdAt']).optional(),
  action: z.string().trim().max(100).optional(),
  targetType: z.string().trim().max(60).optional(),
});
