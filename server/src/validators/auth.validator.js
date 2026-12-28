import { z } from 'zod';

const SUPPORTED_TIMEZONES = new Set(Intl.supportedValuesOf('timeZone'));
SUPPORTED_TIMEZONES.add('UTC');
SUPPORTED_TIMEZONES.add('Etc/UTC');
// Node's ICU lists Asia/Calcutta in supportedValuesOf; Asia/Kolkata is its canonical IANA alias.
SUPPORTED_TIMEZONES.add('Asia/Kolkata');

const IANA_AREA_LOCATION_RE = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/;

export function isValidTimeZone(tz) {
  if (typeof tz !== 'string') return false;
  const trimmed = tz.trim();
  if (!trimmed) return false;
  if (SUPPORTED_TIMEZONES.has(trimmed)) return true;
  if (!IANA_AREA_LOCATION_RE.test(trimmed)) return false;
  try {
    const resolved = new Intl.DateTimeFormat('en-US', { timeZone: trimmed }).resolvedOptions()
      .timeZone;
    return SUPPORTED_TIMEZONES.has(resolved);
  } catch {
    return false;
  }
}

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Name cannot be empty')
      .max(120, 'Name must be at most 120 characters')
      .optional(),
    course: z.string().trim().max(120, 'Course must be at most 120 characters').optional(),
    semester: z.string().trim().max(40, 'Semester must be at most 40 characters').optional(),
    timezone: z
      .string()
      .trim()
      .refine(isValidTimeZone, { message: 'Must be a valid IANA timezone identifier' })
      .optional(),
    attendanceThreshold: z
      .number()
      .finite('Attendance threshold must be a finite number')
      .min(1, 'Attendance threshold must be at least 1')
      .max(100, 'Attendance threshold must be at most 100')
      .optional(),
    useGeneralFallback: z.boolean().optional(),
  })
  .strict();
