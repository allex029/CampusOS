import { useState } from 'react';
import { Pencil, Plus, Trash2, BookOpen } from 'lucide-react';
import {
  useCreateSubject,
  useDeleteSubject,
  useSubjectsQuery,
  useUpdateSubject,
} from '../../hooks/useAcademic.js';
import { useToast } from '../../context/ToastContext.jsx';
import { SUBJECT_COLORS } from '../../utils/constants.js';
import { extractErrorMessage } from '../../utils/format.js';
import { Button } from '../ui/Button.jsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.jsx';
import { Field, Input } from '../ui/FormFields.jsx';
import { Modal } from '../ui/Modal.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../ui/StateViews.jsx';

function SubjectFormModal({ open, onClose, editing }) {
  const { toast } = useToast();
  const createSubject = useCreateSubject();
  const updateSubject = useUpdateSubject();
  const [name, setName] = useState(editing?.name || '');
  const [code, setCode] = useState(editing?.code || '');
  const [color, setColor] = useState(editing?.color || SUBJECT_COLORS[0]);
  const [formError, setFormError] = useState('');

  const isPending = createSubject.isPending || updateSubject.isPending;

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    const trimmedName = name.trim();
    const trimmedCode = code.trim().toUpperCase();
    if (!trimmedName || !trimmedCode) {
      setFormError('Subject name and code are required.');
      return;
    }
    try {
      if (editing) {
        await updateSubject.mutateAsync({
          id: editing.id,
          payload: { name: trimmedName, code: trimmedCode, color },
        });
        toast.success('Subject updated.');
      } else {
        await createSubject.mutateAsync({ name: trimmedName, code: trimmedCode, color });
        toast.success('Subject created.');
      }
      onClose();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Could not save subject.'));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? 'Edit Subject' : 'Add Subject'}
      subtitle="Subjects organize assignments, exams, attendance, study sessions, and PDF notes."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Subject Name" htmlFor="subject-name" required>
          <Input
            id="subject-name"
            placeholder="e.g. Data Structures & Algorithms"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            required
          />
        </Field>
        <Field label="Course Code" htmlFor="subject-code" required hint="Uppercased automatically.">
          <Input
            id="subject-code"
            placeholder="e.g. CS201"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            maxLength={24}
            required
          />
        </Field>
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-slate-300">Color Tag</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Subject color">
            {SUBJECT_COLORS.map((swatch) => {
              const selected = color.toLowerCase() === swatch.toLowerCase();
              return (
                <button
                  key={swatch}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={`Select color ${swatch}`}
                  onClick={() => setColor(swatch)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    selected ? 'scale-110 border-white' : 'border-transparent hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              );
            })}
          </div>
        </div>
        {formError && (
          <p className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200" role="alert">
            {formError}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button type="submit" loading={isPending}>
            {editing ? 'Save Changes' : 'Create Subject'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function SubjectManager({ compact = false }) {
  const { toast } = useToast();
  const { data, isLoading, error, refetch } = useSubjectsQuery({ limit: 100 });
  const deleteSubject = useDeleteSubject();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const subjects = data?.data || [];

  function openCreate() {
    setEditing(null);
    setModalOpen(true);
  }

  function openEdit(subject) {
    setEditing(subject);
    setModalOpen(true);
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteSubject.mutateAsync(deleting.id);
      toast.success(`Deleted ${deleting.code}.`);
      setDeleting(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete subject.'));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-white">Subjects</h3>
          {!compact && (
            <p className="mt-0.5 text-xs text-slate-400">
              Manage your enrolled courses for this semester.
            </p>
          )}
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add Subject
        </Button>
      </div>

      {isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} title="Could not load subjects" />
      ) : subjects.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No subjects yet"
          description="Add your first subject to start tracking assignments, exams, attendance, and study notes."
          action={
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add Subject
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2">
          {subjects.map((subject) => (
            <li
              key={subject.id}
              className="flex items-center justify-between gap-3 rounded-xl border border-slate-700/40 bg-[#0b1120]/70 px-3.5 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: subject.color || '#3b82f6' }}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">{subject.name}</p>
                  <p className="text-xs text-slate-400">{subject.code}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => openEdit(subject)}
                  aria-label={`Edit ${subject.name}`}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setDeleting(subject)}
                  aria-label={`Delete ${subject.name}`}
                  className="hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {modalOpen && (
        <SubjectFormModal
          key={editing?.id || 'new'}
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete subject?"
        description={
          deleting
            ? `Are you sure you want to delete "${deleting.name}" (${deleting.code})?`
            : ''
        }
        loading={deleteSubject.isPending}
      />
    </div>
  );
}
