import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Clock, Download, MapPin, Pencil, Plus, Timer, Trash2 } from 'lucide-react';
import { studyToolsApi } from '../api/studyTools.api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  useCreateExam,
  useDeleteExam,
  useExamsQuery,
  useSubjectsQuery,
  useUpdateExam,
} from '../hooks/useAcademic.js';
import {
  formatDateTime,
  formatRelativeTime,
  toLocalDateTimeInput,
  toUtcIsoFromLocalInput,
} from '../utils/date.js';
import { extractErrorMessage } from '../utils/format.js';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function ExamFormModal({ open, onClose, editing, subjects, timezone }) {
  const { toast } = useToast();
  const createExam = useCreateExam();
  const updateExam = useUpdateExam();

  const defaultStarts = () =>
    toLocalDateTimeInput(new Date(Date.now() + 7 * 86400000).toISOString(), timezone);

  const [subjectId, setSubjectId] = useState(
    editing?.subjectId && typeof editing.subjectId === 'object'
      ? editing.subjectId.id
      : editing?.subjectId || subjects[0]?.id || '',
  );
  const [title, setTitle] = useState(editing?.title || '');
  const [startsLocal, setStartsLocal] = useState(
    editing?.startsAt ? toLocalDateTimeInput(editing.startsAt, timezone) : defaultStarts(),
  );
  const [location, setLocation] = useState(editing?.location || '');
  const [formError, setFormError] = useState('');

  const isPending = createExam.isPending || updateExam.isPending;

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!subjectId) {
      setFormError('Please select a subject.');
      return;
    }
    const startsAt = toUtcIsoFromLocalInput(startsLocal, timezone);
    if (!startsAt) {
      setFormError('Please select a valid exam date and time.');
      return;
    }
    const payload = {
      subjectId,
      title: title.trim(),
      startsAt,
      location: location.trim(),
    };
    try {
      if (editing) {
        await updateExam.mutateAsync({ id: editing.id, payload });
        toast.success('Exam updated.');
      } else {
        await createExam.mutateAsync(payload);
        toast.success('Exam added.');
      }
      onClose();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Could not save exam.'));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Exam' : 'Add Exam'}
      subtitle={`Times interpreted in ${timezone} and stored in UTC.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Subject" htmlFor="exam-subject" required>
          <Select
            id="exam-subject"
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
        <Field label="Exam Title" htmlFor="exam-title">
          <Input
            id="exam-title"
            placeholder="e.g. Midterm Examination"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
          />
        </Field>
        <Field label="Date & Start Time" htmlFor="exam-starts" required>
          <Input
            id="exam-starts"
            type="datetime-local"
            value={startsLocal}
            onChange={(e) => setStartsLocal(e.target.value)}
            required
          />
        </Field>
        <Field label="Location / Room" htmlFor="exam-location">
          <Input
            id="exam-location"
            placeholder="e.g. Auditorium Hall B"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            maxLength={160}
          />
        </Field>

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
            {editing ? 'Save Changes' : 'Add Exam'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ExamsPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();

  const [subjectFilter, setSubjectFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [exporting, setExporting] = useState(false);

  const { data: subjectsRes } = useSubjectsQuery({ limit: 100 });
  const subjects = useMemo(() => subjectsRes?.data || [], [subjectsRes]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const queryParams = useMemo(
    () => ({
      limit: 50,
      sortBy: 'startsAt',
      sortOrder: 'asc',
      ...(subjectFilter ? { subjectId: subjectFilter } : {}),
    }),
    [subjectFilter],
  );
  const { data, isLoading, error, refetch } = useExamsQuery(queryParams);
  const exams = data?.data || [];
  const deleteExam = useDeleteExam();

  async function handleExportIcs() {
    setExporting(true);
    try {
      await studyToolsApi.exportCalendarIcs();
      toast.success('Calendar (.ics) downloaded.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to export calendar (.ics).'));
    } finally {
      setExporting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteExam.mutateAsync(deleting.id);
      toast.success('Exam deleted.');
      setDeleting(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete exam.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Exam Timetable</h2>
          <p className="text-xs text-slate-400">
            All exam dates and reminders shown in {timezone}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" loading={exporting} onClick={handleExportIcs}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .ics
          </Button>
          <Button
            size="sm"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            disabled={subjects.length === 0}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Exam
          </Button>
        </div>
      </div>

      <Card className="p-4">
        <div className="max-w-xs">
          <Field label="Filter by Subject" htmlFor="filter-exam-subject">
            <Select
              id="filter-exam-subject"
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
        </div>
      </Card>

      {isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : error ? (
        <ErrorState title="Could not load exams" error={error} onRetry={refetch} />
      ) : exams.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No exams scheduled"
          description={
            subjects.length === 0
              ? 'Add subjects in Settings or Assignments first.'
              : 'Add your upcoming exams to track countdowns and schedule revision sessions.'
          }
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
                Add Exam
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
        <div className="grid gap-4 md:grid-cols-2">
          {exams.map((exam) => {
            const subject =
              (exam.subjectId && typeof exam.subjectId === 'object' ? exam.subjectId : null) ||
              subjectById.get(exam.subjectId);
            const isPast = new Date(exam.startsAt).getTime() < Date.now();
            return (
              <Card key={exam.id} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <h3 className="truncate text-base font-semibold text-white">
                      {exam.title || subject?.name || 'Exam'}
                    </h3>
                    {subject && (
                      <SubjectChip
                        code={subject.code}
                        name={subject.name}
                        color={subject.color}
                      />
                    )}
                  </div>
                  <Badge tone={isPast ? 'slate' : 'purple'}>
                    {formatRelativeTime(exam.startsAt)}
                  </Badge>
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-slate-300">
                  <p className="flex items-center gap-2">
                    <Clock className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
                    {formatDateTime(exam.startsAt, timezone)}
                  </p>
                  {exam.location && (
                    <p className="flex items-center gap-2 text-slate-400">
                      <MapPin className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                      {exam.location}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/40 pt-3">
                  <Link
                    to="/study-planner"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
                  >
                    <Timer className="h-3.5 w-3.5" aria-hidden="true" />
                    Plan study session
                  </Link>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Edit ${exam.title || 'exam'}`}
                      onClick={() => {
                        setEditing(exam);
                        setModalOpen(true);
                      }}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${exam.title || 'exam'}`}
                      className="hover:text-rose-400"
                      onClick={() => setDeleting(exam)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <ExamFormModal
          key={editing?.id || 'new'}
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          subjects={subjects}
          timezone={timezone}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete exam?"
        description={
          deleting
            ? `Delete "${deleting.title || 'this exam'}"? Linked reminders will be cancelled.`
            : ''
        }
        loading={deleteExam.isPending}
      />
    </div>
  );
}
