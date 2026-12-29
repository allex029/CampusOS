/**
 * Pure RFC 5545 iCalendar (.ics) generator for exams and pending assignments.
 * Uses CRLF line endings, UTC timestamps, escaped TEXT properties, stable UIDs,
 * and 75-octet line folding.
 */

const CRLF = '\r\n';
const MAX_LINE_OCTETS = 75;

export function escapeIcsText(value = '') {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

export function formatIcsUtc(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date passed to formatIcsUtc: ${String(dateInput)}`);
  }
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const h = String(date.getUTCHours()).padStart(2, '0');
  const min = String(date.getUTCMinutes()).padStart(2, '0');
  const s = String(date.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${h}${min}${s}Z`;
}

export function foldIcsLine(line = '') {
  const str = String(line);
  if (Buffer.byteLength(str, 'utf8') <= MAX_LINE_OCTETS) {
    return str;
  }

  const parts = [];
  let current = '';
  let currentBytes = 0;
  let limit = MAX_LINE_OCTETS;

  for (const ch of str) {
    const chBytes = Buffer.byteLength(ch, 'utf8');
    if (currentBytes + chBytes > limit && current.length > 0) {
      parts.push(current);
      current = ` ${ch}`;
      currentBytes = 1 + chBytes;
      limit = MAX_LINE_OCTETS;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    parts.push(current);
  }
  return parts.join(CRLF);
}

function getSubjectLabel(record) {
  if (record?.subjectId && typeof record.subjectId === 'object') {
    const code = record.subjectId.code || '';
    const name = record.subjectId.name || '';
    return [code, name].filter(Boolean).join(' - ');
  }
  return '';
}

function mapAssignmentPriority(priority) {
  if (priority === 'high') return 1;
  if (priority === 'medium') return 5;
  return 9;
}

export function buildCalendarIcs({ exams = [], assignments = [], now = new Date() } = {}) {
  const dtStamp = formatIcsUtc(now);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CampusOS//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:CampusOS Exams & Deadlines',
  ];

  for (const exam of exams) {
    if (!exam?.startsAt) continue;
    const start = new Date(exam.startsAt);
    if (Number.isNaN(start.getTime())) continue;
    const end = new Date(start.getTime() + 2 * 60 * 60 * 1000); // Default 2-hour exam block
    const id = String(exam.id ?? exam._id ?? '');
    const subjectLabel = getSubjectLabel(exam);
    const baseTitle = exam.title || (exam.subjectId?.name ? `${exam.subjectId.name} Exam` : 'Exam');
    const summary = subjectLabel && exam.title ? `${baseTitle} (${exam.subjectId.code || subjectLabel})` : baseTitle;
    const descriptionParts = ['CampusOS Exam'];
    if (subjectLabel) descriptionParts.push(`Subject: ${subjectLabel}`);
    if (exam.location) descriptionParts.push(`Location: ${exam.location}`);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:exam-${id}@campusos`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatIcsUtc(start)}`);
    lines.push(`DTEND:${formatIcsUtc(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descriptionParts.join('\n'))}`);
    if (exam.location) {
      lines.push(`LOCATION:${escapeIcsText(exam.location)}`);
    }
    lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');
  }

  for (const assignment of assignments) {
    if (!assignment?.dueAt) continue;
    const due = new Date(assignment.dueAt);
    if (Number.isNaN(due.getTime())) continue;
    const start = new Date(due.getTime() - 30 * 60 * 1000); // 30-min deadline marker
    const id = String(assignment.id ?? assignment._id ?? '');
    const subjectLabel = getSubjectLabel(assignment);
    const summary = `[Due] ${assignment.title || 'Assignment'}`;
    const descParts = [
      `CampusOS Assignment Deadline (${assignment.status || 'pending'})`,
      subjectLabel ? `Subject: ${subjectLabel}` : '',
      assignment.priority ? `Priority: ${assignment.priority}` : '',
      assignment.description ? `\n${assignment.description}` : '',
    ].filter(Boolean);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:assignment-${id}@campusos`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`DTSTART:${formatIcsUtc(start)}`);
    lines.push(`DTEND:${formatIcsUtc(due)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join('\n'))}`);
    lines.push(`PRIORITY:${mapAssignmentPriority(assignment.priority)}`);
    lines.push('STATUS:CONFIRMED');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldIcsLine).join(CRLF)}${CRLF}`;
}
