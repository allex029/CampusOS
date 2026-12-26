import { z } from 'zod';
import { FLASHCARD_CONFIDENCE_VALUES } from '../models/Flashcard.js';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
export const objectIdSchema = z
  .string()
  .regex(objectIdRegex, 'Must be a valid 24-character hex ID');

const booleanQuerySchema = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (typeof val === 'boolean') return val;
    return val === 'true' || val === '1';
  });

export const generateFlashcardsBodySchema = z.object({
  documentId: objectIdSchema,
  count: z.coerce.number().int().min(3).max(20).default(8),
});

export const listFlashcardsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.enum(['createdAt', 'nextReviewAt', 'lastReviewedAt', 'reviewCount', 'page']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  documentId: objectIdSchema.optional(),
  dueOnly: booleanQuerySchema,
});

export const reviewFlashcardBodySchema = z.object({
  confidence: z.enum(FLASHCARD_CONFIDENCE_VALUES),
});

export const llmFlashcardItemSchema = z.object({
  front: z.string().trim().min(1, 'Flashcard front cannot be empty').max(400),
  back: z.string().trim().min(1, 'Flashcard back cannot be empty').max(1200),
  page: z.coerce.number().int().min(1),
});

export const llmFlashcardsResponseSchema = z.object({
  flashcards: z.array(llmFlashcardItemSchema).min(1).max(20),
});
