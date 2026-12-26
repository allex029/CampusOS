import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Clock, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  useCreateStudySession,
  useDeleteStudySession,
  useExamsQuery,
  useStudySessionsQuery,
  useSubjectsQuery,
  useUpdateStudySession,
} from '../hooks/useAcademic.js';
import { STUDY_STATUS_OPTIONS } from '../utils/constants.js';
import {
  formatDateTime,
  formatShortDate,
  toLocalDateTimeInput,
  toUtcIsoFromLocalInput,
} from '../utils/date.js';
import { extractErrorMessage, formatDuration } from '../utils/format.js';
import { StudyMinutesChart } from '../components/charts/StudyMinutesChart.jsx';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader, StatCard } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function StudySessionModal({ open, onClose, editing, subjects, exams, timezone }) {
  const { toast } = useToast();
  const createSession = useCreateStudySession();
  const updateSession = useUpdateStudySession();

  const defaultStart = () =>
    toLocalDateTimeInput(new Date(Date.now() + 2 * 3600 * 1000).toISOString(), timezone);

  const [subjectId, setSubjectId] = useState(
    editing?.subjectId && typeof editing.subjectId === 'object'
      ? editing.subjectId.id
      : editing?.subjectId || subjects[0]?.id || '',
  );
  const [examId, setExamId] = useState(
    editing?.examId && typeof editing.examId === 'object'
      ? editing.examId.id
      : editing?.examId || '',
  );
  const [title, setTitle] = useState(editing?.title || '');
  const [startsLocal, setStartsLocal] = useState(
    editing?.startsAt ? toLocalDateTimeInput(editing.startsAt, timezone) : defaultStart(),
  );
  const [durationMinutes, setDurationMinutes] = useState(String(editing?.durationMinutes || 60));
  const [status, setStatus] = useState(editing?.status || 'planned');
  const [formError, setFormError] = useState('');

  const isPending = createSession.isPending || updateSession.isPending;

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!subjectId) {
      setFormError('Please select a subject.');
      return;
    }
    const startsAt = toUtcIsoFromLocalInput(startsLocal, timezone);
    if (!startsAt) {
      setFormError('Please pick a valid start date and time.');
      return;
    }
    const duration = Number.parseInt(durationMinutes, 10);
    if (Number.isNaN(duration) || duration < 15 || duration > 600) {
      setFormError('Duration must be between 15 and 600 minutes.');
      return;
    }

    const payload = {
      subjectId,
      examId: examId || null,
      title: title.trim(),
      startsAt,
      durationMinutes: duration,
      status,
    };

    try {
      if (editing) {
        await updateSession.mutateAsync({ id: editing.id, payload });
        toast.success('Study session updated.');
      } else {
        await createSession.mutateAsync(payload);
        toast.success('Study session scheduled.');
      }
      onClose();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Could not save study session.'));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Study Session' : 'Schedule Study Session'}
      subtitle={`Times interpreted in ${timezone}.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Subject" htmlFor="study-subject" required>
          <Select
            id="study-subject"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            required
          >
            <option value="">Select subject...</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Link to Exam (optional)" htmlFor="study-exam">
          <Select
            id="study-exam"
            value={examId}
            onChange={(e) => setExamId(e.target.value)}
          >
            <option value="">No linked exam</option>
            {exams.map((exam) => (
              <option key={exam.id} value={exam.id}>
                {exam.title || 'Exam'} — {formatShortDate(exam.startsAt, timezone)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Focus Title" htmlFor="study-title">
          <Input
            id="study-title"
            placeholder="e.g. Dynamic Programming Practice"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
          />
        </Field>
        <Field label="Start Date & Time" htmlFor="study-start" required>
          <Input
            id="study-start"
            type="datetime-local"
            value={startsLocal}
            onChange={(e) => setStartsLocal(e.target.value)}
            required
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="Duration (minutes)"
            htmlFor="study-duration"
            required
            hint="15 to 600 min"
          >
            <Input
              id="study-duration"
              type="number"
              min={15}
              max={600}
              step={5}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(e.target.value)}
              required
            />
          </Field>
          <Field label="Status" htmlFor="study-status">
            <Select id="study-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {STUDY_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        {formError && (
          <p
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {formError}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" loading={isPending}>
            {editing ? 'Save Changes' : 'Schedule Session'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function StudyPlannerPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();

  const [subjectFilter, setSubjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const { data: subjectsRes } = useSubjectsQuery({ limit: 100 });
  const subjects = useMemo(() => subjectsRes?.data || [], [subjectsRes]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const { data: examsRes } = useExamsQuery({ limit: 100, sortBy: 'startsAt', sortOrder: 'asc' });
  const exams = useMemo(() => examsRes?.data || [], [examsRes]);
  const examById = useMemo(() => new Map(exams.map((e) => [e.id, e])), [exams]);

  const queryParams = useMemo(
    () => ({
      limit: 60,
      sortBy: 'startsAt',
      sortOrder: 'asc',
      ...(subjectFilter ? { subjectId: subjectFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
    }),
    [subjectFilter, statusFilter],
  );
  const { data, isLoading, error, refetch } = useStudySessionsQuery(queryParams);
  const sessions = useMemo(() => data?.data || [], [data]);

  const updateSession = useUpdateStudySession();
  const deleteSession = useDeleteStudySession();

  const totals = useMemo(() => {
    let completed = 0;
    let planned = 0;
    for (const s of sessions) {
      if (s.status === 'completed') completed += s.durationMinutes || 0;
      else if (s.status === 'planned' || s.status === 'in_progress') planned += s.durationMinutes || 0;
    }
    return { completed, planned };
  }, [sessions]);

  const chartData = useMemo(() => {
    const map = new Map();
    for (const s of sessions) {
      const key = formatShortDate(s.startsAt, timezone);
      if (!map.has(key)) map.set(key, { label: key, completed: 0, planned: 0 });
      const entry = map.get(key);
      if (s.status === 'completed') entry.completed += s.durationMinutes || 0;
      else if (s.status !== 'skipped') entry.planned += s.durationMinutes || 0;
    }
    return Array.from(map.values()).slice(0, 10);
  }, [sessions, timezone]);

  async function handleStatusTransition(session, nextStatus) {
    if (session.status === nextStatus) return;
    try {
      await updateSession.mutateAsync({ id: session.id, payload: { status: nextStatus } });
      toast.success(`Session marked ${nextStatus.replace('_', ' ')}.`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update session.'));
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteSession.mutateAsync(deleting.id);
      toast.success('Study session deleted.');
      setDeleting(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete session.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Study Planner</h2>
          <p className="text-xs text-slate-400">
            Schedule focused study blocks and link them to upcoming exams ({timezone}).
          </p>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          disabled={subjects.length === 0}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Session
        </Button>
      </div>

      {/* Stats + Chart */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <StatCard
            label="Completed Study Time"
            value={formatDuration(totals.completed)}
            hint="In current filtered view"
            icon={Timer}
            accent="blue"
          />
          <StatCard
            label="Planned / Active"
            value={formatDuration(totals.planned)}
            hint={`${sessions.filter((s) => s.status === 'planned' || s.status === 'in_progress').length} sessions`}
            icon={Clock}
            accent="purple"
          />
        </div>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Study Minutes by Day"
            subtitle="Completed (blue) vs planned (purple)"
          />
          <div className="p-5">
            <StudyMinutesChart data={chartData} height={220} />
          </div>
        </Card>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:max-w-lg">
          <Field label="Subject" htmlFor="filter-study-subject">
            <Select
              id="filter-study-subject"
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
          <Field label="Status" htmlFor="filter-study-status">
            <Select
              id="filter-study-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              {STUDY_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      {/* Session List */}
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState title="Could not load study sessions" error={error} onRetry={refetch} />
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={Timer}
          title="No study sessions found"
          description="Schedule a session to track your revision progress."
          action={
            subjects.length > 0 ? (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New Session
              </Button>
            ) : (
              <Link
                to="/settings"
                className="inline-flex h-8 items-center justify-center rounded-lg border border-transparent bg-[#3b82f6] px-3 text-xs font-medium text-white shadow-sm shadow-blue-950/50 transition-colors hover:bg-blue-500"
              >
                Add Subjects in Settings
              </Link>
            )
          }
        />
      ) : (
        <ul className="space-y-3">
          {sessions.map((session) => {
            const subject =
              (session.subjectId && typeof session.subjectId === 'object'
                ? session.subjectId
                : null) || subjectById.get(session.subjectId);
            const exam =
              (session.examId && typeof session.examId === 'object' ? session.examId : null) ||
              examById.get(session.examId);
            return (
              <li
                key={session.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-700/40 bg-[#111a2e] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-white">
                      {session.title || subject?.name || 'Study Session'}
                    </p>
                    <Badge
                      tone={
                        session.status === 'completed'
                          ? 'emerald'
                          : session.status === 'in_progress'
                            ? 'blue'
                            : session.status === 'skipped'
                              ? 'slate'
                              : 'purple'
                      }
                    >
                      {session.status.replace('_', ' ')}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                    {subject && (
                      <SubjectChip
                        code={subject.code}
                        name={subject.name}
                        color={subject.color}
                      />
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatDateTime(session.startsAt, timezone)} ·{' '}
                      {formatDuration(session.durationMinutes)}
                    </span>
                    {exam && (
                      <span className="inline-flex items-center gap-1 text-violet-300">
                        <CalendarClock className="h-3 w-3" aria-hidden="true" />
                        For: {exam.title || 'Exam'}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <Select
                    aria-label={`Change status for ${session.title || 'study session'}`}
                    className="h-8 w-[132px] py-1 text-xs"
                    value={session.status}
                    onChange={(e) => handleStatusTransition(session, e.target.value)}
                  >
                    {STUDY_STATUS_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${session.title || 'study session'}`}
                    onClick={() => {
                      setEditing(session);
                      setModalOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${session.title || 'study session'}`}
                    className="hover:text-rose-400"
                    onClick={() => setDeleting(session)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {modalOpen && (
        <StudySessionModal
          key={editing?.id || 'new'}
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          subjects={subjects}
          exams={exams}
          timezone={timezone}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete study session?"
        description="This study session will be removed from your planner."
        loading={deleteSession.isPending}
      />
    </div>
  );
}
