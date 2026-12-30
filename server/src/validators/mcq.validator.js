import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
export const objectIdSchema = z.string().regex(objectIdRegex, 'Must be a valid 24-character hex ID');

export const generateMcqBodySchema = z.object({
  documentId: objectIdSchema,
  count: z.coerce.number().int().min(3).max(15).default(5),
});

export const listMcqsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.enum(['createdAt', 'title']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  documentId: objectIdSchema.optional(),
});

export const scoreMcqBodySchema = z.object({
  answers: z
    .array(z.number().int().min(-1).max(3))
    .min(1, 'Answers array cannot be empty')
    .max(15, 'Answers array cannot exceed 15 items'),
});

export const mcqQuestionLlmSchema = z.object({
  question: z.string().trim().min(1, 'Question text is required').max(500),
  options: z
    .array(z.string().trim().min(1, 'Option text cannot be empty').max(300))
    .length(4, 'Each question must have exactly 4 options'),
  correctIndex: z.coerce.number().int().min(0).max(3),
  explanation: z.string().trim().max(800).optional().default(''),
  page: z.coerce.number().int().min(1),
});

export const mcqGenerationOutputSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  questions: z.array(mcqQuestionLlmSchema).min(1, 'At least one question is required').max(25),
});
