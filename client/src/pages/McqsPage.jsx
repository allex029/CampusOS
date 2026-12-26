import { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  HelpCircle,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useDocumentsQuery } from '../hooks/useRag.js';
import {
  useDeleteMcq,
  useGenerateMcqs,
  useMcqsQuery,
  useScoreMcq,
} from '../hooks/useMcqs.js';
import { formatDateTime } from '../utils/date.js';
import { extractErrorMessage } from '../utils/format.js';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

function getScoreTone(percentage) {
  if (percentage >= 75) return 'emerald';
  if (percentage >= 50) return 'amber';
  return 'rose';
}

function getLatestAttempt(mcqSet) {
  const attempts = mcqSet?.attempts;
  if (!Array.isArray(attempts) || attempts.length === 0) return null;
  return attempts[attempts.length - 1];
}

function formatAttemptBadge(attempt) {
  if (!attempt || !attempt.total) return null;
  const pct = Number(((attempt.score / attempt.total) * 100).toFixed(0));
  return { label: `${attempt.score}/${attempt.total} (${pct}%)`, tone: getScoreTone(pct) };
}

export function McqsPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();

  const [selectedDocId, setSelectedDocId] = useState('');
  const [questionCount, setQuestionCount] = useState(5);
  const [filterDocId, setFilterDocId] = useState('');
  const [activeSetId, setActiveSetId] = useState(null);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [scoreResult, setScoreResult] = useState(null);
  const [formError, setFormError] = useState('');
  const [deletingSet, setDeletingSet] = useState(null);

  const {
    data: docsRes,
    isLoading: docsLoading,
    error: docsError,
    refetch: refetchDocs,
  } = useDocumentsQuery({ status: 'ready', limit: 100 });
  const readyDocs = useMemo(() => docsRes?.data || [], [docsRes]);

  const effectiveDocId = useMemo(() => {
    if (selectedDocId && readyDocs.some((d) => d.id === selectedDocId)) {
      return selectedDocId;
    }
    return readyDocs[0]?.id || '';
  }, [readyDocs, selectedDocId]);

  const listParams = useMemo(
    () => ({
      limit: 50,
      ...(filterDocId ? { documentId: filterDocId } : {}),
    }),
    [filterDocId],
  );
  const {
    data: mcqsRes,
    isLoading: mcqsLoading,
    error: mcqsError,
    refetch: refetchMcqs,
  } = useMcqsQuery(listParams);
  const mcqSets = useMemo(() => mcqsRes?.data || [], [mcqsRes]);

  const activeSet = useMemo(() => {
    if (!activeSetId) return mcqSets[0] || null;
    return mcqSets.find((item) => item.id === activeSetId) || mcqSets[0] || null;
  }, [activeSetId, mcqSets]);

  const generateMcqs = useGenerateMcqs();
  const scoreMcq = useScoreMcq();
  const deleteMcq = useDeleteMcq();

  const questions = useMemo(() => activeSet?.questions || [], [activeSet]);
  const answeredCount = useMemo(
    () => questions.filter((_, idx) => selectedAnswers[idx] !== undefined).length,
    [questions, selectedAnswers],
  );

  const resultByIndex = useMemo(() => {
    if (!scoreResult?.results) return new Map();
    return new Map(scoreResult.results.map((r) => [r.index, r]));
  }, [scoreResult]);

  function selectQuizSet(mcqSet) {
    setActiveSetId(mcqSet.id);
    setSelectedAnswers({});
    setScoreResult(null);
  }

  function resetQuizRunner() {
    setSelectedAnswers({});
    setScoreResult(null);
  }

  function handleOptionSelect(questionIndex, optionIndex) {
    if (scoreResult) return;
    setSelectedAnswers((prev) => ({
      ...prev,
      [questionIndex]: optionIndex,
    }));
  }

  async function handleGenerate(event) {
    event.preventDefault();
    setFormError('');

    if (!effectiveDocId) {
      setFormError('Please select a processed PDF document first.');
      return;
    }

    const parsedCount = Number.parseInt(String(questionCount), 10);
    if (!Number.isFinite(parsedCount) || parsedCount < 3 || parsedCount > 15) {
      setFormError('Question count must be a whole number between 3 and 15.');
      return;
    }

    try {
      const created = await generateMcqs.mutateAsync({
        documentId: effectiveDocId,
        count: parsedCount,
      });
      toast.success(`Generated ${created.questions?.length || parsedCount} MCQs.`);
      setActiveSetId(created.id);
      setSelectedAnswers({});
      setScoreResult(null);
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Could not generate MCQs. Please try again.'));
    }
  }

  async function handleSubmitQuiz(event) {
    event.preventDefault();
    if (!activeSet) return;

    const answers = questions.map((_, idx) =>
      selectedAnswers[idx] === undefined ? -1 : selectedAnswers[idx],
    );

    try {
      const result = await scoreMcq.mutateAsync({
        id: activeSet.id,
        answers,
      });
      setScoreResult(result);
      toast.success(`Quiz scored: ${result.score}/${result.total} (${result.percentage}%).`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not submit quiz answers.'));
    }
  }

  async function handleConfirmDelete() {
    if (!deletingSet) return;
    try {
      await deleteMcq.mutateAsync(deletingSet.id);
      toast.success('MCQ set deleted.');
      if (activeSet?.id === deletingSet.id) {
        setActiveSetId(null);
        setSelectedAnswers({});
        setScoreResult(null);
      }
      setDeletingSet(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete MCQ set.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">MCQ Quiz Generator</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Generate grounded multiple-choice quizzes from your uploaded PDFs with source page
            references.
          </p>
        </div>
        <Badge tone="purple">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          AI Study Tool
        </Badge>
      </div>

      {/* Generator panel */}
      <Card>
        <CardHeader
          title="Generate New MCQ Set"
          subtitle="Choose a ready PDF document and the number of questions (3–15)."
        />
        <div className="p-5">
          {docsLoading ? (
            <LoadingSkeleton rows={1} />
          ) : docsError ? (
            <ErrorState
              title="Could not load your documents"
              error={docsError}
              onRetry={refetchDocs}
            />
          ) : readyDocs.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No ready PDFs available"
              description="Upload and process a text-searchable PDF in Notes & Chat before generating MCQs."
            />
          ) : (
            <form onSubmit={handleGenerate} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-12 md:items-end">
                <div className="md:col-span-7">
                  <Field label="Source Document" htmlFor="mcq-document-select" required>
                    <Select
                      id="mcq-document-select"
                      aria-label="Source document"
                      value={effectiveDocId}
                      onChange={(e) => setSelectedDocId(e.target.value)}
                      required
                    >
                      {readyDocs.map((doc) => (
                        <option key={doc.id} value={doc.id}>
                          {doc.name}
                          {doc.pageCount ? ` (${doc.pageCount} pages)` : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <div className="md:col-span-2">
                  <Field label="Questions (3–15)" htmlFor="mcq-question-count" required>
                    <Input
                      id="mcq-question-count"
                      aria-label="Number of questions"
                      type="number"
                      min={3}
                      max={15}
                      step={1}
                      value={questionCount}
                      onChange={(e) => setQuestionCount(e.target.value)}
                      required
                    />
                  </Field>
                </div>

                <div className="md:col-span-3">
                  <Button
                    type="submit"
                    className="w-full"
                    loading={generateMcqs.isPending}
                    disabled={!effectiveDocId}
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    Generate MCQs
                  </Button>
                </div>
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
          )}
        </div>
      </Card>

      {/* Saved sets + Quiz runner */}
      {mcqsLoading ? (
        <LoadingSkeleton rows={4} />
      ) : mcqsError ? (
        <ErrorState title="Could not load MCQ sets" error={mcqsError} onRetry={refetchMcqs} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Saved MCQ Sets Sidebar */}
          <Card className="lg:col-span-4">
            <CardHeader
              title="Saved Quiz Sets"
              subtitle={`${mcqSets.length} set${mcqSets.length === 1 ? '' : 's'}`}
            />
            <div className="space-y-4 p-4">
              <Field label="Filter by Document" htmlFor="mcq-filter-doc">
                <Select
                  id="mcq-filter-doc"
                  aria-label="Filter saved MCQ sets by document"
                  value={filterDocId}
                  onChange={(e) => setFilterDocId(e.target.value)}
                >
                  <option value="">All documents</option>
                  {readyDocs.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.name}
                    </option>
                  ))}
                </Select>
              </Field>

              {mcqSets.length === 0 ? (
                <EmptyState
                  icon={HelpCircle}
                  title="No MCQ sets yet"
                  description="Generate your first quiz above to start practicing."
                  className="py-8"
                />
              ) : (
                <ul className="space-y-2" aria-label="Saved MCQ sets">
                  {mcqSets.map((item) => {
                    const isSelected = activeSet?.id === item.id;
                    const latestAttempt = getLatestAttempt(item);
                    const attemptBadge = formatAttemptBadge(latestAttempt);
                    return (
                      <li key={item.id}>
                        <div
                          className={`group flex items-start justify-between gap-2 rounded-xl border p-3 transition-colors ${
                            isSelected
                              ? 'border-blue-500/60 bg-blue-500/10'
                              : 'border-slate-700/40 bg-[#0b1120]/60 hover:border-slate-600/70'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => selectQuizSet(item)}
                            aria-current={isSelected ? 'true' : undefined}
                            className="min-w-0 flex-1 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          >
                            <p className="truncate text-sm font-semibold text-white">
                              {item.title}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-slate-400">
                              {item.documentName}
                            </p>
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <Badge tone="blue">{item.questions?.length || 0} Qs</Badge>
                              {attemptBadge && (
                                <Badge tone={attemptBadge.tone}>{attemptBadge.label}</Badge>
                              )}
                            </div>
                          </button>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${item.title}`}
                            className="shrink-0 hover:text-rose-400"
                            onClick={() => setDeletingSet(item)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </Card>

          {/* Quiz Runner */}
          <Card className="lg:col-span-8">
            {!activeSet ? (
              <div className="p-6">
                <EmptyState
                  icon={ClipboardCheck}
                  title="Select or generate a quiz"
                  description="Pick a saved MCQ set on the left or generate a new quiz from your notes to begin."
                />
              </div>
            ) : (
              <>
                <CardHeader
                  title={activeSet.title}
                  subtitle={`${activeSet.documentName} · ${questions.length} questions`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      {activeSet.attempts?.length > 0 && (
                        <Badge tone="slate">
                          {activeSet.attempts.length} attempt
                          {activeSet.attempts.length === 1 ? '' : 's'}
                        </Badge>
                      )}
                      {scoreResult && (
                        <Button variant="secondary" size="sm" onClick={resetQuizRunner}>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Retake
                        </Button>
                      )}
                    </div>
                  }
                />

                <form onSubmit={handleSubmitQuiz} className="space-y-5 p-5">
                  {/* Score summary banner */}
                  {scoreResult && (
                    <div
                      role="status"
                      aria-live="polite"
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
                        scoreResult.percentage >= 75
                          ? 'border-emerald-500/40 bg-emerald-950/30'
                          : scoreResult.percentage >= 50
                            ? 'border-amber-500/40 bg-amber-950/30'
                            : 'border-rose-500/40 bg-rose-950/30'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900/60">
                          <Trophy className="h-5 w-5 text-amber-400" aria-hidden="true" />
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-white">
                            Score: {scoreResult.score} / {scoreResult.total}
                          </p>
                          <p className="text-xs text-slate-300">
                            Review explanations and source page badges below.
                          </p>
                        </div>
                      </div>
                      <Badge tone={getScoreTone(scoreResult.percentage)} className="text-sm px-3 py-1">
                        {scoreResult.percentage}%
                      </Badge>
                    </div>
                  )}

                  {/* Questions */}
                  <div className="space-y-4">
                    {questions.map((q, qIdx) => {
                      const feedback = resultByIndex.get(qIdx);
                      const chosen = selectedAnswers[qIdx];
                      return (
                        <fieldset
                          key={`${activeSet.id}-q-${qIdx}`}
                          className={`rounded-xl border p-4 transition-colors ${
                            feedback
                              ? feedback.isCorrect
                                ? 'border-emerald-500/40 bg-emerald-950/15'
                                : 'border-rose-500/40 bg-rose-950/15'
                              : 'border-slate-700/40 bg-[#0b1120]/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <legend className="text-sm font-medium leading-relaxed text-white">
                              <span className="mr-1.5 text-blue-400">Q{qIdx + 1}.</span>
                              {q.question}
                            </legend>
                            <div className="flex items-center gap-1.5">
                              {feedback && (
                                <Badge tone={feedback.isCorrect ? 'emerald' : 'rose'}>
                                  {feedback.isCorrect ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                      Correct
                                    </>
                                  ) : (
                                    <>
                                      <XCircle className="h-3 w-3" aria-hidden="true" />
                                      {feedback.selectedIndex === -1 ? 'Skipped' : 'Incorrect'}
                                    </>
                                  )}
                                </Badge>
                              )}
                              {feedback && (
                                <Badge tone="purple">
                                  <BookOpen className="h-3 w-3" aria-hidden="true" />
                                  Page {feedback.page}
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="mt-3 space-y-2">
                            {q.options.map((opt, oIdx) => {
                              const inputId = `mcq-${activeSet.id}-q${qIdx}-opt${oIdx}`;
                              const isChecked = chosen === oIdx;
                              const isCorrectOpt = feedback && feedback.correctIndex === oIdx;
                              const isWrongSelected =
                                feedback && feedback.selectedIndex === oIdx && !feedback.isCorrect;

                              let optionClass =
                                'border-slate-700/50 bg-[#111a2e] text-slate-200 hover:border-slate-500';
                              if (isCorrectOpt) {
                                optionClass =
                                  'border-emerald-500/60 bg-emerald-500/15 text-emerald-100';
                              } else if (isWrongSelected) {
                                optionClass = 'border-rose-500/60 bg-rose-500/15 text-rose-100';
                              } else if (isChecked) {
                                optionClass = 'border-blue-500 bg-blue-500/15 text-white';
                              }

                              return (
                                <label
                                  key={inputId}
                                  htmlFor={inputId}
                                  className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors ${optionClass} ${
                                    scoreResult ? 'cursor-default' : ''
                                  }`}
                                >
                                  <input
                                    id={inputId}
                                    type="radio"
                                    name={`mcq-question-${qIdx}`}
                                    value={oIdx}
                                    checked={isChecked}
                                    disabled={Boolean(scoreResult)}
                                    onChange={() => handleOptionSelect(qIdx, oIdx)}
                                    className="mt-0.5 h-4 w-4 accent-blue-500 focus:ring-2 focus:ring-blue-500"
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="mr-1.5 font-semibold text-slate-400">
                                      {OPTION_LETTERS[oIdx] || oIdx + 1}.
                                    </span>
                                    {opt}
                                  </span>
                                </label>
                              );
                            })}
                          </div>

                          {feedback && feedback.explanation && (
                            <p className="mt-3 rounded-lg border border-slate-700/40 bg-[#111a2e]/80 px-3 py-2 text-xs leading-relaxed text-slate-300">
                              <span className="font-semibold text-slate-200">Explanation: </span>
                              {feedback.explanation}
                            </p>
                          )}
                        </fieldset>
                      );
                    })}
                  </div>

                  {/* Submit controls */}
                  {!scoreResult && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700/40 pt-4">
                      <span className="text-xs text-slate-400">
                        {answeredCount} of {questions.length} answered
                      </span>
                      <Button type="submit" loading={scoreMcq.isPending}>
                        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                        Submit Quiz
                      </Button>
                    </div>
                  )}

                  {/* Recent Attempts */}
                  {activeSet.attempts?.length > 0 && (
                    <div className="border-t border-slate-700/40 pt-4">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Previous Attempts
                      </h3>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {activeSet.attempts
                          .slice(-5)
                          .reverse()
                          .map((att, idx) => {
                            const attPct = Number(((att.score / att.total) * 100).toFixed(0));
                            return (
                              <Badge
                                key={`${att.submittedAt}-${idx}`}
                                tone={getScoreTone(attPct)}
                                title={formatDateTime(att.submittedAt, timezone)}
                              >
                                {att.score}/{att.total} ({attPct}%)
                              </Badge>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </form>
              </>
            )}
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingSet)}
        onClose={() => setDeletingSet(null)}
        onConfirm={handleConfirmDelete}
        title="Delete MCQ set?"
        description={
          deletingSet
            ? `Delete "${deletingSet.title}" and all saved quiz attempts? This cannot be undone.`
            : ''
        }
        loading={deleteMcq.isPending}
      />
    </div>
  );
}

export default McqsPage;
