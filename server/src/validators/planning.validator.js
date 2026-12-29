import { z } from 'zod';
import {
  isoDateOrUtcDateTimeSchema,
  objectIdSchema,
} from './academic.validator.js';

export const REVISION_SOURCES = ['weak_topic', 'exam', 'unfinished', 'manual'];

export const attendanceCalculatorQuerySchema = z.object({
  target: z.coerce
    .number()
    .min(1, 'Target percentage must be at least 1')
    .max(100, 'Target percentage cannot exceed 100')
    .optional(),
});

export const generateRevisionPlanSchema = z.object({
  startDate: isoDateOrUtcDateTimeSchema.optional(),
  days: z.coerce.number().int().min(1).max(30).default(7),
  dailyHours: z.coerce.number().min(0.5).max(16).default(3),
  examIds: z.array(objectIdSchema).max(50).optional(),
});

export const revisionPlanItemSchema = z.object({
  date: isoDateOrUtcDateTimeSchema,
  subjectId: objectIdSchema.nullable().optional(),
  subjectName: z.string().trim().max(120).optional(),
  topic: z.string().trim().min(1, 'Topic is required').max(200),
  examId: objectIdSchema.nullable().optional(),
  durationMinutes: z.coerce.number().int().min(15).max(600),
  source: z.enum(REVISION_SOURCES).default('manual'),
});

export const saveRevisionPlanSchema = z
  .object({
    title: z.string().trim().min(1, 'Plan title is required').max(160),
    dailyHours: z.coerce.number().min(0.5).max(16),
    startDate: isoDateOrUtcDateTimeSchema,
    endDate: isoDateOrUtcDateTimeSchema,
    items: z
      .array(revisionPlanItemSchema)
      .min(1, 'Revision plan must contain at least one study item')
      .max(200),
  })
  .refine(
    (data) => {
      const start = new Date(data.startDate.length === 10 ? `${data.startDate}T00:00:00.000Z` : data.startDate);
      const end = new Date(data.endDate.length === 10 ? `${data.endDate}T00:00:00.000Z` : data.endDate);
      return end.getTime() >= start.getTime();
    },
    {
      path: ['endDate'],
      message: 'endDate must be on or after startDate',
    },
  );
