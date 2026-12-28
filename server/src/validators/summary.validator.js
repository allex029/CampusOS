import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
export const objectIdSchema = z
  .string()
  .regex(objectIdRegex, 'Must be a valid 24-character hex ID');

export const generateSummaryBodySchema = z
  .object({
    documentId: objectIdSchema,
    scope: z.enum(['whole', 'range']).default('whole'),
    startPage: z.coerce.number().int().min(1, 'startPage must be at least 1').optional(),
    endPage: z.coerce.number().int().min(1, 'endPage must be at least 1').optional(),
  })
  .superRefine((data, ctx) => {
    if (data.scope === 'range') {
      if (data.startPage === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['startPage'],
          message: 'startPage is required when scope is "range"',
        });
      }
      if (data.endPage === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['endPage'],
          message: 'endPage is required when scope is "range"',
        });
      }
    }

    if (
      data.startPage !== undefined &&
      data.endPage !== undefined &&
      data.endPage < data.startPage
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['endPage'],
        message: 'endPage must be greater than or equal to startPage',
      });
    }
  });

export const listSummariesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.enum(['createdAt', 'documentName', 'startPage', 'chunkCount']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  documentId: objectIdSchema.optional(),
});

export const listSummaryJobsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  documentId: objectIdSchema.optional(),
  status: z.enum(['queued', 'processing', 'paused', 'completed', 'failed', 'cancelled']).optional(),
});

export const summaryJsonOutputSchema = z.object({
  summary: z.string().trim().min(1, 'summary must be a non-empty string'),
  keyPoints: z.array(z.string().trim().min(1)),
});
