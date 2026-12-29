import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Layers,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { studyToolsApi } from '../api/studyTools.api.js';
import { useToast } from '../context/ToastContext.jsx';
import { useDocumentsQuery } from '../hooks/useRag.js';
import {
  useDeleteFlashcard,
  useFlashcardsQuery,
  useGenerateFlashcards,
  useReviewFlashcard,
} from '../hooks/useFlashcards.js';
import { formatRelativeTime } from '../utils/date.js';
import { cn, extractErrorMessage } from '../utils/format.js';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader, StatCard } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

const CONFIDENCE_OPTIONS = [
  {
    value: 'again',
    label: 'Again',
    interval: '+10m',
    className:
      'border-rose-500/40 bg-rose-500/12 text-rose-200 hover:bg-rose-500/25 focus-visible:ring-rose-500/50',
  },
  {
    value: 'hard',
    label: 'Hard',
    interval: '+1d',
    className:
      'border-amber-500/40 bg-amber-500/12 text-amber-200 hover:bg-amber-500/25 focus-visible:ring-amber-500/50',
  },
  {
    value: 'good',
    label: 'Good',
    interval: '+3d+',
    className:
      'border-blue-500/40 bg-blue-500/12 text-blue-200 hover:bg-blue-500/25 focus-visible:ring-blue-500/50',
  },
  {
    value: 'easy',
    label: 'Easy',
    interval: '+7d+',
    className:
      'border-emerald-500/40 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/25 focus-visible:ring-emerald-500/50',
  },
];

const CONFIDENCE_TONE = {
  again: 'rose',
  hard: 'amber',
  good: 'blue',
  easy: 'emerald',
};

function isCardDue(card, nowMs) {
  if (!card?.nextReviewAt) return true;
  return new Date(card.nextReviewAt).getTime() <= nowMs;
}

export function FlashcardsPage() {
  const { toast } = useToast();

  const [selectedDocId, setSelectedDocId] = useState('');
  const [count, setCount] = useState(8);
  const [generateError, setGenerateError] = useState('');

  const [documentFilter, setDocumentFilter] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [deckIndex, setDeckIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [exporting, setExporting] = useState(false);

  const { data: docsRes, isLoading: docsLoading } = useDocumentsQuery({
    status: 'ready',
    limit: 100,
  });

  const readyDocuments = useMemo(
    () => (docsRes?.data || []).filter((d) => d.status === 'ready'),
    [docsRes],
  );

  const effectiveSelectedDocId = selectedDocId || readyDocuments[0]?.id || '';

  const queryParams = useMemo(
    () => ({
      page,
      limit: 50,
      sortBy: 'createdAt',
      sortOrder: 'desc',
      ...(documentFilter ? { documentId: documentFilter } : {}),
      ...(dueOnly ? { dueOnly: true } : {}),
    }),
    [page, documentFilter, dueOnly],
  );

  const { data, isLoading, error, refetch } = useFlashcardsQuery(queryParams);
  const cards = useMemo(() => data?.data || [], [data]);
  const pagination = data?.pagination;

  const generateMutation = useGenerateFlashcards();
  const reviewMutation = useReviewFlashcard();
  const deleteMutation = useDeleteFlashcard();

  const nowMs = Date.now();
  const dueCount = useMemo(() => cards.filter((c) => isCardDue(c, nowMs)).length, [cards, nowMs]);
  const reviewedCount = useMemo(() => cards.filter((c) => (c.reviewCount || 0) > 0).length, [cards]);

  const safeDeckIndex = cards.length === 0 ? 0 : Math.min(deckIndex, cards.length - 1);
  const activeCard = cards[safeDeckIndex] || null;

  async function handleGenerate(event) {
    event.preventDefault();
    setGenerateError('');

    if (!effectiveSelectedDocId) {
      setGenerateError('Please select a processed PDF document.');
      return;
    }

    const parsedCount = Number(count);
    if (!Number.isInteger(parsedCount) || parsedCount < 3 || parsedCount > 20) {
      setGenerateError('Card count must be a whole number between 3 and 20.');
      return;
    }

    try {
      const created = await generateMutation.mutateAsync({
        documentId: effectiveSelectedDocId,
        count: parsedCount,
      });
      const createdCount = Array.isArray(created) ? created.length : parsedCount;
      toast.success(`Generated ${createdCount} flashcards.`);
      setDeckIndex(0);
      setIsFlipped(false);
      setPage(1);
    } catch (err) {
      const message = extractErrorMessage(err, 'Could not generate flashcards.');
      setGenerateError(message);
      toast.error(message);
    }
  }

  async function handleReview(confidence) {
    if (!activeCard || reviewMutation.isPending) return;
    try {
      const updated = await reviewMutation.mutateAsync({
        id: activeCard.id,
        confidence,
      });
      const nextHint = updated?.nextReviewAt
        ? `Next review ${formatRelativeTime(updated.nextReviewAt).toLowerCase()}.`
        : 'Review recorded.';
      toast.success(`Marked "${confidence}". ${nextHint}`);
      setIsFlipped(false);
      if (!dueOnly && cards.length > 1) {
        setDeckIndex((prev) => (prev + 1) % cards.length);
      }
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not save review.'));
    }
  }

  async function handleExportPdf() {
    setExporting(true);
    try {
      await studyToolsApi.exportFlashcardsPdf(documentFilter || undefined);
      toast.success('Flashcards PDF downloaded.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to export flashcards PDF.'));
    } finally {
      setExporting(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteMutation.mutateAsync(deleting.id);
      toast.success('Flashcard deleted.');
      setDeleting(null);
      setIsFlipped(false);
      setDeckIndex((prev) => Math.max(0, prev >= cards.length - 1 ? prev - 1 : prev));
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete flashcard.'));
    }
  }

  function handlePrevCard() {
    if (cards.length <= 1) return;
    setIsFlipped(false);
    setDeckIndex((prev) => (prev - 1 + cards.length) % cards.length);
  }

  function handleNextCard() {
    if (cards.length <= 1) return;
    setIsFlipped(false);
    setDeckIndex((prev) => (prev + 1) % cards.length);
  }

  function handleJumpToCard(index) {
    setDeckIndex(index);
    setIsFlipped(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Flashcards</h2>
          <p className="text-xs text-slate-400">
            Generate AI flashcards grounded in your PDFs and revise with spaced repetition.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={exporting}
            disabled={cards.length === 0}
            onClick={handleExportPdf}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export PDF
          </Button>
          <Link
            to="/notes-chat"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/50 bg-[#17233d] px-3 text-xs font-medium text-slate-200 transition-colors hover:bg-[#1e2e4f]"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            Manage Notes
          </Link>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Cards in view"
          value={pagination?.total ?? cards.length}
          hint={dueOnly ? 'Due for review' : 'Saved flashcards'}
          icon={Layers}
          accent="blue"
        />
        <StatCard
          label="Due now"
          value={dueCount}
          hint={
            (pagination?.total ?? cards.length) > cards.length
              ? `On this page (${cards.length} of ${pagination.total})`
              : 'Ready for spaced review'
          }
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Reviewed"
          value={reviewedCount}
          hint={
            (pagination?.total ?? cards.length) > cards.length
              ? `On this page (${cards.length} of ${pagination.total})`
              : 'With review history'
          }
          icon={BookOpen}
          accent="emerald"
        />
      </div>

      <Card>
        <CardHeader
          title="Generate from Document"
          subtitle="Choose a ready PDF and how many flashcards (3–20) to create."
        />
        <form
          onSubmit={handleGenerate}
          className="grid gap-4 p-5 sm:grid-cols-[1fr_140px_auto] sm:items-end"
        >
          <Field label="Source PDF Document" htmlFor="flashcard-source-doc" required>
            <Select
              id="flashcard-source-doc"
              value={effectiveSelectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              disabled={docsLoading || readyDocuments.length === 0 || generateMutation.isPending}
            >
              {readyDocuments.length === 0 ? (
                <option value="">No ready PDFs available</option>
              ) : (
                readyDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                    {doc.pageCount ? ` (${doc.pageCount}p)` : ''}
                  </option>
                ))
              )}
            </Select>
          </Field>

          <Field label="Card Count" htmlFor="flashcard-count" required>
            <Input
              id="flashcard-count"
              type="number"
              min={3}
              max={20}
              step={1}
              value={count}
              onChange={(e) => setCount(e.target.value)}
              disabled={generateMutation.isPending}
            />
          </Field>

          <Button
            type="submit"
            variant="accent"
            loading={generateMutation.isPending}
            disabled={readyDocuments.length === 0 || !effectiveSelectedDocId}
            className="w-full sm:w-auto"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Generate Flashcards
          </Button>
        </form>

        {readyDocuments.length === 0 && !docsLoading && (
          <p className="border-t border-slate-700/40 px-5 py-3 text-xs text-slate-400">
            Upload and process a PDF in{' '}
            <Link to="/notes-chat" className="font-medium text-blue-400 hover:text-blue-300">
              Notes &amp; Chat
            </Link>{' '}
            before generating flashcards.
          </p>
        )}

        {generateError && (
          <p
            role="alert"
            className="mx-5 mb-5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {generateError}
          </p>
        )}
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="w-full max-w-xs">
            <Field label="Filter by Document" htmlFor="filter-flashcard-doc">
              <Select
                id="filter-flashcard-doc"
                value={documentFilter}
                onChange={(e) => {
                  setDocumentFilter(e.target.value);
                  setPage(1);
                  setDeckIndex(0);
                  setIsFlipped(false);
                }}
              >
                <option value="">All documents</option>
                {readyDocuments.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-700/50 bg-[#0b1120] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-blue-500/50">
            <input
              type="checkbox"
              checked={dueOnly}
              onChange={(e) => {
                setDueOnly(e.target.checked);
                setPage(1);
                setDeckIndex(0);
                setIsFlipped(false);
              }}
              className="h-4 w-4 rounded border-slate-600 bg-[#17233d] text-blue-500 focus:ring-blue-500/50"
            />
            <span>Due only</span>
          </label>
        </div>
      </Card>

      {isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : error ? (
        <ErrorState title="Could not load flashcards" error={error} onRetry={refetch} />
      ) : cards.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={dueOnly ? 'All caught up!' : 'No flashcards yet'}
          description={
            dueOnly
              ? 'No flashcards are currently due for review. Toggle off "Due only" to study all saved cards.'
              : 'Select a ready PDF document above and generate your first flashcard deck.'
          }
          action={
            dueOnly ? (
              <Button variant="secondary" size="sm" onClick={() => setDueOnly(false)}>
                Show all flashcards
              </Button>
            ) : null
          }
        />
      ) : (
        <>
          {activeCard && (
            <Card className="p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="blue">
                    Card {safeDeckIndex + 1} of {cards.length}
                  </Badge>
                  <Badge tone="slate">
                    {activeCard.documentName} · p.{activeCard.page}
                  </Badge>
                  {activeCard.lastConfidence && (
                    <Badge tone={CONFIDENCE_TONE[activeCard.lastConfidence] || 'slate'}>
                      Last: {activeCard.lastConfidence}
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label="Previous flashcard"
                    onClick={handlePrevCard}
                    disabled={cards.length <= 1}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="icon"
                    aria-label="Next flashcard"
                    onClick={handleNextCard}
                    disabled={cards.length <= 1}
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsFlipped((prev) => !prev)}
                aria-pressed={isFlipped}
                aria-label={
                  isFlipped
                    ? 'Flashcard answer shown. Press Enter, Space, or click to flip back to question.'
                    : 'Flashcard question shown. Press Enter, Space, or click to reveal answer.'
                }
                className={cn(
                  'group relative flex min-h-[200px] w-full flex-col items-center justify-center rounded-2xl border p-6 text-center transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/60 sm:min-h-[230px] sm:p-8',
                  isFlipped
                    ? 'border-violet-500/40 bg-gradient-to-br from-[#17203a] to-[#1e1a36]'
                    : 'border-blue-500/35 bg-gradient-to-br from-[#0f182c] to-[#15223b] hover:border-blue-400/60',
                )}
              >
                <span
                  className={cn(
                    'mb-3 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide',
                    isFlipped
                      ? 'border-violet-500/35 bg-violet-500/15 text-violet-300'
                      : 'border-blue-500/35 bg-blue-500/15 text-blue-300',
                  )}
                >
                  {isFlipped ? 'Answer' : 'Question'}
                </span>

                <p className="max-w-2xl whitespace-pre-wrap text-base font-medium leading-relaxed text-slate-100 sm:text-lg">
                  {isFlipped ? activeCard.back : activeCard.front}
                </p>

                <span className="mt-5 inline-flex items-center gap-1.5 text-xs text-slate-400 group-hover:text-slate-300">
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {isFlipped ? 'Click or press Space/Enter for question' : 'Click or press Space/Enter to flip'}
                </span>
              </button>

              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setIsFlipped((prev) => !prev)}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {isFlipped ? 'Show Question' : 'Show Answer'}
                </Button>

                <div
                  className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center"
                  role="group"
                  aria-label="Rate recall confidence"
                >
                  {CONFIDENCE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={reviewMutation.isPending}
                      onClick={() => handleReview(opt.value)}
                      className={cn(
                        'inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50',
                        opt.className,
                      )}
                    >
                      <span>{opt.label}</span>
                      <span className="opacity-75">{opt.interval}</span>
                    </button>
                  ))}
                </div>
              </div>
            </Card>
          )}

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Saved Cards</h3>
              <span className="text-xs text-slate-400">
                Showing {cards.length}
                {pagination?.total ? ` of ${pagination.total}` : ''}
              </span>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {cards.map((card, index) => {
                const due = isCardDue(card, nowMs);
                const isSelected = index === safeDeckIndex;
                return (
                  <Card
                    key={card.id}
                    className={cn(
                      'flex flex-col justify-between p-4 transition-colors',
                      isSelected && 'border-blue-500/60 bg-[#152038]',
                    )}
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge tone="slate" className="max-w-[180px] truncate">
                          p.{card.page} · {card.documentName}
                        </Badge>
                        <Badge tone={due ? 'amber' : 'emerald'}>
                          {due ? 'Due' : formatRelativeTime(card.nextReviewAt)}
                        </Badge>
                      </div>

                      <p className="text-sm font-semibold text-white">{card.front}</p>
                      <p className="line-clamp-3 text-xs leading-relaxed text-slate-400">
                        {card.back}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-700/40 pt-3">
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span>Reviews: {card.reviewCount || 0}</span>
                        {card.lastConfidence && (
                          <Badge tone={CONFIDENCE_TONE[card.lastConfidence] || 'slate'}>
                            {card.lastConfidence}
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleJumpToCard(index)}
                          aria-label={`Study flashcard: ${card.front}`}
                        >
                          Study
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="hover:text-rose-400"
                          aria-label={`Delete flashcard: ${card.front}`}
                          onClick={() => setDeleting(card)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>

            {pagination && pagination.totalPages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!pagination.hasPrev}
                  onClick={() => {
                    setPage((p) => Math.max(1, p - 1));
                    setDeckIndex(0);
                    setIsFlipped(false);
                  }}
                >
                  Previous
                </Button>
                <span className="text-xs text-slate-400">
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!pagination.hasNext}
                  onClick={() => {
                    setPage((p) => p + 1);
                    setDeckIndex(0);
                    setIsFlipped(false);
                  }}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete flashcard?"
        description={
          deleting
            ? `Delete "${deleting.front}"? This flashcard and its review history will be removed.`
            : ''
        }
        loading={deleteMutation.isPending}
      />
    </div>
  );
}

export default FlashcardsPage;
