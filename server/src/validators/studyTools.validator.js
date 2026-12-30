import { z } from 'zod';

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

export const objectIdString = z.string().regex(objectIdRegex, 'Must be a valid 24-character hex ID');

export const uploadPastPaperBodySchema = z.object({
  subjectId: objectIdString.optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  examType: z.string().trim().max(80).optional().default(''),
});

export const analyzePastPapersBodySchema = z.object({
  paperIds: z
    .array(objectIdString)
    .min(1, 'Select at least 1 past paper to analyze')
    .max(10, 'Analyze at most 10 past papers at a time'),
  subjectId: objectIdString.optional(),
});

export const listPastPapersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  subjectId: objectIdString.optional(),
});

export const pastPaperAnalysisOutputSchema = z.object({
  repeatedQuestions: z
    .array(
      z.object({
        question: z.string().trim().min(1).max(800),
        occurrences: z
          .array(
            z.object({
              paperId: z.string().trim().min(1),
              paperName: z.string().trim().max(255).optional().default(''),
              page: z.coerce.number().int().min(1),
            }),
          )
          .min(1),
      }),
    )
    .default([]),
  importantTopics: z
    .array(
      z.object({
        topic: z.string().trim().min(1).max(200),
        frequency: z.coerce.number().int().min(1).max(100).default(1),
        papers: z
          .array(
            z.object({
              paperId: z.string().trim().min(1),
              paperName: z.string().trim().max(255).optional().default(''),
              page: z.coerce.number().int().min(1),
            }),
          )
          .min(1),
      }),
    )
    .default([]),
});

export const createMockTestBodySchema = z
  .object({
    title: z.string().trim().max(160).optional(),
    documentId: objectIdString.optional(),
    mcqSetId: objectIdString.optional(),
    questionCount: z.coerce.number().int().min(3).max(25).optional(),
    durationMinutes: z.coerce.number().int().min(5).max(180).default(15),
  })
  .refine((data) => Boolean(data.documentId || data.mcqSetId), {
    message: 'Provide either documentId or mcqSetId to start a mock test',
    path: ['documentId'],
  });

export const listMockTestsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(['in_progress', 'submitted']).optional(),
});

export const saveMockAnswersBodySchema = z.object({
  answers: z.array(z.number().int().min(-1).max(3)).min(1),
});

export const submitMockTestBodySchema = z.preprocess(
  (value) => value ?? {},
  z.object({
    answers: z.array(z.number().int().min(-1).max(3)).min(1).optional(),
  }),
);

export const exportFlashcardsQuerySchema = z.object({
  documentId: objectIdString.optional(),
});
