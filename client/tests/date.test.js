import { describe, it, expect } from 'vitest';
import {
  formatCalendarDate,
  formatDateTime,
  formatTime,
  getUtcDateMidnightIso,
  isValidTimezone,
  toLocalDateTimeInput,
  toUtcIsoFromLocalInput,
} from '../src/utils/date.js';
import { formatBytes, formatDuration, formatPercentage } from '../src/utils/format.js';

describe('date & timezone utilities', () => {
  it('formats UTC ISO timestamp in different user timezones', () => {
    const iso = '2026-12-26T10:30:00.000Z';
    const ist = formatTime(iso, 'Asia/Kolkata', { hour12: false });
    const utc = formatTime(iso, 'UTC', { hour12: false });
    const ny = formatTime(iso, 'America/New_York', { hour12: false });

    expect(ist).toBe('16:00');
    expect(utc).toBe('10:30');
    expect(ny).toBe('05:30');
    expect(formatDateTime(iso, 'Asia/Kolkata')).toContain('2026');
  });

  it('round-trips local datetime input in user timezone to UTC ISO', () => {
    const utcIso = toUtcIsoFromLocalInput('2026-12-26T16:00', 'Asia/Kolkata');
    expect(utcIso).toBe('2026-12-26T10:30:00.000Z');
    expect(toLocalDateTimeInput(utcIso, 'Asia/Kolkata')).toBe('2026-12-26T16:00');

    const nyIso = toUtcIsoFromLocalInput('2026-12-26T05:30', 'America/New_York');
    expect(nyIso).toBe('2026-12-26T10:30:00.000Z');
    expect(toLocalDateTimeInput(nyIso, 'America/New_York')).toBe('2026-12-26T05:30');
  });

  it('normalizes date strings to UTC midnight without shifting', () => {
    expect(getUtcDateMidnightIso('2026-12-26')).toBe('2026-12-26T00:00:00.000Z');
    expect(formatCalendarDate('2026-12-26T00:00:00.000Z')).toBe('Dec 26, 2026');
  });

  it('validates timezones and handles invalid inputs gracefully', () => {
    expect(isValidTimezone('Asia/Kolkata')).toBe(true);
    expect(isValidTimezone('Invalid/Zone')).toBe(false);
    expect(formatDateTime(null, 'UTC')).toBe('—');
    expect(formatDateTime('not-a-date', 'UTC')).toBe('—');
  });

  it('formats percentages, bytes, and durations', () => {
    expect(formatPercentage(null)).toBe('—');
    expect(formatPercentage(undefined)).toBe('—');
    expect(formatPercentage(82.34)).toBe('82.3%');
    expect(formatPercentage(75)).toBe('75%');
    expect(formatBytes(1024 * 1024 * 2)).toBe('2.0 MB');
    expect(formatDuration(95)).toBe('1h 35m');
    expect(formatDuration(60)).toBe('1h');
  });
});
