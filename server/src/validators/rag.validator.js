import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
export const objectIdSchema = z.string().regex(objectIdRegex, 'Must be a valid 24-character hex ID');

export const uploadDocumentBodySchema = z.object({
  subjectId: objectIdSchema,
});

export const listDocumentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.enum(['createdAt', 'name', 'sizeBytes', 'status']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  subjectId: objectIdSchema.optional(),
  status: z.enum(['queued', 'processing', 'ready', 'failed']).optional(),
});

export const chatScopeSchema = z
  .object({
    type: z.enum(['all', 'subject', 'document']).default('all'),
    subjectId: objectIdSchema.optional(),
    documentId: objectIdSchema.optional(),
  })
  .superRefine((scope, ctx) => {
    if (scope.type === 'subject' && !scope.subjectId) {
      ctx.addIssue({
        code: 'custom',
        path: ['subjectId'],
        message: 'subjectId is required when scope.type is "subject"',
      });
    }
    if (scope.type === 'document' && !scope.documentId) {
      ctx.addIssue({
        code: 'custom',
        path: ['documentId'],
        message: 'documentId is required when scope.type is "document"',
      });
    }
  });

export const chatBodySchema = z.object({
  chatId: objectIdSchema.optional(),
  question: z
    .string()
    .trim()
    .min(1, 'Question cannot be empty')
    .max(2000, 'Question cannot exceed 2000 characters'),
  scope: chatScopeSchema.optional(),
});

export const listChatsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.enum(['updatedAt', 'createdAt', 'title']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});
