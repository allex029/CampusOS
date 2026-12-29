import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpenCheck,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  MessageSquareText,
  Plus,
  Save,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useExamsQuery, useSubjectsQuery } from '../hooks/useAcademic.js';
import {
  useAttendanceCalculatorQuery,
  useGenerateRevisionPlan,
  useRevisionPlansQuery,
  useSaveRevisionPlan,
  useWeakTopicsQuery,
} from '../hooks/usePlanning.js';
import { formatCalendarDate, getTodayDateInput } from '../utils/date.js';
import { cn, extractErrorMessage, formatDuration, formatPercentage } from '../utils/format.js';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader, StatCard } from '../components/ui/Card.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

const TABS = [
  { id: 'weak-topics', label: 'Weak Topics', icon: Target },
  { id: 'revision-planner', label: 'Exam Revision Planner', icon: CalendarClock },
  { id: 'attendance-calculator', label: 'Attendance Calculator', icon: Calculator },
];

const SOURCE_META = {
  exam: { label: 'Exam', tone: 'purple' },
  weak_topic: { label: 'Weak topic', tone: 'rose' },
  unfinished: { label: 'Assignment', tone: 'amber' },
  manual: { label: 'Manual', tone: 'blue' },
};

function getAccuracyTone(accuracy) {
  if (accuracy >= 75) return 'emerald';
  if (accuracy >= 50) return 'amber';
  return 'rose';
}

function getAccuracyBarClass(accuracy) {
  if (accuracy >= 75) return 'bg-emerald-500';
  if (accuracy >= 50) return 'bg-amber-500';
  return 'bg-rose-500';
}

function clampTarget(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return 75;
  return Math.min(100, Math.max(50, Math.round(num)));
}

function makeDraftKey() {
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function WeakTopicsTab() {
  const { data, isLoading, error, refetch } = useWeakTopicsQuery();
  const topics = data?.topics || [];
  const summary = data?.summary || {
    totalTopics: 0,
    weakCount: 0,
    totalAttempts: 0,
    totalWrong: 0,
  };

  if (isLoading) return <LoadingSkeleton rows={4} />;
  if (error) {
    return (
      <ErrorState
        title="Unable to load weak topics"
        error={error}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Questions tracked"
          value={summary.totalTopics}
          hint="Across your MCQ attempts"
          icon={ClipboardList}
          accent="blue"
        />
        <StatCard
          label="Weak topics (<75%)"
          value={summary.weakCount}
          hint="Prioritize these first"
          icon={AlertTriangle}
          accent={summary.weakCount > 0 ? 'rose' : 'emerald'}
        />
        <StatCard
          label="Total attempts"
          value={summary.totalAttempts}
          hint="Graded answers recorded"
          icon={BookOpenCheck}
          accent="purple"
        />
        <StatCard
          label="Total mistakes"
          value={summary.totalWrong}
          hint="Review from source pages"
          icon={Target}
          accent="amber"
        />
      </div>

      <Card>
        <CardHeader
          title="Weak Topic Diagnostics"
          subtitle="Ranked weakest-first by accuracy, then number of mistakes."
        />
        <div className="p-5">
          {topics.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No MCQ attempts yet"
              description="Generate and submit an MCQ quiz from your notes to see which topics and pages need revision."
              action={
                <Link
                  to="/mcqs"
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#3b82f6] px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500"
                >
                  <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                  Go to MCQs
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {topics.map((item) => {
                const tone = getAccuracyTone(item.accuracy);
                return (
                  <div
                    key={item.key || `${item.documentId}-${item.questionIndex}`}
                    className="rounded-xl border border-slate-700/40 bg-[#0b1120]/70 p-4"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-white">{item.topic}</h3>
                          <Badge tone={tone}>{formatPercentage(item.accuracy)} accuracy</Badge>
                          <Badge tone="slate">
                            {item.wrongAttempts} wrong / {item.totalAttempts} attempts
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <Badge tone="blue">{item.documentName}</Badge>
                          <Badge tone="purple">Page {item.page}</Badge>
                        </div>

                        <div
                          className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
                          aria-label={`${item.topic} accuracy ${formatPercentage(item.accuracy)}`}
                        >
                          <div
                            className={cn(
                              'h-full rounded-full transition-all',
                              getAccuracyBarClass(item.accuracy),
                            )}
                            style={{ width: `${Math.min(100, Math.max(0, item.accuracy))}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Link
                          to={`/notes-chat?documentId=${encodeURIComponent(item.documentId || '')}`}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/50 bg-[#17233d] px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-[#1e2e4f]"
                        >
                          <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                          Study this
                        </Link>
                        <Link
                          to="/mcqs"
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent bg-[#3b82f6] px-3 text-xs font-medium text-white transition-colors hover:bg-blue-500"
                        >
                          <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Retry MCQs
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function RevisionPlannerTab() {
  const { timezone } = useAuth();
  const { toast } = useToast();
  const defaultStart = useMemo(() => getTodayDateInput(timezone), [timezone]);

  const [startDate, setStartDate] = useState(defaultStart);
  const [days, setDays] = useState(7);
  const [dailyHours, setDailyHours] = useState(3);
  const [selectedExamIds, setSelectedExamIds] = useState([]);
  const [draft, setDraft] = useState(null);
  const [formError, setFormError] = useState('');

  const { data: subjectsRes } = useSubjectsQuery({ limit: 100 });
  const subjects = useMemo(() => subjectsRes?.data || [], [subjectsRes]);

  const { data: examsRes } = useExamsQuery({ limit: 100 });
  const exams = useMemo(() => examsRes?.data || [], [examsRes]);

  const {
    data: savedPlans = [],
    isLoading: plansLoading,
    error: plansError,
    refetch: refetchPlans,
  } = useRevisionPlansQuery();

  const generateMutation = useGenerateRevisionPlan();
  const saveMutation = useSaveRevisionPlan();

  const totalDraftMinutes = useMemo(() => {
    if (!draft?.items) return 0;
    return draft.items.reduce((sum, item) => sum + (Number(item.durationMinutes) || 0), 0);
  }, [draft]);

  function toggleExamSelection(examId) {
    setSelectedExamIds((prev) =>
      prev.includes(examId) ? prev.filter((id) => id !== examId) : [...prev, examId],
    );
  }

  async function handleGenerate(event) {
    event.preventDefault();
    setFormError('');
    const numDays = Number(days);
    const numHours = Number(dailyHours);
    if (!startDate) {
      setFormError('Please select a start date.');
      return;
    }
    if (!Number.isInteger(numDays) || numDays < 1 || numDays > 30) {
      setFormError('Days must be a whole number between 1 and 30.');
      return;
    }
    if (!Number.isFinite(numHours) || numHours < 0.5 || numHours > 16) {
      setFormError('Daily hours must be between 0.5 and 16.');
      return;
    }

    try {
      const payload = {
        startDate,
        days: numDays,
        dailyHours: numHours,
        ...(selectedExamIds.length > 0 ? { examIds: selectedExamIds } : {}),
      };
      const result = await generateMutation.mutateAsync(payload);
      setDraft({
        title: result.title || 'Exam Revision Plan',
        startDate: result.startDate || startDate,
        endDate: result.endDate || startDate,
        dailyHours: result.dailyHours || numHours,
        summary: result.summary || null,
        items: (result.items || []).map((item) => ({
          ...item,
          _key: makeDraftKey(),
          date: typeof item.date === 'string' ? item.date.slice(0, 10) : startDate,
          subjectId: item.subjectId || '',
          examId: item.examId || null,
          durationMinutes: Number(item.durationMinutes) || 60,
          source: item.source || 'manual',
        })),
      });
      toast({
        tone: 'success',
        title: 'Revision draft generated',
        description: `Created ${result.items?.length || 0} editable study blocks.`,
      });
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to generate revision plan.'));
    }
  }

  function updateDraftItem(itemKey, patch) {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((item) => {
          if (item._key !== itemKey) return item;
          const next = { ...item, ...patch };
          if (patch.subjectId !== undefined) {
            const matched = subjects.find((s) => s.id === patch.subjectId);
            next.subjectName = matched ? matched.name : '';
          }
          return next;
        }),
      };
    });
  }

  function removeDraftItem(itemKey) {
    setDraft((prev) => {
      if (!prev) return prev;
      return { ...prev, items: prev.items.filter((item) => item._key !== itemKey) };
    });
  }

  function addDraftItem() {
    const defaultSubject = subjects[0];
    setDraft((prev) => {
      const baseDate = prev?.startDate || startDate || defaultStart;
      const newItem = {
        _key: makeDraftKey(),
        date: baseDate,
        subjectId: defaultSubject?.id || '',
        subjectName: defaultSubject?.name || '',
        topic: 'New revision topic',
        examId: null,
        durationMinutes: 60,
        source: 'manual',
      };
      if (!prev) {
        return {
          title: 'Custom Revision Plan',
          startDate: baseDate,
          endDate: baseDate,
          dailyHours: Number(dailyHours) || 3,
          summary: null,
          items: [newItem],
        };
      }
      return { ...prev, items: [...prev.items, newItem] };
    });
  }

  async function handleSave() {
    if (!draft) return;
    setFormError('');
    if (!draft.title.trim()) {
      setFormError('Plan title is required.');
      return;
    }
    if (draft.items.length === 0) {
      setFormError('Add at least one study block before saving.');
      return;
    }
    const invalidTopic = draft.items.find((i) => !String(i.topic || '').trim());
    if (invalidTopic) {
      setFormError('Every revision item must have a topic.');
      return;
    }

    const dates = draft.items.map((i) => i.date).filter(Boolean).sort();
    const computedStart = dates[0] && dates[0] < draft.startDate ? dates[0] : draft.startDate;
    const computedEnd = dates[dates.length - 1] && dates[dates.length - 1] > draft.endDate
      ? dates[dates.length - 1]
      : draft.endDate;

    try {
      const payload = {
        title: draft.title.trim(),
        dailyHours: Number(draft.dailyHours) || 3,
        startDate: computedStart,
        endDate: computedEnd >= computedStart ? computedEnd : computedStart,
        items: draft.items.map((item) => ({
          date: item.date,
          subjectId: item.subjectId || null,
          subjectName: item.subjectName || '',
          topic: item.topic.trim(),
          examId: item.examId || null,
          durationMinutes: Math.min(600, Math.max(15, Math.round(Number(item.durationMinutes) || 60))),
          source: item.source || 'manual',
        })),
      };
      const result = await saveMutation.mutateAsync(payload);
      const createdCount = result?.createdSessions?.length || 0;
      toast({
        tone: 'success',
        title: 'Revision plan saved',
        description: `Synced ${createdCount} study session${createdCount === 1 ? '' : 's'} to Study Planner.`,
      });
      setDraft(null);
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to save revision plan.'));
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Generate Exam Revision Draft"
          subtitle="Prioritizes nearest upcoming exams, weak MCQ topics, and unfinished assignments."
        />
        <form onSubmit={handleGenerate} className="space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Start date" htmlFor="plan-start-date">
              <Input
                id="plan-start-date"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </Field>
            <Field label="Days" htmlFor="plan-days">
              <Input
                id="plan-days"
                type="number"
                min={1}
                max={30}
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            </Field>
            <Field label="Daily hours" htmlFor="plan-daily-hours">
              <Input
                id="plan-daily-hours"
                type="number"
                min={0.5}
                max={16}
                step={0.5}
                value={dailyHours}
                onChange={(e) => setDailyHours(e.target.value)}
              />
            </Field>
          </div>

          {exams.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-300">
                Focus on specific exams (optional)
              </p>
              <div className="flex flex-wrap gap-2">
                {exams.map((exam) => {
                  const selected = selectedExamIds.includes(exam.id);
                  return (
                    <button
                      key={exam.id}
                      type="button"
                      onClick={() => toggleExamSelection(exam.id)}
                      className={cn(
                        'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                        selected
                          ? 'border-violet-500/60 bg-violet-500/20 text-violet-200'
                          : 'border-slate-700/50 bg-[#0b1120] text-slate-300 hover:bg-[#17233d]',
                      )}
                    >
                      {exam.title || 'Exam'} · {formatCalendarDate(exam.startsAt)}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {formError && (
            <p className="text-xs text-rose-400" role="alert">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" loading={generateMutation.isPending}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Generate draft
            </Button>
            <Button type="button" variant="secondary" onClick={addDraftItem}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add manual item
            </Button>
          </div>
        </form>
      </Card>

      {draft && (
        <Card>
          <CardHeader
            title="Editable Revision Draft"
            subtitle={`${draft.items.length} block${draft.items.length === 1 ? '' : 's'} · ${formatDuration(totalDraftMinutes)} total`}
            action={
              <Button
                type="button"
                variant="accent"
                onClick={handleSave}
                loading={saveMutation.isPending}
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                Save to Study Planner
              </Button>
            }
          />
          <div className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Plan title" htmlFor="draft-plan-title">
                <Input
                  id="draft-plan-title"
                  value={draft.title}
                  onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g. Finals Revision Week"
                />
              </Field>
              <div className="flex flex-wrap items-end gap-2 pb-1">
                {draft.summary && (
                  <>
                    <Badge tone="purple">{draft.summary.examBlocks || 0} exam blocks</Badge>
                    <Badge tone="rose">{draft.summary.weakTopicBlocks || 0} weak topics</Badge>
                    <Badge tone="amber">{draft.summary.unfinishedBlocks || 0} assignments</Badge>
                  </>
                )}
              </div>
            </div>

            {draft.items.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="No tasks found to schedule"
                description="Add an exam, attempt an MCQ quiz, create an assignment, or click Add manual item to build your schedule."
                action={
                  <Button type="button" variant="secondary" size="sm" onClick={addDraftItem}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add manual item
                  </Button>
                }
              />
            ) : (
              <div className="space-y-3">
                {draft.items.map((item, idx) => {
                  const meta = SOURCE_META[item.source] || SOURCE_META.manual;
                  return (
                    <div
                      key={item._key}
                      className="grid gap-3 rounded-xl border border-slate-700/40 bg-[#0b1120]/70 p-3.5 md:grid-cols-12 md:items-end"
                    >
                      <div className="md:col-span-2">
                        <Field label="Date" htmlFor={`draft-date-${idx}`}>
                          <Input
                            id={`draft-date-${idx}`}
                            type="date"
                            value={item.date}
                            onChange={(e) => updateDraftItem(item._key, { date: e.target.value })}
                          />
                        </Field>
                      </div>
                      <div className="md:col-span-4">
                        <Field label="Topic" htmlFor={`draft-topic-${idx}`}>
                          <Input
                            id={`draft-topic-${idx}`}
                            value={item.topic}
                            onChange={(e) => updateDraftItem(item._key, { topic: e.target.value })}
                          />
                        </Field>
                      </div>
                      <div className="md:col-span-3">
                        <Field label="Subject" htmlFor={`draft-subject-${idx}`}>
                          <Select
                            id={`draft-subject-${idx}`}
                            value={item.subjectId || ''}
                            onChange={(e) =>
                              updateDraftItem(item._key, { subjectId: e.target.value })
                            }
                          >
                            <option value="">No subject</option>
                            {subjects.map((subject) => (
                              <option key={subject.id} value={subject.id}>
                                {subject.name}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      </div>
                      <div className="md:col-span-2">
                        <Field label="Minutes" htmlFor={`draft-duration-${idx}`}>
                          <Input
                            id={`draft-duration-${idx}`}
                            type="number"
                            min={15}
                            max={600}
                            step={15}
                            value={item.durationMinutes}
                            onChange={(e) =>
                              updateDraftItem(item._key, {
                                durationMinutes: Number(e.target.value) || 0,
                              })
                            }
                          />
                        </Field>
                      </div>
                      <div className="flex items-center justify-between gap-2 md:col-span-1 md:flex-col md:items-end">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove item ${idx + 1}`}
                          onClick={() => removeDraftItem(item._key)}
                          className="text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Saved Revision Plans"
          subtitle="Plans saved here also create scheduled Study Planner sessions."
        />
        <div className="p-5">
          {plansLoading ? (
            <LoadingSkeleton rows={2} />
          ) : plansError ? (
            <ErrorState
              title="Unable to load saved plans"
              error={plansError}
              onRetry={() => refetchPlans()}
            />
          ) : savedPlans.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No saved revision plans yet"
              description="Generate a draft above, tweak your topics and durations, and save it to sync with Study Planner."
            />
          ) : (
            <div className="space-y-3">
              {savedPlans.map((plan) => {
                const syncedCount = (plan.items || []).filter((i) => Boolean(i.studySessionId)).length;
                return (
                  <div
                    key={plan.id}
                    className="rounded-xl border border-slate-700/40 bg-[#0b1120]/70 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-white">{plan.title}</h3>
                        <p className="mt-0.5 text-xs text-slate-400">
                          {formatCalendarDate(plan.startDate)} – {formatCalendarDate(plan.endDate)} ·{' '}
                          {plan.dailyHours}h/day
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone="blue">{plan.items?.length || 0} items</Badge>
                        {syncedCount > 0 && (
                          <Badge tone="emerald">
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                            {syncedCount} synced to planner
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}

function AttendanceCalculatorTab() {
  const { attendanceThreshold } = useAuth();
  const initialTarget = clampTarget(attendanceThreshold ?? 75);
  const [target, setTarget] = useState(initialTarget);

  const { data, isLoading, error, refetch } = useAttendanceCalculatorQuery(target);
  const subjects = data?.subjects || [];
  const overall = data?.overall;

  function handleTargetChange(nextValue) {
    setTarget(clampTarget(nextValue));
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title="Target Attendance Percentage"
          subtitle="Adjust the threshold to see how many classes you can safely miss or must attend."
        />
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex-1 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>50%</span>
              <span className="font-semibold text-blue-300">Target: {target}%</span>
              <span>100%</span>
            </div>
            <input
              type="range"
              aria-label="Target attendance slider"
              min={50}
              max={100}
              step={1}
              value={target}
              onChange={(e) => handleTargetChange(e.target.value)}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-800 accent-[#3b82f6]"
            />
          </div>
          <div className="w-full sm:w-32">
            <Field label="Target %" htmlFor="attendance-target-input">
              <Input
                id="attendance-target-input"
                type="number"
                min={50}
                max={100}
                value={target}
                onChange={(e) => handleTargetChange(e.target.value)}
              />
            </Field>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : error ? (
        <ErrorState
          title="Unable to calculate attendance"
          error={error}
          onRetry={() => refetch()}
        />
      ) : (
        <>
          {overall && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Overall attendance"
                value={formatPercentage(overall.percentage)}
                hint={
                  overall.totalClasses === 0
                    ? 'No counted classes yet'
                    : `${overall.present}/${overall.totalClasses} counted`
                }
                icon={Calculator}
                accent={
                  overall.status === 'no_classes'
                    ? 'blue'
                    : overall.meetsTarget
                      ? 'emerald'
                      : 'rose'
                }
              />
              <StatCard
                label="Can miss safely"
                value={overall.status === 'no_classes' ? '—' : overall.canMiss}
                hint={`While staying ≥ ${target}%`}
                icon={CheckCircle2}
                accent="emerald"
              />
              <StatCard
                label="Must attend consecutively"
                value={
                  overall.status === 'no_classes'
                    ? '—'
                    : overall.unreachable
                      ? 'N/A'
                      : overall.mustAttend
                }
                hint={overall.unreachable ? 'Unreachable with absences' : `To reach ${target}%`}
                icon={AlertTriangle}
                accent="amber"
              />
              <StatCard
                label="Excused classes"
                value={overall.excused}
                hint="Excluded from denominator"
                icon={ClipboardList}
                accent="purple"
              />
            </div>
          )}

          <Card>
            <CardHeader
              title="Per-Subject Breakdown"
              subtitle={`Calculated against ${target}% target.`}
            />
            <div className="p-5">
              {subjects.length === 0 ? (
                <EmptyState
                  icon={Calculator}
                  title="No subjects found"
                  description="Add subjects and mark attendance on the Attendance page to calculate your safe margin."
                  action={
                    <Link
                      to="/attendance"
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#3b82f6] px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500"
                    >
                      Open Attendance
                    </Link>
                  }
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {subjects.map((subject) => (
                    <div
                      key={subject.subjectId}
                      className="space-y-3 rounded-xl border border-slate-700/40 bg-[#0b1120]/70 p-4"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-white">
                            {subject.name}
                          </h3>
                          <div className="mt-1">
                            <SubjectChip
                              name={subject.name}
                              code={subject.code}
                              color={subject.color}
                            />
                          </div>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-semibold text-white">
                            {formatPercentage(subject.percentage)}
                          </p>
                          {subject.status === 'no_classes' && (
                            <Badge tone="slate">No classes yet</Badge>
                          )}
                          {subject.status === 'safe' && <Badge tone="emerald">On track</Badge>}
                          {subject.status === 'at_risk' && (
                            <Badge tone="rose">Below {target}%</Badge>
                          )}
                          {subject.status === 'unreachable' && (
                            <Badge tone="rose">Unreachable</Badge>
                          )}
                        </div>
                      </div>

                      <div className="rounded-lg border border-slate-700/40 bg-[#111a2e] px-3 py-2 text-xs">
                        {subject.status === 'no_classes' && (
                          <p className="text-slate-400">
                            No counted classes yet — attend classes to begin tracking your margin.
                          </p>
                        )}
                        {subject.status === 'safe' && (
                          <p className="font-medium text-emerald-300">
                            Can miss {subject.canMiss}{' '}
                            {subject.canMiss === 1 ? 'class' : 'classes'} while staying at or above{' '}
                            {target}%.
                          </p>
                        )}
                        {subject.status === 'at_risk' && (
                          <p className="font-medium text-rose-300">
                            Must attend {subject.mustAttend} consecutive{' '}
                            {subject.mustAttend === 1 ? 'class' : 'classes'} to reach {target}%.
                          </p>
                        )}
                        {subject.status === 'unreachable' && (
                          <p className="font-medium text-rose-300">
                            Cannot reach {target}% because {subject.absent}{' '}
                            {subject.absent === 1 ? 'absence is' : 'absences are'} already recorded.
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span>Present: {subject.present}</span>
                        <span>Absent: {subject.absent}</span>
                        <span>Excused: {subject.excused}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

export function PlanningPage() {
  const [activeTab, setActiveTab] = useState('weak-topics');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Exam Planning</h1>
          <p className="mt-1 text-sm text-slate-400">
            Target weak MCQ topics, build an editable revision schedule, and check your attendance
            margin.
          </p>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Planning tools"
        className="flex flex-wrap gap-2 rounded-2xl border border-slate-700/40 bg-[#111a2e] p-1.5"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors sm:flex-none',
                isActive
                  ? 'bg-[#3b82f6] text-white shadow-sm shadow-blue-950/50'
                  : 'text-slate-300 hover:bg-[#17233d] hover:text-white',
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div role="tabpanel">
        {activeTab === 'weak-topics' && <WeakTopicsTab />}
        {activeTab === 'revision-planner' && <RevisionPlannerTab />}
        {activeTab === 'attendance-calculator' && <AttendanceCalculatorTab />}
      </div>
    </div>
  );
}

export default PlanningPage;
