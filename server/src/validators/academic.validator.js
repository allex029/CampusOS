import { z } from 'zod';

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

export const objectIdSchema = z
  .string()
  .regex(OBJECT_ID_REGEX, 'Must be a valid 24-character hex ObjectId');

export const isoUtcDateTimeSchema = z.iso
  .datetime({ message: 'Must be a valid ISO-8601 UTC timestamp (e.g. 2026-12-26T16:30:00.000Z)' })
  .refine((val) => !Number.isNaN(Date.parse(val)), { message: 'Invalid date value' });

export const isoDateOrUtcDateTimeSchema = z.union([
  z.iso
    .date({ message: 'Must be a valid ISO date (YYYY-MM-DD)' })
    .refine((val) => !Number.isNaN(Date.parse(`${val}T00:00:00.000Z`)), {
      message: 'Invalid calendar date',
    }),
  isoUtcDateTimeSchema,
]);

const hexColorSchema = z.string().regex(HEX_COLOR_REGEX, 'Color must be a #RRGGBB hex string');

const requireAtLeastOneField = (data) => Object.keys(data).length > 0;
const nonEmptyBodyMessage = { message: 'At least one field must be provided for update' };

const paginationFields = (allowedSortBy) => ({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.enum(allowedSortBy).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

// Sort whitelists
export const SUBJECT_SORT_FIELDS = ['name', 'code', 'createdAt', 'updatedAt'];
export const ASSIGNMENT_SORT_FIELDS = ['dueAt', 'priority', 'status', 'title', 'createdAt', 'updatedAt'];
export const EXAM_SORT_FIELDS = ['startsAt', 'title', 'createdAt', 'updatedAt'];
export const STUDY_SESSION_SORT_FIELDS = [
  'startsAt',
  'durationMinutes',
  'status',
  'title',
  'createdAt',
  'updatedAt',
];
export const ATTENDANCE_SORT_FIELDS = ['date', 'sessionNumber', 'status', 'createdAt', 'updatedAt'];

// Enums
export const ASSIGNMENT_PRIORITIES = ['low', 'medium', 'high'];
export const ASSIGNMENT_STATUSES = ['pending', 'in_progress', 'completed'];
export const STUDY_SESSION_STATUSES = ['planned', 'in_progress', 'completed', 'skipped'];
export const ATTENDANCE_STATUSES = ['present', 'absent', 'excused'];

// Subjects
export const listSubjectsQuerySchema = z.object({
  ...paginationFields(SUBJECT_SORT_FIELDS),
  q: z.string().trim().max(100).optional(),
});

export const createSubjectSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(100),
  code: z
    .string()
    .trim()
    .min(1, 'Subject code is required')
    .max(24)
    .transform((v) => v.toUpperCase()),
  color: hexColorSchema.optional(),
});

export const updateSubjectSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    code: z
      .string()
      .trim()
      .min(1)
      .max(24)
      .transform((v) => v.toUpperCase())
      .optional(),
    color: hexColorSchema.optional(),
  })
  .refine(requireAtLeastOneField, nonEmptyBodyMessage);

// Assignments
export const listAssignmentsQuerySchema = z.object({
  ...paginationFields(ASSIGNMENT_SORT_FIELDS),
  subjectId: objectIdSchema.optional(),
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
  priority: z.enum(ASSIGNMENT_PRIORITIES).optional(),
  from: isoDateOrUtcDateTimeSchema.optional(),
  to: isoDateOrUtcDateTimeSchema.optional(),
});

export const createAssignmentSchema = z.object({
  subjectId: objectIdSchema,
  title: z.string().trim().min(1, 'Title is required').max(160),
  description: z.string().max(4000).optional(),
  dueAt: isoUtcDateTimeSchema,
  priority: z.enum(ASSIGNMENT_PRIORITIES).optional(),
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
});

export const updateAssignmentSchema = z
  .object({
    subjectId: objectIdSchema.optional(),
    title: z.string().trim().min(1).max(160).optional(),
    description: z.string().max(4000).optional(),
    dueAt: isoUtcDateTimeSchema.optional(),
    priority: z.enum(ASSIGNMENT_PRIORITIES).optional(),
    status: z.enum(ASSIGNMENT_STATUSES).optional(),
  })
  .refine(requireAtLeastOneField, nonEmptyBodyMessage);

// Exams
export const listExamsQuerySchema = z.object({
  ...paginationFields(EXAM_SORT_FIELDS),
  subjectId: objectIdSchema.optional(),
  from: isoDateOrUtcDateTimeSchema.optional(),
  to: isoDateOrUtcDateTimeSchema.optional(),
});

export const createExamSchema = z.object({
  subjectId: objectIdSchema,
  title: z.string().trim().max(160).optional(),
  startsAt: isoUtcDateTimeSchema,
  location: z.string().trim().max(160).optional(),
});

export const updateExamSchema = z
  .object({
    subjectId: objectIdSchema.optional(),
    title: z.string().trim().max(160).optional(),
    startsAt: isoUtcDateTimeSchema.optional(),
    location: z.string().trim().max(160).optional(),
  })
  .refine(requireAtLeastOneField, nonEmptyBodyMessage);

// Study Sessions
export const listStudySessionsQuerySchema = z.object({
  ...paginationFields(STUDY_SESSION_SORT_FIELDS),
  subjectId: objectIdSchema.optional(),
  examId: objectIdSchema.optional(),
  status: z.enum(STUDY_SESSION_STATUSES).optional(),
  from: isoDateOrUtcDateTimeSchema.optional(),
  to: isoDateOrUtcDateTimeSchema.optional(),
});

export const createStudySessionSchema = z.object({
  subjectId: objectIdSchema,
  examId: objectIdSchema.nullable().optional(),
  title: z.string().trim().max(160).optional(),
  startsAt: isoUtcDateTimeSchema,
  durationMinutes: z.number().int().min(15).max(600),
  status: z.enum(STUDY_SESSION_STATUSES).optional(),
});

export const updateStudySessionSchema = z
  .object({
    subjectId: objectIdSchema.optional(),
    examId: objectIdSchema.nullable().optional(),
    title: z.string().trim().max(160).optional(),
    startsAt: isoUtcDateTimeSchema.optional(),
    durationMinutes: z.number().int().min(15).max(600).optional(),
    status: z.enum(STUDY_SESSION_STATUSES).optional(),
  })
  .refine(requireAtLeastOneField, nonEmptyBodyMessage);

// Attendance
export const listAttendanceQuerySchema = z.object({
  ...paginationFields(ATTENDANCE_SORT_FIELDS),
  subjectId: objectIdSchema.optional(),
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  from: isoDateOrUtcDateTimeSchema.optional(),
  to: isoDateOrUtcDateTimeSchema.optional(),
});

export const createAttendanceSchema = z.object({
  subjectId: objectIdSchema,
  date: isoDateOrUtcDateTimeSchema,
  sessionNumber: z.number().int().min(1).default(1),
  status: z.enum(ATTENDANCE_STATUSES),
});

export const updateAttendanceSchema = z
  .object({
    subjectId: objectIdSchema.optional(),
    date: isoDateOrUtcDateTimeSchema.optional(),
    sessionNumber: z.number().int().min(1).optional(),
    status: z.enum(ATTENDANCE_STATUSES).optional(),
  })
  .refine(requireAtLeastOneField, nonEmptyBodyMessage);

// Params
export const idParamSchema = z.object({
  id: objectIdSchema,
});
