import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpenText,
  CalendarClock,
  ClipboardCheck,
  Clock,
  MapPin,
  Timer,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useDashboardQuery } from '../hooks/useAcademic.js';
import {
  formatDateTime,
  formatRelativeTime,
  formatTime,
} from '../utils/date.js';
import { formatDuration, formatPercentage } from '../utils/format.js';
import { AttendanceChart } from '../components/charts/AttendanceChart.jsx';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Card, CardHeader, StatCard } from '../components/ui/Card.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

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

function resolveSubject(item) {
  if (item.subject && typeof item.subject === 'object') return item.subject;
  if (item.subjectId && typeof item.subjectId === 'object') return item.subjectId;
  return null;
}

export function DashboardPage() {
  const { timezone, attendanceThreshold } = useAuth();
  const { data: dashboard, isLoading, error, refetch } = useDashboardQuery();

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-slate-700/30 bg-[#111a2e]"
            />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <LoadingSkeleton rows={4} className="lg:col-span-2" />
          <LoadingSkeleton rows={4} />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <ErrorState
        title="Could not load dashboard"
        error={error}
        onRetry={refetch}
      />
    );
  }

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
  const threshold = attendanceSummary.threshold ?? attendanceThreshold;
  const belowThresholdSubjects = (attendanceSummary.subjects || []).filter(
    (s) => s.belowThreshold,
  );

  return (
    <div className="space-y-6">
      {/* Unread notification banner */}
      {unreadNotifications > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-500/35 bg-violet-950/20 px-4 py-3">
          <div className="flex items-center gap-2.5 text-sm text-violet-100">
            <Bell className="h-4 w-4 text-violet-400" aria-hidden="true" />
            <span>
              You have <strong>{unreadNotifications}</strong> unread{' '}
              {unreadNotifications === 1 ? 'notification' : 'notifications'}.
            </span>
          </div>
          <Link
            to="/notifications"
            className="inline-flex items-center gap-1 text-xs font-medium text-violet-300 hover:text-white"
          >
            View notifications
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pending Assignments"
          value={stats.pendingCount ?? pendingAssignments.length}
          hint="Due or in progress"
          icon={ClipboardCheck}
          accent="blue"
        />
        <StatCard
          label="Upcoming Exams"
          value={stats.upcomingExamCount ?? upcomingExams.length}
          hint="Scheduled ahead"
          icon={CalendarClock}
          accent="purple"
        />
        <StatCard
          label="Study Time Today"
          value={formatDuration(stats.todayStudyMinutes ?? 0)}
          hint={`${todayStudySessions.length} session${todayStudySessions.length === 1 ? '' : 's'} planned`}
          icon={Timer}
          accent="emerald"
        />
        <StatCard
          label="Indexed Notes"
          value={stats.documentCount ?? 0}
          hint="Available for AI chat"
          icon={BookOpenText}
          accent="amber"
        />
      </div>

      {/* Main Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Attendance Chart */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Attendance by Subject"
            subtitle={`Overall: ${formatPercentage(attendanceSummary.overall?.percentage)} · Threshold: ${threshold}%`}
            action={
              <div className="flex flex-wrap items-center gap-2">
                {belowThresholdSubjects.length > 0 && (
                  <Badge tone="amber">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    {belowThresholdSubjects.length} below {threshold}%
                  </Badge>
                )}
                <Link
                  to="/attendance"
                  className="text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  Manage
                </Link>
              </div>
            }
          />
          <div className="p-5">
            <AttendanceChart
              subjects={attendanceSummary.subjects || []}
              threshold={threshold}
              height={260}
            />
            {belowThresholdSubjects.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {belowThresholdSubjects.map((s) => (
                  <Badge key={s.subjectId || s.code} tone="amber">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    {s.code}: {formatPercentage(s.percentage)}
                    {s.classesNeeded > 0 ? ` (attend ${s.classesNeeded})` : ''}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Upcoming Exams */}
        <Card>
          <CardHeader
            title="Upcoming Exams"
            subtitle={`Times shown in ${timezone}`}
            action={
              <Link
                to="/exams"
                className="text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                View all
              </Link>
            }
          />
          <div className="p-5">
            {upcomingExams.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="No upcoming exams"
                description="Add your exam dates to plan revisions ahead."
                className="py-7"
              />
            ) : (
              <ul className="space-y-3">
                {upcomingExams.slice(0, 5).map((exam) => {
                  const subject = resolveSubject(exam);
                  return (
                    <li
                      key={exam.id}
                      className="rounded-xl border border-slate-700/40 bg-[#0b1120]/70 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">
                            {exam.title || subject?.name || 'Exam'}
                          </p>
                          {subject && (
                            <div className="mt-1">
                              <SubjectChip
                                code={subject.code}
                                name={subject.name}
                                color={subject.color}
                              />
                            </div>
                          )}
                        </div>
                        <Badge tone="purple">{formatRelativeTime(exam.startsAt)}</Badge>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {formatDateTime(exam.startsAt, timezone)}
                        </span>
                        {exam.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" aria-hidden="true" />
                            {exam.location}
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      </div>

      {/* Bottom Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Pending Assignments */}
        <Card>
          <CardHeader
            title="Pending Assignments"
            subtitle="Sorted by upcoming due date"
            action={
              <Link
                to="/assignments"
                className="text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                View all
              </Link>
            }
          />
          <div className="p-5">
            {pendingAssignments.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="You're all caught up"
                description="No pending assignments right now."
                className="py-7"
              />
            ) : (
              <ul className="space-y-2.5">
                {pendingAssignments.slice(0, 6).map((item) => {
                  const subject = resolveSubject(item);
                  const isOverdue = new Date(item.dueAt).getTime() < Date.now();
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/40 bg-[#0b1120]/70 px-3.5 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-white">{item.title}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          {subject && (
                            <SubjectChip
                              code={subject.code}
                              name={subject.name}
                              color={subject.color}
                            />
                          )}
                          <span className={isOverdue ? 'font-medium text-rose-400' : ''}>
                            Due {formatDateTime(item.dueAt, timezone)}
                          </span>
                        </div>
                      </div>
                      <Badge tone={priorityTone(item.priority)}>{item.priority}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        {/* Today's Study Sessions */}
        <Card>
          <CardHeader
            title="Today's Study Sessions"
            subtitle={`Scheduled for today (${timezone})`}
            action={
              <Link
                to="/study-planner"
                className="text-xs font-medium text-blue-400 hover:text-blue-300"
              >
                Open planner
              </Link>
            }
          />
          <div className="p-5">
            {todayStudySessions.length === 0 ? (
              <EmptyState
                icon={Timer}
                title="No study sessions today"
                description="Schedule a focused study block to keep momentum."
                className="py-7"
              />
            ) : (
              <ul className="space-y-2.5">
                {todayStudySessions.map((session) => {
                  const subject = resolveSubject(session);
                  return (
                    <li
                      key={session.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700/40 bg-[#0b1120]/70 px-3.5 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-white">
                          {session.title || subject?.name || 'Study Session'}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          {subject && (
                            <SubjectChip
                              code={subject.code}
                              name={subject.name}
                              color={subject.color}
                            />
                          )}
                          <span>
                            {formatTime(session.startsAt, timezone)} ·{' '}
                            {formatDuration(session.durationMinutes)}
                          </span>
                        </div>
                      </div>
                      <Badge tone={statusTone(session.status)}>
                        {session.status.replace('_', ' ')}
                      </Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
