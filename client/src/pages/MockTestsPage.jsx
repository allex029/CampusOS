import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Play,
  Save,
  Send,
  Timer,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useMcqsQuery } from '../hooks/useMcqs.js';
import { useDocumentsQuery } from '../hooks/useRag.js';
import {
  useCreateMockTest,
  useMockTestDetailQuery,
  useMockTestsQuery,
  useSaveMockAnswers,
  useSubmitMockTest,
} from '../hooks/useStudyTools.js';
import { formatDateTime } from '../utils/date.js';
import { cn, extractErrorMessage } from '../utils/format.js';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function formatCountdown(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MockTestsPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();

  const [sourceType, setSourceType] = useState('mcq');
  const [selectedMcqSetId, setSelectedMcqSetId] = useState('');
  const [selectedDocId, setSelectedDocId] = useState('');
  const [title, setTitle] = useState('');
  const [questionCount, setQuestionCount] = useState('5');
  const [durationMinutes, setDurationMinutes] = useState('15');
  const [formError, setFormError] = useState('');

  const [activeTestId, setActiveTestId] = useState(null);
  const [draftAnswers, setDraftAnswers] = useState([]);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const autoSubmittedRef = useRef(null);

  const { data: mcqRes } = useMcqsQuery({ limit: 50 });
  const mcqSets = useMemo(() => mcqRes?.data || [], [mcqRes]);

  const { data: docsRes } = useDocumentsQuery({ status: 'ready', limit: 100 });
  const readyDocs = useMemo(
    () => (docsRes?.data || []).filter((d) => d.status === 'ready'),
    [docsRes],
  );

  const {
    data: testsRes,
    isLoading: testsLoading,
    error: testsError,
    refetch: refetchTests,
  } = useMockTestsQuery({ limit: 30 });
  const mockTests = useMemo(() => testsRes?.data || [], [testsRes]);

  const { data: activeTest } = useMockTestDetailQuery(activeTestId);

  const createMutation = useCreateMockTest();
  const saveMutation = useSaveMockAnswers();
  const submitMutation = useSubmitMockTest();

  const effectiveMcqId = selectedMcqSetId || mcqSets[0]?.id || '';
  const effectiveDocId = selectedDocId || readyDocs[0]?.id || '';

  // Hydrate draft answers & countdown whenever active test changes
  useEffect(() => {
    if (!activeTest) return;
    setDraftAnswers(
      Array.isArray(activeTest.answers)
        ? activeTest.answers
        : (activeTest.questions || []).map(() => -1),
    );
    if (activeTest.status === 'in_progress' && activeTest.expiresAt) {
      const remaining = Math.max(
        0,
        Math.floor((new Date(activeTest.expiresAt).getTime() - Date.now()) / 1000),
      );
      setSecondsLeft(remaining);
    } else {
      setSecondsLeft(0);
    }
  }, [activeTest?.id, activeTest?.status, activeTest?.expiresAt]);

  // Live countdown ticker synced with server expiresAt + automatic submit at 00:00
  useEffect(() => {
    if (!activeTest || activeTest.status !== 'in_progress' || !activeTest.expiresAt) {
      return undefined;
    }

    const expiresMs = new Date(activeTest.expiresAt).getTime();
    const tick = () => {
      const remaining = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (
        remaining <= 0 &&
        autoSubmittedRef.current !== activeTest.id &&
        !submitMutation.isPending
      ) {
        autoSubmittedRef.current = activeTest.id;
        submitMutation
          .mutateAsync({ id: activeTest.id, answers: draftAnswers })
          .then(() => {
            toast.success('Time is up! Your mock test was submitted automatically.');
          })
          .catch(() => {
            refetchTests();
          });
      }
    };

    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [activeTest, draftAnswers, submitMutation, toast, refetchTests]);

  async function handleStartTest(event) {
    event.preventDefault();
    setFormError('');

    const dur = Number.parseInt(durationMinutes, 10);
    const qCount = Number.parseInt(questionCount, 10);
    if (!Number.isInteger(dur) || dur < 5 || dur > 180) {
      setFormError('Duration must be between 5 and 180 minutes.');
      return;
    }
    if (!Number.isInteger(qCount) || qCount < 3 || qCount > 25) {
      setFormError('Question count must be between 3 and 25.');
      return;
    }

    const payload = {
      durationMinutes: dur,
      questionCount: qCount,
      ...(title.trim() ? { title: title.trim() } : {}),
    };

    if (sourceType === 'mcq') {
      if (!effectiveMcqId) {
        setFormError('Select an existing MCQ set or switch source to a ready PDF.');
        return;
      }
      payload.mcqSetId = effectiveMcqId;
    } else {
      if (!effectiveDocId) {
        setFormError('Select a ready PDF document to generate mock test questions.');
        return;
      }
      payload.documentId = effectiveDocId;
    }

    try {
      const created = await createMutation.mutateAsync(payload);
      autoSubmittedRef.current = null;
      setActiveTestId(created.id);
      setDraftAnswers(created.answers || []);
      setTitle('');
      toast.success('Mock test started! Timer is enforced by the server.');
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Could not start mock test.'));
    }
  }

  function handleSelectOption(qIndex, optIndex) {
    setDraftAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = optIndex;
      return next;
    });
  }

  async function handleSaveDraft() {
    if (!activeTest || activeTest.status !== 'in_progress') return;
    try {
      await saveMutation.mutateAsync({ id: activeTest.id, answers: draftAnswers });
      toast.success('Draft answers saved.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to save draft answers.'));
      refetchTests();
    }
  }

  async function handleSubmitTest() {
    if (!activeTest || activeTest.status !== 'in_progress') return;
    autoSubmittedRef.current = activeTest.id;
    try {
      await submitMutation.mutateAsync({ id: activeTest.id, answers: draftAnswers });
      toast.success('Mock test submitted and graded!');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to submit mock test.'));
    }
  }

  const resultsByIndex = useMemo(() => {
    const map = new Map();
    if (Array.isArray(activeTest?.results)) {
      for (const r of activeTest.results) map.set(r.index, r);
    }
    return map;
  }, [activeTest?.results]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Mock Tests</h2>
          <p className="text-xs text-slate-400">
            Practice under real exam timing with server-enforced deadlines, auto-submit, and full
            explanation review after submission.
          </p>
        </div>
        {activeTest && (
          <Button variant="secondary" size="sm" onClick={() => setActiveTestId(null)}>
            Back to All Tests
          </Button>
        )}
      </div>

      {/* Active Test Runner or Review Screen */}
      {activeTest ? (
        <Card className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700/40 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-white">{activeTest.title}</h3>
                {activeTest.status === 'submitted' ? (
                  <Badge tone="emerald">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Submitted
                  </Badge>
                ) : (
                  <Badge tone="blue">In progress</Badge>
                )}
                {activeTest.autoSubmitted && <Badge tone="amber">Auto-submitted</Badge>}
              </div>
              <p className="text-xs text-slate-400">
                {activeTest.total} questions · {activeTest.durationMinutes} minutes
                {activeTest.documentName ? ` · ${activeTest.documentName}` : ''}
              </p>
            </div>

            {activeTest.status === 'in_progress' ? (
              <div className="flex items-center gap-3">
                <div
                  role="timer"
                  aria-live="off"
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-sm font-semibold',
                    secondsLeft <= 60
                      ? 'border-rose-500/50 bg-rose-950/40 text-rose-200'
                      : 'border-blue-500/40 bg-blue-500/15 text-blue-200',
                  )}
                >
                  <Timer className="h-4 w-4" aria-hidden="true" />
                  {formatCountdown(secondsLeft)}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleSaveDraft}
                  loading={saveMutation.isPending}
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  Save Draft
                </Button>
                <Button
                  size="sm"
                  onClick={handleSubmitTest}
                  loading={submitMutation.isPending}
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Submit Test
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-2 text-right">
                <p className="text-lg font-bold text-emerald-300">
                  {activeTest.score}/{activeTest.total} ({activeTest.percentage}%)
                </p>
                <p className="text-[11px] text-emerald-200/80">
                  Submitted {formatDateTime(activeTest.submittedAt, timezone)}
                </p>
              </div>
            )}
          </div>

          <div className="mt-5 space-y-5">
            {(activeTest.questions || []).map((q, qIdx) => {
              const selected = draftAnswers[qIdx] ?? -1;
              const graded = activeTest.status === 'submitted' ? resultsByIndex.get(qIdx) : null;
              return (
                <div
                  key={qIdx}
                  className={cn(
                    'rounded-xl border p-4',
                    graded
                      ? graded.isCorrect
                        ? 'border-emerald-500/35 bg-emerald-950/15'
                        : 'border-rose-500/35 bg-rose-950/15'
                      : 'border-slate-700/40 bg-[#0b1120]/60',
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-medium text-white">
                      <span className="mr-2 text-blue-400">Q{qIdx + 1}.</span>
                      {q.question}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <Badge tone="slate">p.{q.page}</Badge>
                      {graded && (
                        <Badge tone={graded.isCorrect ? 'emerald' : 'rose'}>
                          {graded.isCorrect ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <XCircle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {graded.isCorrect ? 'Correct' : 'Incorrect'}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {(q.options || []).map((opt, optIdx) => {
                      const isChosen = selected === optIdx;
                      const isCorrectOption =
                        activeTest.status === 'submitted' && q.correctIndex === optIdx;
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={activeTest.status !== 'in_progress'}
                          onClick={() => handleSelectOption(qIdx, optIdx)}
                          aria-pressed={isChosen}
                          className={cn(
                            'rounded-lg border px-3 py-2 text-left text-xs transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/50',
                            activeTest.status === 'submitted'
                              ? isCorrectOption
                                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-100'
                                : isChosen
                                  ? 'border-rose-500/60 bg-rose-500/15 text-rose-100'
                                  : 'border-slate-700/40 bg-[#0b1120] text-slate-400'
                              : isChosen
                                ? 'border-blue-500/70 bg-blue-500/20 text-blue-100'
                                : 'border-slate-700/50 bg-[#0b1120] text-slate-200 hover:border-slate-500',
                          )}
                        >
                          <span className="mr-2 font-semibold text-slate-400">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          {opt}
                        </button>
                      );
                    })}
                  </div>

                  {activeTest.status === 'submitted' && q.explanation && (
                    <p className="mt-3 rounded-lg border border-slate-700/40 bg-[#0b1120]/80 px-3 py-2 text-xs text-slate-300">
                      <strong className="text-slate-100">Explanation:</strong> {q.explanation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader
              title="Start a Timed Mock Test"
              subtitle="Clone questions from an existing MCQ set or generate fresh questions from a ready PDF."
            />
            <form onSubmit={handleStartTest} className="space-y-4 p-5" noValidate>
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Field label="Question Source" htmlFor="mock-source-type">
                  <Select
                    id="mock-source-type"
                    value={sourceType}
                    onChange={(e) => {
                      setSourceType(e.target.value);
                      setFormError('');
                    }}
                  >
                    <option value="mcq">Existing MCQ Set</option>
                    <option value="pdf">Ready PDF Document</option>
                  </Select>
                </Field>

                {sourceType === 'mcq' ? (
                  <Field label="MCQ Set" htmlFor="mock-mcq-set" required>
                    <Select
                      id="mock-mcq-set"
                      value={effectiveMcqId}
                      onChange={(e) => setSelectedMcqSetId(e.target.value)}
                      disabled={mcqSets.length === 0}
                    >
                      {mcqSets.length === 0 ? (
                        <option value="">No MCQ sets yet</option>
                      ) : (
                        mcqSets.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title} ({s.questions?.length || 0} Q)
                          </option>
                        ))
                      )}
                    </Select>
                  </Field>
                ) : (
                  <Field label="PDF Document" htmlFor="mock-doc" required>
                    <Select
                      id="mock-doc"
                      value={effectiveDocId}
                      onChange={(e) => setSelectedDocId(e.target.value)}
                      disabled={readyDocs.length === 0}
                    >
                      {readyDocs.length === 0 ? (
                        <option value="">No ready PDFs</option>
                      ) : (
                        readyDocs.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.pageCount}p)
                          </option>
                        ))
                      )}
                    </Select>
                  </Field>
                )}

                <Field label="Questions (3–25)" htmlFor="mock-q-count" required>
                  <Input
                    id="mock-q-count"
                    type="number"
                    min={3}
                    max={25}
                    value={questionCount}
                    onChange={(e) => setQuestionCount(e.target.value)}
                  />
                </Field>

                <Field label="Duration (min)" htmlFor="mock-duration" required>
                  <Input
                    id="mock-duration"
                    type="number"
                    min={5}
                    max={180}
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                  />
                </Field>
              </div>

              <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
                <Field label="Custom Title (optional)" htmlFor="mock-title">
                  <Input
                    id="mock-title"
                    placeholder="e.g. OS Midterm Practice Run"
                    maxLength={160}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </Field>

                <Button type="submit" loading={createMutation.isPending}>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Start Mock Test
                </Button>
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                >
                  {formError}
                </p>
              )}
            </form>
          </Card>

          <div className="space-y-3">
            <h3 className="text-base font-semibold text-white">Your Mock Tests</h3>
            {testsLoading ? (
              <LoadingSkeleton rows={3} />
            ) : testsError ? (
              <ErrorState title="Could not load mock tests" error={testsError} onRetry={refetchTests} />
            ) : mockTests.length === 0 ? (
              <EmptyState
                icon={ClipboardCheck}
                title="No mock tests yet"
                description="Start a timed mock test above from an existing MCQ set or ready PDF."
              />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {mockTests.map((test) => (
                  <Card key={test.id} className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <h4 className="truncate text-sm font-semibold text-white">{test.title}</h4>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={test.status === 'submitted' ? 'emerald' : 'blue'}>
                            {test.status === 'submitted' ? 'Submitted' : 'In progress'}
                          </Badge>
                          {test.autoSubmitted && <Badge tone="amber">Auto-submitted</Badge>}
                          <Badge tone="slate">{test.total} questions</Badge>
                          <Badge tone="slate">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {test.durationMinutes}m
                          </Badge>
                        </div>
                      </div>

                      {test.status === 'submitted' && test.score !== null && (
                        <div className="text-right">
                          <p className="text-base font-bold text-emerald-300">
                            {test.score}/{test.total}
                          </p>
                          <p className="text-[11px] text-slate-400">{test.percentage}%</p>
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/40 pt-3">
                      <span className="flex items-center gap-1.5 text-xs text-slate-400">
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatDateTime(test.startedAt, timezone)}
                      </span>
                      <Button
                        size="sm"
                        variant={test.status === 'submitted' ? 'secondary' : 'primary'}
                        onClick={() => setActiveTestId(test.id)}
                      >
                        {test.status === 'submitted' ? 'Review Answers' : 'Resume Test'}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default MockTestsPage;
