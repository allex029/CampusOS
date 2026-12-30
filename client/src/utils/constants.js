export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export const SUBJECT_COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#f43f5e',
  '#6366f1',
  '#ec4899',
];

export const PRIORITY_OPTIONS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export const ASSIGNMENT_STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
];

export const STUDY_STATUS_OPTIONS = [
  { value: 'planned', label: 'Planned' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
  { value: 'skipped', label: 'Skipped' },
];

export const ATTENDANCE_STATUS_OPTIONS = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'excused', label: 'Excused' },
];

export const NOTIFICATION_TYPE_META = {
  assignment_due_24h: { label: 'Assignment Due Soon', tone: 'blue' },
  assignment_due_2h: { label: 'Assignment Urgent', tone: 'amber' },
  exam_upcoming_24h: { label: 'Upcoming Exam', tone: 'purple' },
  exam_upcoming_2h: { label: 'Exam Very Soon', tone: 'rose' },
  study_session_soon: { label: 'Study Session', tone: 'emerald' },
  document_ready: { label: 'Notes Indexed', tone: 'emerald' },
  document_failed: { label: 'Indexing Failed', tone: 'rose' },
  summary_ready: { label: 'Summary Ready', tone: 'emerald' },
  summary_failed: { label: 'Summary Failed', tone: 'rose' },
  announcement: { label: 'Announcement', tone: 'purple' },
};
