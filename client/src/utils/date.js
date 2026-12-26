export const DEFAULT_TIMEZONE = 'Asia/Kolkata';

export const COMMON_TIMEZONES = [
  'Asia/Kolkata',
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function getAvailableTimezones() {
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      const supported = Intl.supportedValuesOf('timeZone');
      const set = new Set([...COMMON_TIMEZONES, ...supported]);
      return Array.from(set);
    }
  } catch {
    // Fallback to curated list when supportedValuesOf is unavailable
  }
  return COMMON_TIMEZONES;
}

export function isValidTimezone(tz) {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimezone(tz) {
  return isValidTimezone(tz) ? tz : DEFAULT_TIMEZONE;
}

function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(value, timezone = DEFAULT_TIMEZONE, options = {}) {
  const date = toDate(value);
  if (!date) return '—';
  const tz = resolveTimezone(timezone);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(date);
}

export function formatTime(value, timezone = DEFAULT_TIMEZONE, options = {}) {
  const date = toDate(value);
  if (!date) return '—';
  const tz = resolveTimezone(timezone);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    ...options,
  }).format(date);
}

export function formatDateTime(value, timezone = DEFAULT_TIMEZONE, options = {}) {
  const date = toDate(value);
  if (!date) return '—';
  const tz = resolveTimezone(timezone);
  return new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...options,
  }).format(date);
}

export function formatShortDate(value, timezone = DEFAULT_TIMEZONE) {
  return formatDate(value, timezone, { year: undefined, month: 'short', day: 'numeric' });
}

export function formatRelativeTime(value, now = new Date()) {
  const date = toDate(value);
  const ref = toDate(now) || new Date();
  if (!date) return '';
  const diffMs = date.getTime() - ref.getTime();
  const absMs = Math.abs(diffMs);
  const minutes = Math.round(absMs / 60000);
  const hours = Math.round(absMs / 3600000);
  const days = Math.round(absMs / 86400000);

  if (absMs < 60000) return 'Now';
  if (diffMs < 0) {
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  }
  if (minutes < 60) return `In ${minutes}m`;
  if (hours < 24) return `In ${hours}h`;
  return `In ${days}d`;
}

function getDatePartsInTz(date, timezone) {
  const tz = resolveTimezone(timezone);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  return map;
}

/**
 * Formats a UTC ISO timestamp as `YYYY-MM-DDTHH:mm` in the user's timezone
 * for use inside `<input type="datetime-local">`.
 */
export function toLocalDateTimeInput(value, timezone = DEFAULT_TIMEZONE) {
  const date = toDate(value);
  if (!date) return '';
  const p = getDatePartsInTz(date, timezone);
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * Converts a `YYYY-MM-DDTHH:mm` string interpreted in `timezone` into a UTC ISO-8601 string.
 */
export function toUtcIsoFromLocalInput(localValue, timezone = DEFAULT_TIMEZONE) {
  if (!localValue || typeof localValue !== 'string') return '';
  const match = localValue.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return '';
  const [, y, m, d, hh, mm] = match;
  const targetAsUtc = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), 0, 0);
  const tz = resolveTimezone(timezone);

  // Two-pass offset correction handles DST boundaries cleanly.
  let guess = new Date(targetAsUtc);
  for (let i = 0; i < 2; i += 1) {
    const parts = getDatePartsInTz(guess, tz);
    const renderedAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second || 0,
      0,
    );
    const offsetMs = renderedAsUtc - guess.getTime();
    guess = new Date(targetAsUtc - offsetMs);
  }

  return guess.toISOString();
}

/**
 * Returns today's date as `YYYY-MM-DD` in the user's timezone.
 */
export function getTodayDateInput(timezone = DEFAULT_TIMEZONE, now = new Date()) {
  const ref = toDate(now) || new Date();
  const p = getDatePartsInTz(ref, timezone);
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/**
 * Normalizes a `YYYY-MM-DD` date string to UTC midnight ISO-8601 string
 * matching the AttendanceRecord contract (`00:00:00.000Z`).
 */
export function getUtcDateMidnightIso(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  return `${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z`;
}

/**
 * Extracts `YYYY-MM-DD` from a UTC midnight ISO date string without shifting by timezone.
 */
export function formatCalendarDate(value) {
  if (!value) return '—';
  const str = typeof value === 'string' ? value : value.toISOString();
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return formatDate(value, 'UTC');
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(d);
}
