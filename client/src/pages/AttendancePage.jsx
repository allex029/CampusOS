import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  useAttendanceQuery,
  useAttendanceSummaryQuery,
  useCreateAttendance,
  useDeleteAttendance,
  useSubjectsQuery,
  useUpdateAttendance,
} from '../hooks/useAcademic.js';
import { ATTENDANCE_STATUS_OPTIONS } from '../utils/constants.js';
import {
  formatCalendarDate,
  getTodayDateInput,
  getUtcDateMidnightIso,
} from '../utils/date.js';
import { extractErrorMessage, formatPercentage } from '../utils/format.js';
import { AttendanceChart } from '../components/charts/AttendanceChart.jsx';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader, StatCard } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

export function AttendancePage() {
  const { timezone, attendanceThreshold } = useAuth();
  const { toast } = useToast();

  const [quickSubjectId, setQuickSubjectId] = useState('');
  const [quickDate, setQuickDate] = useState(() => getTodayDateInput(timezone));
  const [quickSession, setQuickSession] = useState('1');
  const [quickError, setQuickError] = useState('');

  const [subjectFilter, setSubjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deleting, setDeleting] = useState(null);

  const { data: subjectsRes } = useSubjectsQuery({ limit: 100 });
  const subjects = useMemo(() => subjectsRes?.data || [], [subjectsRes]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const {
    data: summary,
    isLoading: summaryLoading,
    error: summaryError,
    refetch: refetchSummary,
  } = useAttendanceSummaryQuery();

  const logParams = useMemo(
    () => ({
      limit: 30,
      sortBy: 'date',
      sortOrder: 'desc',
      ...(subjectFilter ? { subjectId: subjectFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    }),
    [subjectFilter, statusFilter],
  );
  const {
    data: logsRes,
    isLoading: logsLoading,
    error: logsError,
    refetch: refetchLogs,
  } = useAttendanceQuery(logParams);
  const records = logsRes?.data || [];

  const createAttendance = useCreateAttendance();
  const updateAttendance = useUpdateAttendance();
  const deleteAttendance = useDeleteAttendance();

  const effectiveSubjectId = quickSubjectId || subjects[0]?.id || '';
  const threshold = summary?.threshold ?? attendanceThreshold;
  const overall = summary?.overall || {
    totalClasses: 0,
    present: 0,
    absent: 0,
    excused: 0,
    percentage: null,
    belowThreshold: false,
  };
  const subjectSummaries = summary?.subjects || [];

  async function handleQuickMark(status) {
    setQuickError('');
    if (!effectiveSubjectId) {
      setQuickError('Please add and select a subject first.');
      return;
    }
    const isoDate = getUtcDateMidnightIso(quickDate);
    if (!isoDate) {
      setQuickError('Please select a valid date.');
      return;
    }
    const sessionNumber = Math.max(1, Number.parseInt(quickSession, 10) || 1);
    try {
      await createAttendance.mutateAsync({
        subjectId: effectiveSubjectId,
        date: isoDate,
        sessionNumber,
        status,
      });
      toast.success(`Marked ${status}.`);
    } catch (err) {
      setQuickError(extractErrorMessage(err, 'Could not record attendance.'));
    }
  }

  async function handleInlineStatus(record, status) {
    if (record.status === status) return;
    try {
      await updateAttendance.mutateAsync({ id: record.id, payload: { status } });
      toast.success('Attendance updated.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update record.'));
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteAttendance.mutateAsync(deleting.id);
      toast.success('Attendance record deleted.');
      setDeleting(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete record.'));
    }
  }

  return (
    <div className="space-y-6">
      {/* Summary Stats */}
      {summaryLoading ? (
        <LoadingSkeleton rows={2} />
      ) : summaryError ? (
        <ErrorState
          title="Could not load attendance summary"
          error={summaryError}
          onRetry={refetchSummary}
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Overall Attendance"
              value={formatPercentage(overall.percentage)}
              hint={
                overall.percentage === null
                  ? 'No classes recorded yet'
                  : overall.belowThreshold
                    ? `Below ${threshold}% target`
                    : `Meeting ${threshold}% target`
              }
              icon={overall.belowThreshold ? AlertTriangle : CheckSquare}
              accent={overall.belowThreshold ? 'amber' : 'blue'}
            />
            <StatCard
              label="Present"
              value={overall.present}
              hint="Counted sessions"
              icon={CheckCircle2}
              accent="emerald"
            />
            <StatCard
              label="Absent"
              value={overall.absent}
              hint="Counted sessions"
              icon={XCircle}
              accent="rose"
            />
            <StatCard
              label="Excused"
              value={overall.excused}
              hint="Does not affect %"
              icon={CheckSquare}
              accent="purple"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-5">
            {/* Quick Mark Form */}
            <Card className="lg:col-span-2">
              <CardHeader
                title="Quick Mark Attendance"
                subtitle="Record a class session in one click"
              />
              <div className="space-y-4 p-5">
                <Field label="Subject" htmlFor="quick-att-subject">
                  <Select
                    id="quick-att-subject"
                    value={effectiveSubjectId}
                    onChange={(e) => setQuickSubjectId(e.target.value)}
                    disabled={subjects.length === 0}
                  >
                    {subjects.length === 0 ? (
                      <option value="">No subjects yet</option>
                    ) : (
                      subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} — {s.name}
                        </option>
                      ))
                    )}
                  </Select>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Date" htmlFor="quick-att-date">
                    <Input
                      id="quick-att-date"
                      type="date"
                      value={quickDate}
                      onChange={(e) => setQuickDate(e.target.value)}
                    />
                  </Field>
                  <Field label="Session #" htmlFor="quick-att-session">
                    <Input
                      id="quick-att-session"
                      type="number"
                      min={1}
                      step={1}
                      value={quickSession}
                      onChange={(e) => setQuickSession(e.target.value)}
                    />
                  </Field>
                </div>

                {quickError && (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                  >
                    {quickError}
                  </p>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <Button
                    variant="secondary"
                    className="border-emerald-500/40 px-2 text-xs text-emerald-300 hover:bg-emerald-500/15 sm:px-4 sm:text-sm"
                    onClick={() => handleQuickMark('present')}
                    loading={createAttendance.isPending}
                    disabled={subjects.length === 0}
                  >
                    Present
                  </Button>
                  <Button
                    variant="secondary"
                    className="border-rose-500/40 px-2 text-xs text-rose-300 hover:bg-rose-500/15 sm:px-4 sm:text-sm"
                    onClick={() => handleQuickMark('absent')}
                    loading={createAttendance.isPending}
                    disabled={subjects.length === 0}
                  >
                    Absent
                  </Button>
                  <Button
                    variant="secondary"
                    className="border-violet-500/40 px-2 text-xs text-violet-300 hover:bg-violet-500/15 sm:px-4 sm:text-sm"
                    onClick={() => handleQuickMark('excused')}
                    loading={createAttendance.isPending}
                    disabled={subjects.length === 0}
                  >
                    Excused
                  </Button>
                </div>
              </div>
            </Card>

            {/* Chart */}
            <Card className="lg:col-span-3">
              <CardHeader
                title="Attendance by Subject"
                subtitle={`Minimum target threshold: ${threshold}%`}
              />
              <div className="p-5">
                <AttendanceChart subjects={subjectSummaries} threshold={threshold} height={240} />
              </div>
            </Card>
          </div>

          {/* Per-subject summary cards */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-white">Subject Breakdown</h2>
            {subjectSummaries.length === 0 ? (
              <EmptyState
                icon={CheckSquare}
                title="No subjects tracked"
                description="Add subjects in Settings or Assignments to track attendance."
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {subjectSummaries.map((item) => {
                  const hasClasses = item.percentage !== null && item.percentage !== undefined;
                  return (
                    <Card key={item.subjectId || item.code} className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <SubjectChip
                            code={item.code}
                            name={item.name}
                            color={item.color}
                          />
                          <p className="mt-2 truncate text-sm font-medium text-white">
                            {item.name}
                          </p>
                        </div>
                        {item.belowThreshold && (
                          <Badge tone="amber">
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                            Below {threshold}%
                          </Badge>
                        )}
                      </div>

                      <div className="mt-3 flex items-baseline justify-between">
                        <span
                          className={`text-2xl font-semibold ${
                            !hasClasses
                              ? 'text-slate-400'
                              : item.belowThreshold
                                ? 'text-amber-400'
                                : 'text-emerald-400'
                          }`}
                        >
                          {formatPercentage(item.percentage)}
                        </span>
                        <span className="text-xs text-slate-400">
                          {item.present}P · {item.absent}A · {item.excused}E
                        </span>
                      </div>

                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${
                            !hasClasses
                              ? 'bg-slate-600'
                              : item.belowThreshold
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                          }`}
                          style={{ width: `${hasClasses ? Math.min(100, item.percentage) : 0}%` }}
                        />
                      </div>

                      <p className="mt-2 text-xs text-slate-400">
                        {!hasClasses
                          ? 'No counted classes yet.'
                          : item.belowThreshold && item.classesNeeded > 0
                            ? `Attend next ${item.classesNeeded} class${item.classesNeeded === 1 ? '' : 'es'} to reach ${threshold}%.`
                            : 'On track with your threshold.'}
                      </p>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Attendance Log */}
      <Card>
        <CardHeader
          title="Recent Attendance Records"
          subtitle="Filter, update status, or delete past entries"
        />
        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:max-w-lg">
            <Field label="Filter by Subject" htmlFor="filter-att-subject">
              <Select
                id="filter-att-subject"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="">All subjects</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Filter by Status" htmlFor="filter-att-status">
              <Select
                id="filter-att-status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All statuses</option>
                {ATTENDANCE_STATUS_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          {logsLoading ? (
            <LoadingSkeleton rows={3} />
          ) : logsError ? (
            <ErrorState title="Could not load attendance log" error={logsError} onRetry={refetchLogs} />
          ) : records.length === 0 ? (
            <EmptyState
              icon={CheckSquare}
              title="No attendance records found"
              description="Use Quick Mark above to log your first class."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-700/40 text-xs font-medium text-slate-400">
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4">Subject</th>
                    <th className="py-2.5 pr-4">Session</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {records.map((rec) => {
                    const subject =
                      (rec.subjectId && typeof rec.subjectId === 'object' ? rec.subjectId : null) ||
                      subjectById.get(rec.subjectId);
                    return (
                      <tr key={rec.id}>
                        <td className="py-3 pr-4 text-slate-200">
                          {formatCalendarDate(rec.date)}
                        </td>
                        <td className="py-3 pr-4">
                          {subject ? (
                            <SubjectChip
                              code={subject.code}
                              name={subject.name}
                              color={subject.color}
                            />
                          ) : (
                            <span className="text-xs text-slate-400">Subject</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-400">
                          #{rec.sessionNumber || 1}
                        </td>
                        <td className="py-3 pr-4">
                          <Select
                            aria-label={`Change status for ${formatCalendarDate(rec.date)}`}
                            className="h-8 max-w-[140px] py-1 text-xs"
                            value={rec.status}
                            onChange={(e) => handleInlineStatus(rec, e.target.value)}
                          >
                            {ATTENDANCE_STATUS_OPTIONS.map((o) => (
                              <option key={o.value} value={o.value}>
                                {o.label}
                              </option>
                            ))}
                          </Select>
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete record from ${formatCalendarDate(rec.date)}`}
                            className="hover:text-rose-400"
                            onClick={() => setDeleting(rec)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete attendance record?"
        description="This will remove the attendance entry and recalculate your percentage."
        loading={deleteAttendance.isPending}
      />
    </div>
  );
}
