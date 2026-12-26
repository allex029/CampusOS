import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  useAssignmentsQuery,
  useCreateAssignment,
  useDeleteAssignment,
  useSubjectsQuery,
  useUpdateAssignment,
} from '../hooks/useAcademic.js';
import { ASSIGNMENT_STATUS_OPTIONS, PRIORITY_OPTIONS } from '../utils/constants.js';
import {
  formatDateTime,
  formatRelativeTime,
  toLocalDateTimeInput,
  toUtcIsoFromLocalInput,
} from '../utils/date.js';
import { extractErrorMessage } from '../utils/format.js';
import { SubjectManager } from '../components/subjects/SubjectManager.jsx';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select, Textarea } from '../components/ui/FormFields.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function AssignmentFormModal({ open, onClose, editing, subjects, timezone }) {
  const { toast } = useToast();
  const createAssignment = useCreateAssignment();
  const updateAssignment = useUpdateAssignment();

  const defaultDue = () => {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    return toLocalDateTimeInput(d.toISOString(), timezone);
  };

  const [subjectId, setSubjectId] = useState(
    editing?.subjectId && typeof editing.subjectId === 'object'
      ? editing.subjectId.id
      : editing?.subjectId || subjects[0]?.id || '',
  );
  const [title, setTitle] = useState(editing?.title || '');
  const [description, setDescription] = useState(editing?.description || '');
  const [dueLocal, setDueLocal] = useState(
    editing?.dueAt ? toLocalDateTimeInput(editing.dueAt, timezone) : defaultDue(),
  );
  const [priority, setPriority] = useState(editing?.priority || 'medium');
  const [status, setStatus] = useState(editing?.status || 'pending');
  const [formError, setFormError] = useState('');

  const isPending = createAssignment.isPending || updateAssignment.isPending;

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (!subjectId) {
      setFormError('Please select a subject.');
      return;
    }
    if (!title.trim()) {
      setFormError('Title is required.');
      return;
    }
    const dueAt = toUtcIsoFromLocalInput(dueLocal, timezone);
    if (!dueAt) {
      setFormError('Please choose a valid due date and time.');
      return;
    }

    const payload = {
      subjectId,
      title: title.trim(),
      description: description.trim(),
      dueAt,
      priority,
      status,
    };

    try {
      if (editing) {
        await updateAssignment.mutateAsync({ id: editing.id, payload });
        toast.success('Assignment updated.');
      } else {
        await createAssignment.mutateAsync(payload);
        toast.success('Assignment created.');
      }
      onClose();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Could not save assignment.'));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Assignment' : 'New Assignment'}
      subtitle={`Due date is interpreted in your timezone (${timezone}) and stored in UTC.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Subject" htmlFor="assign-subject" required>
          <Select
            id="assign-subject"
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
        <Field label="Title" htmlFor="assign-title" required>
          <Input
            id="assign-title"
            placeholder="e.g. Lab 4 — Graph Traversal"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            required
          />
        </Field>
        <Field label="Description" htmlFor="assign-desc">
          <Textarea
            id="assign-desc"
            placeholder="Submission instructions or notes..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={4000}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Due Date & Time" htmlFor="assign-due" required className="sm:col-span-3">
            <Input
              id="assign-due"
              type="datetime-local"
              value={dueLocal}
              onChange={(e) => setDueLocal(e.target.value)}
              required
            />
          </Field>
          <Field label="Priority" htmlFor="assign-priority">
            <Select
              id="assign-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              {PRIORITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="assign-status" className="sm:col-span-2">
            <Select id="assign-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {ASSIGNMENT_STATUS_OPTIONS.map((o) => (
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
            {editing ? 'Save Changes' : 'Create Assignment'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AssignmentsPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();

  const [subjectFilter, setSubjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [subjectsModalOpen, setSubjectsModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const { data: subjectsRes } = useSubjectsQuery({ limit: 100 });
  const subjects = useMemo(() => subjectsRes?.data || [], [subjectsRes]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const queryParams = useMemo(
    () => ({
      limit: 50,
      sortBy: 'dueAt',
      sortOrder: 'asc',
      ...(subjectFilter ? { subjectId: subjectFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(priorityFilter ? { priority: priorityFilter } : {}),
    }),
    [subjectFilter, statusFilter, priorityFilter],
  );

  const { data, isLoading, error, refetch } = useAssignmentsQuery(queryParams);
  const assignments = data?.data || [];
  const updateAssignment = useUpdateAssignment();
  const deleteAssignment = useDeleteAssignment();

  async function toggleComplete(item) {
    const nextStatus = item.status === 'completed' ? 'pending' : 'completed';
    try {
      await updateAssignment.mutateAsync({ id: item.id, payload: { status: nextStatus } });
      toast.success(nextStatus === 'completed' ? 'Marked completed.' : 'Reopened assignment.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update status.'));
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteAssignment.mutateAsync(deleting.id);
      toast.success('Assignment deleted.');
      setDeleting(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete assignment.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Assignments</h2>
          <p className="text-xs text-slate-400">
            Track deadlines, priorities, and automated reminders ({timezone}).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => setSubjectsModalOpen(true)}>
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            Manage Subjects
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
            Add Assignment
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Subject" htmlFor="filter-assign-subject">
            <Select
              id="filter-assign-subject"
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
          <Field label="Status" htmlFor="filter-assign-status">
            <Select
              id="filter-assign-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              {ASSIGNMENT_STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="filter-assign-priority">
            <Select
              id="filter-assign-priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="">All priorities</option>
              {PRIORITY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      {/* List */}
      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState title="Could not load assignments" error={error} onRetry={refetch} />
      ) : assignments.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title={subjects.length === 0 ? 'Add a subject first' : 'No assignments found'}
          description={
            subjects.length === 0
              ? 'Create a subject to begin organizing your coursework.'
              : 'Create an assignment or adjust your filters.'
          }
          action={
            subjects.length === 0 ? (
              <Button size="sm" onClick={() => setSubjectsModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Subject
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Assignment
              </Button>
            )
          }
        />
      ) : (
        <ul className="space-y-3">
          {assignments.map((item) => {
            const subject =
              (item.subjectId && typeof item.subjectId === 'object' ? item.subjectId : null) ||
              subjectById.get(item.subjectId);
            const isCompleted = item.status === 'completed';
            const isOverdue = !isCompleted && new Date(item.dueAt).getTime() < Date.now();
            return (
              <li
                key={item.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-700/40 bg-[#111a2e] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <button
                    type="button"
                    onClick={() => toggleComplete(item)}
                    aria-pressed={isCompleted}
                    aria-label={
                      isCompleted
                        ? `Mark "${item.title}" pending`
                        : `Mark "${item.title}" completed`
                    }
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      isCompleted
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-400'
                        : 'border-slate-600 text-transparent hover:border-blue-400'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <div className="min-w-0 space-y-1">
                    <p
                      className={`text-sm font-semibold ${
                        isCompleted ? 'text-slate-400 line-through' : 'text-white'
                      }`}
                    >
                      {item.title}
                    </p>
                    {item.description && (
                      <p className="line-clamp-2 text-xs text-slate-400">{item.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
                      {subject && (
                        <SubjectChip
                          code={subject.code}
                          name={subject.name}
                          color={subject.color}
                        />
                      )}
                      <span
                        className={`inline-flex items-center gap-1 ${
                          isOverdue ? 'font-medium text-rose-400' : 'text-slate-400'
                        }`}
                      >
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatDateTime(item.dueAt, timezone)} ({formatRelativeTime(item.dueAt)})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                  <Badge
                    tone={
                      item.priority === 'high'
                        ? 'rose'
                        : item.priority === 'medium'
                          ? 'amber'
                          : 'slate'
                    }
                  >
                    {item.priority}
                  </Badge>
                  <Badge
                    tone={
                      item.status === 'completed'
                        ? 'emerald'
                        : item.status === 'in_progress'
                          ? 'blue'
                          : 'purple'
                    }
                  >
                    {item.status.replace('_', ' ')}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${item.title}`}
                    onClick={() => {
                      setEditing(item);
                      setModalOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${item.title}`}
                    className="hover:text-rose-400"
                    onClick={() => setDeleting(item)}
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
        <AssignmentFormModal
          key={editing?.id || 'new'}
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          subjects={subjects}
          timezone={timezone}
        />
      )}

      <Modal
        open={subjectsModalOpen}
        onClose={() => setSubjectsModalOpen(false)}
        title="Manage Subjects"
        size="lg"
      >
        <SubjectManager compact />
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete assignment?"
        description={deleting ? `Delete "${deleting.title}"? Scheduled reminders will be cancelled.` : ''}
        loading={deleteAssignment.isPending}
      />
    </div>
  );
}
