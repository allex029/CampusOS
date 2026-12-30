import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  ClipboardCheck,
  Clock,
  Download,
  MapPin,
  Search,
  Timer,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useDashboardQuery } from '../hooks/useAcademic.js';
import { formatDateTime, formatRelativeTime, formatTime } from '../utils/date.js';
import { formatDuration, formatPercentage } from '../utils/format.js';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';
import {
  CALM,
  CorbelCount,
  CorbelEqualiser,
  CorbelGauge,
  CorbelInfoDot,
  CorbelKpiTile,
  CorbelLand,
  CorbelMiniBars,
  CorbelMiniRing,
  CorbelSegmented,
  CorbelSheet,
  CorbelSpark,
  EXPO,
  fillY,
} from '../components/ui/corbel.jsx';

const SCOPES = [
  { id: 'all', label: 'Overview' },
  { id: 'academics', label: 'Academics' },
  { id: 'study', label: 'Study' },
];

const QUEUE_TABS = [
  { id: 'all', label: 'All' },
  { id: 'assignment', label: 'Assignments' },
  { id: 'exam', label: 'Exams' },
  { id: 'session', label: 'Sessions' },
];

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAYPARTS = ['12 AM – 8 AM', '8 AM – 12 PM', '12 PM – 4 PM', '4 PM – 12 AM'];
const DAYPART_SHORT = ['12–8a', '8a–12p', '12–4p', '4p–12a'];
const DAILY_STUDY_TARGET = 180;

function resolveSubject(item) {
  if (item?.subject && typeof item.subject === 'object') return item.subject;
  if (item?.subjectId && typeof item.subjectId === 'object') return item.subjectId;
  return null;
}

function priorityTone(priority) {
  if (priority === 'high') return 'rose';
  if (priority === 'medium') return 'amber';
  return 'slate';
}

function statusTone(status) {
  if (status === 'completed') return 'emerald';
  if (status === 'in_progress') return 'blue';
  if (status === 'skipped') return 'slate';
  return 'purple';
}

function statusDotColor(kind, status) {
  if (kind === 'exam') return 'var(--cb-c4)';
  if (status === 'completed') return 'var(--cb-up)';
  if (status === 'in_progress') return 'var(--cb-primary)';
  if (status === 'high') return 'var(--cb-down)';
  if (status === 'medium') return 'var(--cb-warn)';
  return 'var(--cb-sea)';
}

function getWeekdayAndDaypart(iso, timezone) {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(dt);
    const weekday = parts.find((p) => p.type === 'weekday')?.value;
    let hour = Number.parseInt(parts.find((p) => p.type === 'hour')?.value ?? '0', 10);
    if (hour === 24) hour = 0;
    const dayIndex = DAYS.indexOf(weekday);
    if (dayIndex < 0) return null;
    const row = hour < 8 ? 0 : hour < 12 ? 1 : hour < 16 ? 2 : 3;
    return { row, col: dayIndex };
  } catch {
    return null;
  }
}

function buildHeatmap(items, timezone) {
  const grid = Array.from({ length: 4 }, () => Array(7).fill(0));
  for (const item of items) {
    const slot = getWeekdayAndDaypart(item.when, timezone);
    if (slot) {
      grid[slot.row][slot.col] += item.weight || 1;
    }
  }
  return grid;
}

function computeAcademicScore({
  overallPct,
  threshold,
  pendingCount,
  overdueCount,
  todayStudyMinutes,
  documentCount,
}) {
  const attScore =
    overallPct === null || overallPct === undefined
      ? 68
      : Math.min(100, (overallPct / Math.max(1, threshold)) * 88);
  const taskScore = Math.max(15, 100 - pendingCount * 8 - overdueCount * 15);
  const studyScore = Math.min(100, 35 + (todayStudyMinutes / DAILY_STUDY_TARGET) * 65);
  const notesBonus = Math.min(10, documentCount * 2);
  const raw = attScore * 0.45 + taskScore * 0.3 + studyScore * 0.25 + notesBonus * 0.5;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function CorbelAttendanceBars({ subjects, threshold, overallPct, belowThresholdSubjects }) {
  const reduce = useReducedMotion();
  const [selected, setSelected] = useState(0);
  const hasSubjects = subjects.length > 0;
  const activeIdx = Math.min(Math.max(0, selected), Math.max(0, subjects.length - 1));
  const active = subjects[activeIdx] || null;

  const avgValue =
    overallPct !== null && overallPct !== undefined
      ? overallPct
      : subjects.length > 0
        ? subjects.reduce((sum, s) => sum + (s.percentage ?? 0), 0) /
          Math.max(1, subjects.filter((s) => s.percentage !== null && s.percentage !== undefined).length)
        : 0;

  return (
    <div className="flex flex-col gap-3">
      <header className="flex min-h-8 flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
            Attendance by Subject{' '}
            <CorbelInfoDot text="Live attendance rate per subject. Dashed line marks your warning threshold." />
          </h2>
          <span className="cb-faint text-[12.5px]">
            Overall: {formatPercentage(overallPct)} · Threshold: {threshold}%
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {belowThresholdSubjects.length > 0 ? (
            <Badge tone="amber">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {belowThresholdSubjects.length} below {threshold}%
            </Badge>
          ) : null}
          <Link
            to="/attendance"
            className="text-xs font-semibold text-[var(--cb-primary-ink)] hover:underline"
          >
            Manage
          </Link>
        </div>
      </header>

      {!hasSubjects ? (
        <div className="cb-well rounded-[18px] px-4 py-12 text-center">
          <p className="text-sm font-semibold text-[var(--cb-text)]">No attendance data yet</p>
          <p className="cb-faint mt-1 text-xs">
            Add subjects and mark classes in Attendance to populate the chart.
          </p>
        </div>
      ) : (
        <div className="relative pb-7 pt-2">
          <div className="relative h-[228px]">
            {/* Y-axis dashed grid */}
            <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
              {[100, 75, 50, 25, 0].map((tick, idx) => (
                <div key={tick} className="relative h-0 pl-11">
                  <motion.i
                    className="block origin-left border-t border-dashed border-[var(--cb-line-2)]"
                    initial={reduce ? { scaleX: 1 } : { scaleX: 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: 0.75, ease: EXPO, delay: 0.1 + idx * 0.05 }}
                  />
                  <span className="cb-faint absolute -top-2 left-0 w-9 text-right text-[11px]">
                    {tick}%
                  </span>
                </div>
              ))}
            </div>

            {/* Threshold line */}
            <div
              className="pointer-events-none absolute left-11 right-0 z-[2] h-0 border-t-[1.5px] border-dashed border-[var(--cb-c4)]"
              style={{ top: `${Math.max(0, Math.min(100, 100 - threshold))}%` }}
              aria-hidden="true"
            >
              <span className="absolute -top-[21px] right-0 rounded-md bg-[var(--cb-sea-soft)] px-[7px] py-px text-[11px] font-semibold text-[var(--cb-sea)]">
                target {threshold}%
              </span>
            </div>

            {/* Subject columns */}
            <div
              role="group"
              aria-label="Subject attendance bars"
              className="absolute inset-y-0 left-11 right-0 grid gap-2"
              style={{ gridTemplateColumns: `repeat(${subjects.length}, minmax(0, 1fr))` }}
            >
              {subjects.map((subj, idx) => {
                const value = subj.percentage ?? 0;
                const isSelected = idx === activeIdx;
                return (
                  <button
                    key={subj.subjectId || subj.code}
                    type="button"
                    onPointerEnter={() => setSelected(idx)}
                    onFocus={() => setSelected(idx)}
                    onClick={() => setSelected(idx)}
                    aria-label={`${subj.code} ${subj.name}: ${formatPercentage(subj.percentage)}`}
                    className="group relative flex h-full cursor-pointer justify-center rounded-[12px]"
                  >
                    <span className="relative h-full w-[min(36px,72%)] overflow-hidden rounded-full">
                      <motion.span
                        className={`absolute inset-0 rounded-full ${
                          isSelected ? 'cb-lens' : 'cb-hatch'
                        }`}
                        initial={reduce ? { y: `${fillY(value, 100)}%` } : { y: '100%' }}
                        animate={{ y: `${subj.percentage === null ? 96 : fillY(value, 100)}%` }}
                        transition={{ duration: 0.75, ease: EXPO, delay: 0.06 + idx * 0.04 }}
                      >
                        {isSelected ? (
                          <span className="absolute left-1/2 top-[7px] -ml-[5px] h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_0_4px_rgba(255,255,255,.3)]" />
                        ) : null}
                      </motion.span>
                    </span>
                    <span
                      className={`absolute -bottom-[24px] max-w-full truncate text-[11px] transition-colors ${
                        isSelected ? 'font-semibold text-[var(--cb-text)]' : 'cb-faint'
                      }`}
                    >
                      {subj.code}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {active ? (
            <div className="cb-well mt-8 flex flex-wrap items-center justify-between gap-3 rounded-[14px] px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <SubjectChip code={active.code} name={active.name} color={active.color} />
                <span className="font-semibold text-[var(--cb-text)]">
                  {formatPercentage(active.percentage)}
                </span>
                <span className="cb-muted">
                  ({active.present ?? 0} present · {active.absent ?? 0} absent ·{' '}
                  {active.excused ?? 0} excused)
                </span>
              </div>
              <span className="cb-faint">
                {active.belowThreshold && active.classesNeeded > 0
                  ? `Attend next ${active.classesNeeded} class${active.classesNeeded === 1 ? '' : 'es'} to hit ${threshold}%`
                  : `Avg across subjects: ${Math.round(avgValue)}%`}
              </span>
            </div>
          ) : null}
        </div>
      )}

      {belowThresholdSubjects.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {belowThresholdSubjects.map((s) => (
            <Badge key={s.subjectId || s.code} tone="amber">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {s.code}: {formatPercentage(s.percentage)}
              {s.classesNeeded > 0 ? ` (attend ${s.classesNeeded})` : ''}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CorbelActivityHeatmap({ grid }) {
  const [hot, setHot] = useState(null);
  const max = Math.max(0, ...grid.flat());
  const level = (v) => (v <= 0 || max <= 0 ? 0 : Math.max(1, Math.ceil((v / max) * 4)));

  return (
    <div className="relative">
      <header className="mb-3.5 flex min-h-8 items-center gap-2.5">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          Activity by time{' '}
          <CorbelInfoDot text="Scheduled study sessions, upcoming exams, and pending due dates grouped by weekday and time of day." />
        </h2>
        <div className="cb-faint ml-auto flex items-center gap-1 text-[11px]" aria-hidden="true">
          <span className="mx-1">0</span>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <i
              key={lvl}
              className={`h-3.5 w-3.5 rounded ${lvl >= 3 ? 'max-sm:hidden' : ''}`}
              style={{ background: `var(--cb-heat-${lvl})` }}
            />
          ))}
          <span className="mx-1">{max > 0 ? max : 4}</span>
        </div>
      </header>
      <div
        className="grid grid-cols-[98px_repeat(7,minmax(0,1fr))] items-center gap-[7px] max-md:grid-cols-[50px_repeat(7,minmax(0,1fr))] max-md:gap-[5px]"
        onPointerLeave={() => setHot(null)}
      >
        <span />
        {DAYS.map((day) => (
          <span key={day} className="cb-faint text-center text-[11px]">
            {day}
          </span>
        ))}
        {grid.map((row, r) => (
          <div key={r} className="contents">
            <span className="cb-faint whitespace-nowrap text-[11px]">
              <span className="max-md:hidden">{DAYPARTS[r]}</span>
              <span className="md:hidden">{DAYPART_SHORT[r]}</span>
            </span>
            {row.map((val, c) => {
              const isHot = hot && hot.r === r && hot.c === c;
              return (
                <span
                  key={c}
                  className="h-8 max-md:h-[26px]"
                  onPointerEnter={() => setHot({ r, c, val })}
                >
                  <motion.i
                    className="block h-full rounded-[10px] max-md:rounded-[7px]"
                    style={{
                      background: `var(--cb-heat-${level(val)})`,
                      boxShadow: isHot
                        ? '0 0 0 2px var(--cb-surface), 0 0 0 3.5px var(--cb-primary)'
                        : undefined,
                      transition: 'background-color .3s, box-shadow .18s',
                    }}
                    initial={{ scale: 0.72, opacity: 0.45 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.45, ease: CALM, delay: (r * 7 + c) * 0.012 }}
                  />
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <div className="mt-3 flex min-h-5 items-center justify-between text-xs">
        <span className="cb-faint">
          {hot
            ? `${DAYS[hot.c]}, ${DAYPARTS[hot.r]} · ${hot.val} scheduled item${hot.val === 1 ? '' : 's'}`
            : max === 0
              ? 'No scheduled items in this view yet.'
              : 'Hover a cell to inspect activity load.'}
        </span>
      </div>
    </div>
  );
}

const DONUT_GAP = 1.4;

function CorbelWorkloadDonut({ title, parts }) {
  const [focus, setFocus] = useState(-1);
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const safeTotal = total || 1;
  let acc = 0;
  const segs = parts.map((p) => {
    const start = acc;
    const len = total > 0 ? (p.value / safeTotal) * 100 : 100 / Math.max(1, parts.length);
    acc += len;
    return { start, len };
  });
  const bigIdx = parts.reduce((best, p, i) => (p.value > (parts[best]?.value ?? 0) ? i : best), 0);
  const activeIdx = focus < 0 ? bigIdx : focus;
  const active = parts[activeIdx] || { label: 'Items', value: 0 };

  return (
    <>
      <header className="mb-3.5 flex min-h-8 items-center">
        <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
          {title} <CorbelInfoDot text="Distribution of active academic items across CampusOS." />
        </h2>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_164px] items-center gap-4 max-sm:grid-cols-1">
        <div className="min-w-0">
          <p className="text-[26px] font-semibold leading-[1.1] tracking-[-0.025em]">
            <CorbelCount value={total} format={(n) => String(Math.round(n))} duration={0.9} />
          </p>
          <p className="cb-faint mt-1 text-[12.5px]">tracked items</p>
          <ul className="m-0 mt-3.5 grid list-none gap-0.5 p-0">
            {parts.map((part, i) => (
              <li key={part.label}>
                <button
                  type="button"
                  aria-pressed={focus === i}
                  onPointerEnter={() => setFocus(i)}
                  onPointerLeave={() => setFocus(-1)}
                  onFocus={() => setFocus(i)}
                  onBlur={() => setFocus(-1)}
                  onClick={() => setFocus((prev) => (prev === i ? -1 : i))}
                  className={`-ml-2 flex w-full cursor-pointer items-center gap-2.5 rounded-[9px] px-2 py-1.5 transition-[background-color,opacity] duration-200 hover:bg-[var(--cb-well)] ${
                    focus >= 0 && focus !== i ? 'opacity-40' : ''
                  }`}
                >
                  <i
                    className="h-2.5 w-2.5 flex-none rounded-[3px]"
                    style={{ background: `var(--cb-c${(i % 4) + 1})` }}
                  />
                  <span className="cb-muted flex-1 truncate text-left text-[12.5px]">
                    {part.label}
                  </span>
                  <b className="text-[12.5px] font-semibold">{part.value}</b>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative aspect-square w-[164px] max-sm:row-start-1 max-sm:w-40 max-sm:justify-self-center">
          <svg viewBox="0 0 160 160" className="block h-full w-full overflow-visible">
            <circle cx="80" cy="80" r="62" fill="none" stroke="var(--cb-well)" strokeWidth={20} />
            {total > 0
              ? segs.map((s, i) => (
                  <motion.circle
                    key={parts[i].label}
                    cx="80"
                    cy="80"
                    r="62"
                    fill="none"
                    strokeWidth={20}
                    stroke={`var(--cb-c${(i % 4) + 1})`}
                    className="cursor-pointer"
                    onPointerEnter={() => setFocus(i)}
                    onPointerLeave={() => setFocus(-1)}
                    initial={{ pathLength: 0, rotate: -90 }}
                    animate={{
                      pathLength: Math.max(0, s.len - DONUT_GAP) / 100,
                      rotate: -90 + (s.start + DONUT_GAP / 2) * 3.6,
                      opacity: focus < 0 || focus === i ? 1 : 0.32,
                      scale: focus === i ? 1.05 : 1,
                    }}
                    transition={{
                      pathLength: { duration: 0.9, ease: EXPO, delay: 0.12 + i * 0.08 },
                      rotate: { duration: 0.9, ease: EXPO, delay: 0.12 + i * 0.08 },
                      default: { duration: 0.3, ease: CALM },
                    }}
                    style={{ originX: '50%', originY: '50%' }}
                  />
                ))
              : null}
          </svg>
          <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
            <b className="text-[24px] font-semibold leading-[1.1] tracking-[-0.03em]">
              {total > 0 ? `${Math.round((active.value / safeTotal) * 100)}%` : '0%'}
            </b>
            <small className="cb-faint max-w-[90px] truncate text-xs">{active.label}</small>
          </div>
        </div>
      </div>
    </>
  );
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { timezone, attendanceThreshold } = useAuth();
  const { data: dashboard, isLoading, error, refetch } = useDashboardQuery();

  const [scope, setScope] = useState('all');
  const [queueTab, setQueueTab] = useState('all');
  const [search, setSearch] = useState('');
  const [exported, setExported] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);

  const pendingAssignments = dashboard?.pendingAssignments || [];
  const upcomingExams = dashboard?.upcomingExams || [];
  const todayStudySessions = dashboard?.todayStudySessions || [];
  const unreadNotifications = dashboard?.unreadNotifications ?? 0;
  const stats = dashboard?.stats || {};
  const attendanceSummary = dashboard?.attendanceSummary || {
    threshold: attendanceThreshold,
    overall: { percentage: null, belowThreshold: false },
    subjects: [],
  };
  const subjects = attendanceSummary.subjects || [];
  const threshold = attendanceSummary.threshold ?? attendanceThreshold;
  const overallPct = attendanceSummary.overall?.percentage ?? null;
  const belowThresholdSubjects = subjects.filter((s) => s.belowThreshold);

  const overdueCount = useMemo(
    () => pendingAssignments.filter((a) => new Date(a.dueAt).getTime() < Date.now()).length,
    [pendingAssignments],
  );

  const academicScore = useMemo(
    () =>
      computeAcademicScore({
        overallPct,
        threshold,
        pendingCount: stats.pendingCount ?? pendingAssignments.length,
        overdueCount,
        todayStudyMinutes: stats.todayStudyMinutes ?? 0,
        documentCount: stats.documentCount ?? 0,
      }),
    [
      overallPct,
      threshold,
      stats.pendingCount,
      stats.todayStudyMinutes,
      stats.documentCount,
      pendingAssignments.length,
      overdueCount,
    ],
  );

  const scoreNote = useMemo(() => {
    if (belowThresholdSubjects.length > 0) {
      return [
        `${belowThresholdSubjects.length} subject${belowThresholdSubjects.length === 1 ? '' : 's'} need attention`,
        `Attendance dropped below ${threshold}%. Open Exam Planner to schedule catch-up blocks.`,
      ];
    }
    if (overdueCount > 0) {
      return [
        `${overdueCount} overdue assignment${overdueCount === 1 ? '' : 's'}`,
        'Clear overdue items first to keep your semester score strong.',
      ];
    }
    if (overallPct === null && pendingAssignments.length === 0 && todayStudySessions.length === 0) {
      return [
        'Ready for a fresh start',
        'Add subjects, assignments, or lecture PDFs to activate live insights.',
      ];
    }
    return [
      'On track this week',
      'Attendance and workload are balanced against your targets.',
    ];
  }, [
    belowThresholdSubjects.length,
    threshold,
    overdueCount,
    overallPct,
    pendingAssignments.length,
    todayStudySessions.length,
  ]);

  const heatmapGrid = useMemo(() => {
    const items = [];
    if (scope === 'all' || scope === 'study') {
      for (const s of todayStudySessions) {
        items.push({ when: s.startsAt, weight: Math.max(1, Math.round((s.durationMinutes || 45) / 45)) });
      }
    }
    if (scope === 'all' || scope === 'academics') {
      for (const a of pendingAssignments) {
        items.push({ when: a.dueAt, weight: 1 });
      }
      for (const e of upcomingExams) {
        items.push({ when: e.startsAt, weight: 2 });
      }
    }
    return buildHeatmap(items, timezone);
  }, [scope, todayStudySessions, pendingAssignments, upcomingExams, timezone]);

  const donutParts = useMemo(() => {
    if (scope === 'academics') {
      const present = subjects.reduce((s, x) => s + (x.present ?? 0), 0);
      const absent = subjects.reduce((s, x) => s + (x.absent ?? 0), 0);
      const excused = subjects.reduce((s, x) => s + (x.excused ?? 0), 0);
      return [
        { label: 'Present', value: present },
        { label: 'Absent', value: absent },
        { label: 'Excused', value: excused },
      ];
    }
    return [
      { label: 'Assignments', value: stats.pendingCount ?? pendingAssignments.length },
      { label: 'Exams', value: stats.upcomingExamCount ?? upcomingExams.length },
      { label: 'Study Sessions', value: todayStudySessions.length },
      { label: 'Indexed Notes', value: stats.documentCount ?? 0 },
    ];
  }, [
    scope,
    subjects,
    stats.pendingCount,
    stats.upcomingExamCount,
    stats.documentCount,
    pendingAssignments.length,
    upcomingExams.length,
    todayStudySessions.length,
  ]);

  const queueItems = useMemo(() => {
    const list = [
      ...pendingAssignments.map((a) => ({
        id: `a-${a.id}`,
        kind: 'assignment',
        kindLabel: 'Assignment',
        title: a.title,
        subject: resolveSubject(a),
        when: a.dueAt,
        meta: a.priority || 'medium',
        route: '/assignments',
        raw: a,
      })),
      ...upcomingExams.map((e) => ({
        id: `e-${e.id}`,
        kind: 'exam',
        kindLabel: 'Exam',
        title: e.title || resolveSubject(e)?.name || 'Exam',
        subject: resolveSubject(e),
        when: e.startsAt,
        meta: e.location || 'Scheduled',
        route: '/exams',
        raw: e,
      })),
      ...todayStudySessions.map((s) => ({
        id: `s-${s.id}`,
        kind: 'session',
        kindLabel: 'Study',
        title: s.title || resolveSubject(s)?.name || 'Study Session',
        subject: resolveSubject(s),
        when: s.startsAt,
        meta: s.status?.replace('_', ' ') || 'planned',
        route: '/study-planner',
        raw: s,
      })),
    ];
    return list.sort((x, y) => new Date(x.when).getTime() - new Date(y.when).getTime());
  }, [pendingAssignments, upcomingExams, todayStudySessions]);

  const queueCounts = useMemo(
    () => ({
      all: queueItems.length,
      assignment: pendingAssignments.length,
      exam: upcomingExams.length,
      session: todayStudySessions.length,
    }),
    [queueItems.length, pendingAssignments.length, upcomingExams.length, todayStudySessions.length],
  );

  const filteredQueue = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return queueItems.filter((item) => {
      if (queueTab !== 'all' && item.kind !== queueTab) return false;
      if (!needle) return true;
      return `${item.title} ${item.kindLabel} ${item.subject?.code || ''} ${item.subject?.name || ''} ${item.meta}`
        .toLowerCase()
        .includes(needle);
    });
  }, [queueItems, queueTab, search]);

  const handleExport = () => {
    const rows = [
      ['CampusOS Dashboard Export', new Date().toISOString()],
      [],
      ['Metric', 'Value'],
      ['Pending Assignments', stats.pendingCount ?? pendingAssignments.length],
      ['Upcoming Exams', stats.upcomingExamCount ?? upcomingExams.length],
      ['Study Minutes Today', stats.todayStudyMinutes ?? 0],
      ['Indexed Notes', stats.documentCount ?? 0],
      ['Overall Attendance', formatPercentage(overallPct)],
      ['Academic Score', academicScore],
      [],
      ['Subject', 'Code', 'Attendance %', 'Present', 'Absent', 'Excused'],
      ...subjects.map((s) => [
        s.name,
        s.code,
        s.percentage ?? 'N/A',
        s.present ?? 0,
        s.absent ?? 0,
        s.excused ?? 0,
      ]),
    ];
    const csv = rows
      .map((row) =>
        row
          .map((cell) =>
            /[",\n]/.test(String(cell))
              ? `"${String(cell).replace(/"/g, '""')}"`
              : String(cell),
          )
          .join(','),
      )
      .join('\n');
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'campusos-dashboard.csv';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // Ignore download restrictions in headless environments
    }
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
    toast.success('Exported campusos-dashboard.csv');
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              role="status"
              aria-label="Loading metric"
              className="cb-pane h-[142px] animate-pulse"
            />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <LoadingSkeleton rows={4} className="lg:col-span-4" />
          <LoadingSkeleton rows={4} className="lg:col-span-8" />
        </div>
      </div>
    );
  }

  if (error) {
    return <ErrorState title="Could not load dashboard" error={error} onRetry={refetch} />;
  }

  const subjectSpark =
    subjects.length > 0 ? subjects.map((s) => s.percentage ?? 0) : [0, 0, 0, 0, 0];
  const miniBarsData = [
    overdueCount,
    Math.max(0, pendingAssignments.length - overdueCount),
    upcomingExams.length,
  ];
  const eqValues =
    subjects.length > 0
      ? subjects.slice(0, 8).map((s) => Math.max(0.15, (s.percentage ?? 40) / 100))
      : [0.25, 0.4, 0.35, 0.55, 0.48, 0.65, 0.58, 0.72];

  const todayLabel = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: timezone,
  }).format(new Date());

  return (
    <div className="flex flex-col gap-4">
      {/* Unread notification banner */}
      {unreadNotifications > 0 ? (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="cb-pane flex flex-wrap items-center justify-between gap-3 px-4 py-3"
        >
          <div className="flex items-center gap-2.5 text-sm text-[var(--cb-text)]">
            <span className="cb-well grid h-7 w-7 place-items-center rounded-full text-[var(--cb-primary)]">
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>
              You have <strong>{unreadNotifications}</strong> unread{' '}
              {unreadNotifications === 1 ? 'notification' : 'notifications'}.
            </span>
          </div>
          <Link
            to="/notifications"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--cb-primary-ink)] hover:underline"
          >
            View notifications
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </motion.div>
      ) : null}

      {/* Top Controls Row (Corbel Segmented + Date + Actions) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="max-sm:flex-1 max-sm:[&>div]:w-full">
          <CorbelSegmented
            tabs
            label="Dashboard focus"
            items={SCOPES}
            value={scope}
            onChange={setScope}
          />
        </div>
        <p className="cb-faint flex items-center gap-1.5 text-[12.5px] max-md:hidden">
          <Clock size={15} aria-hidden="true" />
          {todayLabel} · {timezone}
        </p>
        <div className="flex gap-2 max-sm:w-full">
          <button
            type="button"
            className="cb-btn max-sm:flex-1"
            onClick={() => navigate('/assignments')}
          >
            <ClipboardCheck size={15} aria-hidden="true" />
            Assignments
          </button>
          <button
            type="button"
            className="cb-btn cb-btn-ink max-sm:flex-1"
            onClick={handleExport}
          >
            {exported ? (
              <Check size={15} aria-hidden="true" />
            ) : (
              <Download size={15} aria-hidden="true" />
            )}
            Export
          </button>
        </div>
      </div>

      {/* Main Bento Grid */}
      <div className="grid grid-cols-12 gap-4 max-sm:gap-3">
        {/* 4 Solid Corbel KPI Tiles */}
        <section
          aria-label="Key figures"
          className="col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 lg:grid-cols-4"
        >
          <CorbelKpiTile
            i={0}
            tone="sky"
            label="Pending Assignments"
            tip="Assignments currently pending or in progress."
            numericValue={stats.pendingCount ?? pendingAssignments.length}
            format={(n) => String(Math.round(n))}
            meta={overdueCount > 0 ? `${overdueCount} overdue` : 'Due or in progress'}
            more="See assignments"
            onMore={() => navigate('/assignments')}
          >
            <CorbelMiniBars values={miniBarsData} delay={0.18} />
          </CorbelKpiTile>

          <CorbelKpiTile
            i={1}
            tone="mint"
            label="Overall Attendance"
            tip="Overall attendance percentage compared with your target threshold."
            displayValue={formatPercentage(overallPct)}
            delta={overallPct !== null ? overallPct - threshold : null}
            deltaPoints
            meta={`target ${threshold}%`}
            more="See attendance"
            onMore={() => navigate('/attendance')}
          >
            <CorbelSpark values={subjectSpark} delay={0.22} />
          </CorbelKpiTile>

          <CorbelKpiTile
            i={2}
            tone="lemon"
            label="Study Time Today"
            tip={`Planned study duration today against a ${DAILY_STUDY_TARGET}m daily goal.`}
            displayValue={formatDuration(stats.todayStudyMinutes ?? 0)}
            meta={`${todayStudySessions.length} session${todayStudySessions.length === 1 ? '' : 's'} planned`}
            more="Open planner"
            onMore={() => navigate('/study-planner')}
          >
            <CorbelMiniRing
              share={Math.min(1, (stats.todayStudyMinutes ?? 0) / DAILY_STUDY_TARGET)}
              delay={0.25}
            />
          </CorbelKpiTile>

          <CorbelKpiTile
            i={3}
            tone="coral"
            label="Indexed Notes"
            tip="Uploaded PDF notes indexed in ChromaDB and ready for AI Q&A."
            numericValue={stats.documentCount ?? 0}
            format={(n) => String(Math.round(n))}
            meta={`${stats.upcomingExamCount ?? upcomingExams.length} upcoming exam${(stats.upcomingExamCount ?? upcomingExams.length) === 1 ? '' : 's'}`}
            more="Open notes & chat"
            onMore={() => navigate('/notes-chat')}
          >
            <CorbelEqualiser values={eqValues} delay={0.28} />
          </CorbelKpiTile>
        </section>

        {/* Left Hero Card: Ocean Performance Gauge */}
        <CorbelLand
          i={1}
          label="Academic performance"
          className="cb-ocean col-span-12 flex flex-col p-5 max-sm:p-4 lg:col-span-4"
        >
          <header className="mb-3 flex min-h-8 items-center">
            <h2 className="flex items-center gap-1.5 text-[15px] font-semibold">
              Academic performance{' '}
              <CorbelInfoDot text="Score out of 100 blended from attendance, pending tasks, study minutes, and indexed notes." />
            </h2>
          </header>
          <CorbelGauge
            score={academicScore}
            delta={overallPct !== null ? Math.round(overallPct - threshold) : null}
          />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={scoreNote[0]}
              className="mt-4 grid gap-1"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.35, ease: CALM }}
            >
              <h3 className="text-sm font-semibold">{scoreNote[0]}</h3>
              <p className="cb-muted text-[12.5px]">{scoreNote[1]}</p>
            </motion.div>
          </AnimatePresence>
          <Link
            to="/planning"
            className="mt-auto inline-flex items-center gap-1.5 self-start pt-4 text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current"
          >
            Improve your score <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </CorbelLand>

        {/* Right Hero Card: Corbel Hatched Attendance Bars */}
        <CorbelLand
          i={2}
          label="Attendance by Subject"
          className="cb-pane col-span-12 p-5 max-sm:p-4 lg:col-span-8"
        >
          <CorbelAttendanceBars
            subjects={subjects}
            threshold={threshold}
            overallPct={overallPct}
            belowThresholdSubjects={belowThresholdSubjects}
          />
        </CorbelLand>

        {/* Mid Row: Heatmap + Donut */}
        <CorbelLand
          i={3}
          label="Activity by time"
          className="cb-pane col-span-12 p-5 max-sm:p-4 lg:col-span-7"
        >
          <CorbelActivityHeatmap grid={heatmapGrid} />
        </CorbelLand>

        <CorbelLand
          i={4}
          label="Workload split"
          className="cb-pane col-span-12 p-5 max-sm:p-4 lg:col-span-5"
        >
          <CorbelWorkloadDonut
            title={scope === 'academics' ? 'Attendance split' : 'Workload split'}
            parts={donutParts}
          />
        </CorbelLand>

        {/* Detail Lists (preserves empty states & quick scanning) */}
        <div className="col-span-12 grid gap-4 lg:grid-cols-3">
          <CorbelLand i={5} className="cb-pane p-5 max-sm:p-4" label="Pending Assignments">
            <header className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Pending Assignments</h2>
              <Link
                to="/assignments"
                className="text-xs font-semibold text-[var(--cb-primary-ink)] hover:underline"
              >
                View all
              </Link>
            </header>
            {pendingAssignments.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="You're all caught up"
                description="No pending assignments right now."
                className="py-6"
              />
            ) : (
              <ul className="space-y-2">
                {pendingAssignments.slice(0, 4).map((item) => {
                  const subject = resolveSubject(item);
                  const isOverdue = new Date(item.dueAt).getTime() < Date.now();
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedItem({
                            kind: 'assignment',
                            kindLabel: 'Assignment',
                            title: item.title,
                            subject,
                            when: item.dueAt,
                            meta: item.priority || 'medium',
                            route: '/assignments',
                            raw: item,
                          })
                        }
                        className="cb-well flex w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-[var(--cb-surface-2)]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--cb-text)]">
                            {item.title}
                          </p>
                          <div className="cb-faint mt-1 flex flex-wrap items-center gap-2 text-xs">
                            {subject ? (
                              <SubjectChip
                                code={subject.code}
                                name={subject.name}
                                color={subject.color}
                              />
                            ) : null}
                            <span className={isOverdue ? 'font-semibold text-[var(--cb-down)]' : ''}>
                              Due {formatDateTime(item.dueAt, timezone)}
                            </span>
                          </div>
                        </div>
                        <Badge tone={priorityTone(item.priority)}>{item.priority}</Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CorbelLand>

          <CorbelLand i={6} className="cb-pane p-5 max-sm:p-4" label="Upcoming Exams">
            <header className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Upcoming Exams</h2>
              <Link
                to="/exams"
                className="text-xs font-semibold text-[var(--cb-primary-ink)] hover:underline"
              >
                View all
              </Link>
            </header>
            {upcomingExams.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="No upcoming exams"
                description="Add your exam dates to plan revisions ahead."
                className="py-6"
              />
            ) : (
              <ul className="space-y-2">
                {upcomingExams.slice(0, 4).map((exam) => {
                  const subject = resolveSubject(exam);
                  return (
                    <li key={exam.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedItem({
                            kind: 'exam',
                            kindLabel: 'Exam',
                            title: exam.title || subject?.name || 'Exam',
                            subject,
                            when: exam.startsAt,
                            meta: exam.location || 'Scheduled',
                            route: '/exams',
                            raw: exam,
                          })
                        }
                        className="cb-well flex w-full cursor-pointer flex-col gap-1.5 rounded-[14px] p-3 text-left transition-colors hover:bg-[var(--cb-surface-2)]"
                      >
                        <div className="flex w-full items-start justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-[var(--cb-text)]">
                            {exam.title || subject?.name || 'Exam'}
                          </p>
                          <Badge tone="purple">{formatRelativeTime(exam.startsAt)}</Badge>
                        </div>
                        <div className="cb-faint flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {formatDateTime(exam.startsAt, timezone)}
                          </span>
                          {exam.location ? (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" aria-hidden="true" />
                              {exam.location}
                            </span>
                          ) : null}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CorbelLand>

          <CorbelLand i={7} className="cb-pane p-5 max-sm:p-4" label="Today's Study Sessions">
            <header className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold">Today&apos;s Study Sessions</h2>
              <Link
                to="/study-planner"
                className="text-xs font-semibold text-[var(--cb-primary-ink)] hover:underline"
              >
                Open planner
              </Link>
            </header>
            {todayStudySessions.length === 0 ? (
              <EmptyState
                icon={Timer}
                title="No study sessions today"
                description="Schedule a focused study block to keep momentum."
                className="py-6"
              />
            ) : (
              <ul className="space-y-2">
                {todayStudySessions.slice(0, 4).map((session) => {
                  const subject = resolveSubject(session);
                  return (
                    <li key={session.id}>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedItem({
                            kind: 'session',
                            kindLabel: 'Study',
                            title: session.title || subject?.name || 'Study Session',
                            subject,
                            when: session.startsAt,
                            meta: session.status?.replace('_', ' ') || 'planned',
                            route: '/study-planner',
                            raw: session,
                          })
                        }
                        className="cb-well flex w-full cursor-pointer items-center justify-between gap-2 rounded-[14px] px-3 py-2.5 text-left transition-colors hover:bg-[var(--cb-surface-2)]"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--cb-text)]">
                            {session.title || subject?.name || 'Study Session'}
                          </p>
                          <p className="cb-faint mt-1 text-xs">
                            {formatTime(session.startsAt, timezone)} ·{' '}
                            {formatDuration(session.durationMinutes)}
                          </p>
                        </div>
                        <Badge tone={statusTone(session.status)}>
                          {session.status.replace('_', ' ')}
                        </Badge>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CorbelLand>
        </div>

        {/* Corbel Orders-style Upcoming Queue Table */}
        <CorbelLand i={8} label="Schedule queue" className="cb-pane col-span-12 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cb-line)] px-5 py-4 max-sm:px-4">
            <div className="cb-noscroll overflow-x-auto">
              <CorbelSegmented
                tabs
                small
                label="Filter schedule queue"
                items={QUEUE_TABS}
                value={queueTab}
                onChange={setQueueTab}
                counts={queueCounts}
              />
            </div>
            <label className="relative min-w-0 flex-[1_1_200px] sm:max-w-[280px]">
              <span className="sr-only">Search schedule</span>
              <Search
                size={15}
                className="cb-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                className="cb-input h-9 rounded-full pl-9 text-[13px]"
                placeholder="Search title, subject or location"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          <div className="cb-scroll overflow-x-auto">
            <table className="w-full border-collapse text-[13.5px]">
              <thead>
                <tr className="cb-muted bg-[var(--cb-surface-2)] text-left text-xs">
                  <th className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-5 pr-3.5 font-semibold max-sm:pl-4">
                    Item
                  </th>
                  <th className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold max-md:hidden">
                    Subject
                  </th>
                  <th className="whitespace-nowrap border-b border-[var(--cb-line)] px-3.5 py-2.5 font-semibold">
                    When
                  </th>
                  <th className="whitespace-nowrap border-b border-[var(--cb-line)] py-2.5 pl-3.5 pr-5 font-semibold">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredQueue.slice(0, 12).map((row) => (
                  <tr
                    key={row.id}
                    tabIndex={0}
                    onClick={() => setSelectedItem(row)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedItem(row);
                      }
                    }}
                    className="cb-row cursor-pointer border-b border-[var(--cb-line)] last:border-b-0"
                  >
                    <td className="py-3 pl-5 pr-3.5 max-sm:pl-4">
                      <p className="font-semibold text-[var(--cb-text)]">{row.title}</p>
                      <small className="cb-faint text-xs">{row.kindLabel}</small>
                    </td>
                    <td className="px-3.5 py-3 max-md:hidden">
                      {row.subject ? (
                        <SubjectChip
                          code={row.subject.code}
                          name={row.subject.name}
                          color={row.subject.color}
                        />
                      ) : (
                        <span className="cb-faint text-xs">General</span>
                      )}
                    </td>
                    <td className="cb-muted whitespace-nowrap px-3.5 py-3 text-xs">
                      {formatDateTime(row.when, timezone)}
                    </td>
                    <td className="whitespace-nowrap py-3 pl-3.5 pr-5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium capitalize">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ background: statusDotColor(row.kind, row.meta) }}
                          aria-hidden="true"
                        />
                        {row.meta}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredQueue.length === 0 ? (
              <div className="cb-muted grid place-items-center gap-1 px-4 py-10 text-center text-sm">
                <b className="font-semibold text-[var(--cb-text)]">No matching items</b>
                <span className="text-xs">Try another filter or clear the search box.</span>
              </div>
            ) : null}
          </div>
        </CorbelLand>
      </div>

      {/* Corbel Slide-in Detail Sheet */}
      <CorbelSheet
        open={Boolean(selectedItem)}
        onClose={() => setSelectedItem(null)}
        title={selectedItem?.title || 'Details'}
        footer={
          selectedItem ? (
            <button
              type="button"
              className="cb-btn cb-btn-ink"
              onClick={() => {
                const target = selectedItem.route;
                setSelectedItem(null);
                navigate(target);
              }}
            >
              Open {selectedItem.kindLabel}
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          ) : null
        }
      >
        {selectedItem ? (
          <div className="grid gap-4">
            <div className="cb-well flex flex-wrap items-center gap-3 rounded-[16px] p-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold capitalize">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: statusDotColor(selectedItem.kind, selectedItem.meta) }}
                />
                {selectedItem.kindLabel} · {selectedItem.meta}
              </span>
              {selectedItem.subject ? (
                <SubjectChip
                  code={selectedItem.subject.code}
                  name={selectedItem.subject.name}
                  color={selectedItem.subject.color}
                />
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="cb-well rounded-[14px] p-3.5">
                <h3 className="cb-faint mb-1 text-xs font-semibold">Scheduled</h3>
                <p className="font-medium">{formatDateTime(selectedItem.when, timezone)}</p>
              </div>
              <div className="cb-well rounded-[14px] p-3.5">
                <h3 className="cb-faint mb-1 text-xs font-semibold">Relative</h3>
                <p className="font-medium">{formatRelativeTime(selectedItem.when)}</p>
              </div>
            </div>
            {selectedItem.raw?.description || selectedItem.raw?.notes ? (
              <div className="cb-well rounded-[14px] p-4">
                <h3 className="cb-faint mb-1 text-xs font-semibold">Notes</h3>
                <p className="cb-muted text-sm">
                  {selectedItem.raw.description || selectedItem.raw.notes}
                </p>
              </div>
            ) : null}
          </div>
        ) : null}
      </CorbelSheet>
    </div>
  );
}
