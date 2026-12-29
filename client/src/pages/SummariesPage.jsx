import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Layers,
  ListChecks,
  Loader2,
  PauseCircle,
  RotateCcw,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { studyToolsApi } from '../api/studyTools.api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useDocumentsQuery } from '../hooks/useRag.js';
import {
  useCancelSummaryJob,
  useDeleteSummary,
  useGenerateSummary,
  useRetrySummaryJob,
  useSummariesQuery,
  useSummaryJobsQuery,
} from '../hooks/useSummaries.js';
import { formatDateTime } from '../utils/date.js';
import { cn, extractErrorMessage } from '../utils/format.js';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function formatPageRange(startPage, endPage) {
  if (!startPage) return 'All pages';
  if (!endPage || startPage === endPage) return `Page ${startPage}`;
  return `Pages ${startPage}–${endPage}`;
}

function formatPagesCovered(item) {
  if (item.pagesCovered) return `Pages covered: ${item.pagesCovered}`;
  const base =
    item.startPage === item.endPage
      ? `${item.startPage}`
      : `${item.startPage}-${item.endPage}`;
  if (item.totalDocPages > 0) return `Pages covered: ${base} of ${item.totalDocPages}`;
  return `Pages covered: ${base}`;
}

function formatEta(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s === 0) return 'Almost done';
  if (s < 60) return `~${s}s remaining`;
  const mins = Math.ceil(s / 60);
  return `~${mins} min remaining`;
}

function JobStatusBadge({ status, phase }) {
  if (status === 'queued') {
    return (
      <Badge tone="purple">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        Queued
      </Badge>
    );
  }
  if (status === 'processing') {
    return (
      <Badge tone="blue">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        {phase === 'reducing' ? 'Combining' : 'Summarizing'}
      </Badge>
    );
  }
  if (status === 'paused') {
    return (
      <Badge tone="amber">
        <PauseCircle className="h-3 w-3" aria-hidden="true" />
        Paused
      </Badge>
    );
  }
  if (status === 'completed') {
    return (
      <Badge tone="emerald">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Completed
      </Badge>
    );
  }
  if (status === 'cancelled') {
    return (
      <Badge tone="slate">
        <XCircle className="h-3 w-3" aria-hidden="true" />
        Cancelled
      </Badge>
    );
  }
  return (
    <Badge tone="rose">
      <XCircle className="h-3 w-3" aria-hidden="true" />
      Failed
    </Badge>
  );
}

export function SummariesPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();

  const [selectedDocId, setSelectedDocId] = useState('');
  const [scope, setScope] = useState('whole');
  const [startPage, setStartPage] = useState('1');
  const [endPage, setEndPage] = useState('');
  const [formError, setFormError] = useState('');
  const [filterDocId, setFilterDocId] = useState('');
  const [lastGeneratedId, setLastGeneratedId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [exportingId, setExportingId] = useState(null);

  const {
    data: docsRes,
    isLoading: docsLoading,
    error: docsError,
    refetch: refetchDocs,
  } = useDocumentsQuery({ status: 'ready', limit: 100 });

  const readyDocs = useMemo(
    () => (docsRes?.data || []).filter((d) => d.status === 'ready'),
    [docsRes],
  );

  const activeDocId = useMemo(() => {
    if (selectedDocId && readyDocs.some((d) => d.id === selectedDocId)) {
      return selectedDocId;
    }
    return readyDocs[0]?.id || '';
  }, [selectedDocId, readyDocs]);

  const selectedDoc = useMemo(
    () => readyDocs.find((d) => d.id === activeDocId) || null,
    [readyDocs, activeDocId],
  );

  const summaryParams = useMemo(
    () => ({
      limit: 50,
      sortBy: 'createdAt',
      sortOrder: 'desc',
      ...(filterDocId ? { documentId: filterDocId } : {}),
    }),
    [filterDocId],
  );

  const {
    data: summariesRes,
    isLoading: summariesLoading,
    error: summariesError,
    refetch: refetchSummaries,
  } = useSummariesQuery(summaryParams);

  const { data: jobsRes, refetch: refetchJobs } = useSummaryJobsQuery({ limit: 15 });
  const jobs = useMemo(() => jobsRes?.data || [], [jobsRes]);
  const visibleJobs = useMemo(
    () => jobs.filter((j) => ['queued', 'processing', 'paused', 'failed', 'cancelled'].includes(j.status)),
    [jobs],
  );

  // Refresh saved summaries automatically when an active background job finishes
  const prevActiveCountRef = useRef(0);
  useEffect(() => {
    const activeCount = jobs.filter((j) => ['queued', 'processing'].includes(j.status)).length;
    if (prevActiveCountRef.current > 0 && activeCount < prevActiveCountRef.current) {
      refetchSummaries();
    }
    prevActiveCountRef.current = activeCount;
  }, [jobs, refetchSummaries]);

  const summaries = summariesRes?.data || [];
  const generateSummary = useGenerateSummary();
  const cancelJob = useCancelSummaryJob();
  const retryJob = useRetrySummaryJob();
  const deleteSummary = useDeleteSummary();

  function handleScopeChange(nextScope) {
    setScope(nextScope);
    setFormError('');
    if (nextScope === 'range' && !endPage && selectedDoc?.pageCount) {
      setStartPage('1');
      setEndPage(String(Math.min(selectedDoc.pageCount, 5)));
    }
  }

  function handleDocumentChange(nextDocId) {
    setSelectedDocId(nextDocId);
    setFormError('');
    const nextDoc = readyDocs.find((d) => d.id === nextDocId);
    if (scope === 'range' && nextDoc?.pageCount) {
      setStartPage('1');
      setEndPage(String(Math.min(nextDoc.pageCount, 5)));
    }
  }

  async function handleGenerate(event) {
    event.preventDefault();
    setFormError('');

    if (!activeDocId || !selectedDoc) {
      setFormError('Please select a ready PDF document to summarize.');
      return;
    }

    const payload = {
      documentId: activeDocId,
      scope,
    };

    if (scope === 'range') {
      const startNum = Number.parseInt(startPage, 10);
      const endNum = Number.parseInt(endPage, 10);

      if (!Number.isInteger(startNum) || startNum < 1) {
        setFormError('Start page must be a whole number of at least 1.');
        return;
      }
      if (!Number.isInteger(endNum) || endNum < 1) {
        setFormError('End page must be a whole number of at least 1.');
        return;
      }
      if (endNum < startNum) {
        setFormError('End page must be greater than or equal to start page.');
        return;
      }
      if (selectedDoc.pageCount > 0 && endNum > selectedDoc.pageCount) {
        setFormError(
          `Page range cannot exceed this document's length (${selectedDoc.pageCount} page${selectedDoc.pageCount === 1 ? '' : 's'}).`,
        );
        return;
      }

      payload.startPage = startNum;
      payload.endPage = endNum;
    }

    try {
      const createdJob = await generateSummary.mutateAsync(payload);
      if (createdJob?.deduplicated) {
        toast.success('A summary job for this document and page range is already running.');
      } else if (createdJob?.status === 'completed' && createdJob?.summaryId) {
        setLastGeneratedId(createdJob.summaryId);
        toast.success(
          createdJob.cached ? 'Loaded cached summary.' : 'Summary generated and saved.',
        );
      } else {
        toast.success(
          'Summary job queued! You can leave this page and we will notify you when it is ready.',
        );
      }
      if (filterDocId && filterDocId !== activeDocId) {
        setFilterDocId('');
      }
      refetchJobs();
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Failed to start document summary.'));
    }
  }

  async function handleCancelJob(jobId) {
    try {
      await cancelJob.mutateAsync(jobId);
      toast.success('Summary job cancelled.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not cancel summary job.'));
    }
  }

  async function handleRetryJob(jobId) {
    try {
      await retryJob.mutateAsync(jobId);
      toast.success('Resuming summary job from last finished batch.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not resume summary job.'));
    }
  }

  async function handleExportPdf(item) {
    setExportingId(item.id);
    try {
      const baseName = String(item.documentName || 'summary').replace(/\.pdf$/i, '');
      await studyToolsApi.exportSummaryPdf(item.id, `${baseName}_summary.pdf`);
      toast.success('Summary PDF downloaded.');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to export summary PDF.'));
    } finally {
      setExportingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteSummary.mutateAsync(deleting.id);
      if (lastGeneratedId === deleting.id) {
        setLastGeneratedId(null);
      }
      toast.success('Summary deleted.');
      setDeleting(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete summary.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Document Summaries</h2>
          <p className="text-xs text-slate-400">
            Summarize PDFs of any length in paced background batches with automatic resume and
            notifications when ready.
          </p>
        </div>
        <Link
          to="/notes-chat"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/50 bg-[#17233d] px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-[#1e2e4f]"
        >
          <FileText className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
          Manage PDFs
        </Link>
      </div>

      <Card>
        <CardHeader
          title="Generate Summary"
          subtitle="Choose a ready document and summarize either the whole PDF or any page range."
        />
        <div className="p-5">
          {docsLoading ? (
            <LoadingSkeleton rows={2} />
          ) : docsError ? (
            <ErrorState
              title="Could not load ready documents"
              error={docsError}
              onRetry={refetchDocs}
            />
          ) : readyDocs.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="No ready PDFs available"
              description="Upload and finish processing a PDF in Notes & AI Chat before generating summaries."
              action={
                <Link
                  to="/notes-chat"
                  className="inline-flex h-8 items-center justify-center rounded-lg border border-transparent bg-[#3b82f6] px-3 text-xs font-medium text-white shadow-sm shadow-blue-950/50 transition-colors hover:bg-blue-500"
                >
                  Go to Notes &amp; AI Chat
                </Link>
              }
            />
          ) : (
            <form onSubmit={handleGenerate} className="space-y-4" noValidate>
              <div className="grid gap-4 md:grid-cols-2">
                <Field
                  label="Document"
                  htmlFor="summary-document"
                  required
                  hint={
                    selectedDoc
                      ? `${selectedDoc.pageCount} page${selectedDoc.pageCount === 1 ? '' : 's'} ready for summarization.`
                      : undefined
                  }
                >
                  <Select
                    id="summary-document"
                    value={activeDocId}
                    onChange={(e) => handleDocumentChange(e.target.value)}
                    disabled={generateSummary.isPending}
                  >
                    {readyDocs.map((doc) => (
                      <option key={doc.id} value={doc.id}>
                        {doc.name} ({doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'})
                      </option>
                    ))}
                  </Select>
                </Field>

                <fieldset className="space-y-1.5">
                  <legend className="block text-xs font-medium text-slate-300">
                    Summary Scope
                  </legend>
                  <div
                    role="radiogroup"
                    aria-label="Summary scope"
                    className="grid grid-cols-2 gap-2"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={scope === 'whole'}
                      disabled={generateSummary.isPending}
                      onClick={() => handleScopeChange('whole')}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/50 disabled:cursor-not-allowed disabled:opacity-60',
                        scope === 'whole'
                          ? 'border-blue-500/60 bg-blue-500/15 text-blue-200'
                          : 'border-slate-700/60 bg-[#0b1120] text-slate-300 hover:bg-[#17233d]',
                      )}
                    >
                      Whole document
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={scope === 'range'}
                      disabled={generateSummary.isPending}
                      onClick={() => handleScopeChange('range')}
                      className={cn(
                        'rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/50 disabled:cursor-not-allowed disabled:opacity-60',
                        scope === 'range'
                          ? 'border-violet-500/60 bg-violet-500/15 text-violet-200'
                          : 'border-slate-700/60 bg-[#0b1120] text-slate-300 hover:bg-[#17233d]',
                      )}
                    >
                      Page range
                    </button>
                  </div>
                  <p className="text-xs text-slate-400">
                    {scope === 'whole'
                      ? selectedDoc
                        ? `Summarizes all ${selectedDoc.pageCount} pages with no batch cap.`
                        : 'Summarizes the full document.'
                      : 'Choose any valid start and end page.'}
                  </p>
                </fieldset>
              </div>

              {scope === 'range' && (
                <div className="grid gap-4 rounded-xl border border-slate-700/40 bg-[#0b1120]/60 p-4 sm:grid-cols-2">
                  <Field label="Start Page" htmlFor="summary-start-page" required>
                    <Input
                      id="summary-start-page"
                      type="number"
                      min={1}
                      max={selectedDoc?.pageCount || undefined}
                      step={1}
                      inputMode="numeric"
                      value={startPage}
                      onChange={(e) => {
                        setStartPage(e.target.value);
                        setFormError('');
                      }}
                      disabled={generateSummary.isPending}
                      placeholder="1"
                    />
                  </Field>
                  <Field label="End Page" htmlFor="summary-end-page" required>
                    <Input
                      id="summary-end-page"
                      type="number"
                      min={1}
                      max={selectedDoc?.pageCount || undefined}
                      step={1}
                      inputMode="numeric"
                      value={endPage}
                      onChange={(e) => {
                        setEndPage(e.target.value);
                        setFormError('');
                      }}
                      disabled={generateSummary.isPending}
                      placeholder={selectedDoc?.pageCount ? String(selectedDoc.pageCount) : '5'}
                    />
                  </Field>
                </div>
              )}

              {formError && (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                >
                  {formError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="space-y-0.5 text-xs text-slate-400">
                  <p>
                    Runs in the background — you can leave this page and we&apos;ll notify you when
                    ready.
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Privacy notice: document text is sent to NVIDIA API for summarization (chat,
                    MCQs, and flashcards stay on Groq).
                  </p>
                </div>
                <Button type="submit" loading={generateSummary.isPending}>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  {generateSummary.isPending ? 'Queueing job...' : 'Generate Summary'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Card>

      {/* Active / Paused / Recent Summary Jobs */}
      {visibleJobs.length > 0 && (
        <div className="space-y-3" aria-label="Summary jobs">
          <h3 className="text-base font-semibold text-white">Summary Jobs</h3>
          <div className="space-y-3">
            {visibleJobs.map((job) => {
              const total = Math.max(0, job.totalBatches || 0);
              const done = Math.min(total, job.completedBatches || 0);
              const percent = total > 0 ? Math.round((done / total) * 100) : 0;
              const isActive = job.status === 'queued' || job.status === 'processing';
              const canRetry = ['paused', 'failed', 'cancelled'].includes(job.status);

              return (
                <Card key={job.id || job.jobId} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
                        <span className="truncate text-sm font-semibold text-white">
                          {job.documentName}
                        </span>
                        <JobStatusBadge status={job.status} phase={job.phase} />
                        <Badge tone="slate">
                          {formatPageRange(job.startPage, job.endPage)}
                        </Badge>
                        {job.provider && (
                          <Badge tone={job.provider === 'nvidia' ? 'emerald' : 'purple'}>
                            {job.provider === 'nvidia' ? 'NVIDIA' : 'Groq'}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-300">
                        {total > 0 ? `Batch ${done} of ${total}` : 'Preparing batches...'}
                        {isActive && total > 0 && (
                          <span className="ml-2 text-slate-400">
                            <Clock className="mr-1 inline h-3 w-3" aria-hidden="true" />
                            {formatEta(job.estimatedRemainingSeconds)}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isActive && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleCancelJob(job.id || job.jobId)}
                          loading={cancelJob.isPending}
                        >
                          Cancel
                        </Button>
                      )}
                      {canRetry && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleRetryJob(job.id || job.jobId)}
                          loading={retryJob.isPending}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          {job.status === 'paused' ? 'Resume' : 'Retry'}
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Progress bar */}
                  {total > 0 && (
                    <div className="mt-3">
                      <div
                        role="progressbar"
                        aria-valuenow={percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Summary progress for ${job.documentName}`}
                        className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
                      >
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            job.status === 'paused'
                              ? 'bg-amber-400'
                              : job.status === 'failed'
                                ? 'bg-rose-500'
                                : 'bg-gradient-to-r from-[#3b82f6] to-[#8b5cf6]',
                          )}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {job.status === 'paused' && (
                    <p
                      role="status"
                      className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-200"
                    >
                      <PauseCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
                      <span>
                        {job.error || 'Summary paused while respecting provider rate limits.'}
                        {job.resumeAt && (
                          <>
                            {' '}
                            Will resume automatically at{' '}
                            <strong>{formatDateTime(job.resumeAt, timezone)}</strong> (no action
                            needed). Finished batches ({done}/{total}) are saved.
                          </>
                        )}
                      </span>
                    </p>
                  )}

                  {job.status === 'failed' && job.error && (
                    <p
                      role="alert"
                      className="mt-2.5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                    >
                      {job.error}
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">Saved Summaries</h3>
            <p className="text-xs text-slate-400">
              {summaries.length} saved {summaries.length === 1 ? 'summary' : 'summaries'}
            </p>
          </div>
          {readyDocs.length > 0 && (
            <div className="w-full sm:w-64">
              <Field label="Filter by Document" htmlFor="filter-summary-doc">
                <Select
                  id="filter-summary-doc"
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
            </div>
          )}
        </div>

        {summariesLoading ? (
          <LoadingSkeleton rows={3} />
        ) : summariesError ? (
          <ErrorState
            title="Could not load saved summaries"
            error={summariesError}
            onRetry={refetchSummaries}
          />
        ) : summaries.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No summaries yet"
            description="Select a ready PDF above and click Generate Summary to create your first study brief."
          />
        ) : (
          <div className="space-y-4">
            {summaries.map((item) => {
              const isNew = item.id === lastGeneratedId;
              const chunkLabel = `${item.chunkCount} ${item.chunkCount === 1 ? 'batch' : 'batches'}`;
              const textless = Array.isArray(item.textlessPages) ? item.textlessPages : [];
              return (
                <Card
                  key={item.id}
                  className={cn(
                    'p-5 transition-colors',
                    isNew && 'border-blue-500/50 ring-1 ring-blue-500/20',
                  )}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
                        <h4 className="truncate text-sm font-semibold text-white">
                          {item.documentName}
                        </h4>
                        {isNew && <Badge tone="emerald">New</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={item.scope === 'range' ? 'purple' : 'blue'}>
                          {item.scope === 'range' ? 'Page range' : 'Whole document'}
                        </Badge>
                        <Badge tone="slate">{formatPagesCovered(item)}</Badge>
                        <Badge tone="emerald">
                          <Layers className="h-3 w-3" aria-hidden="true" />
                          {chunkLabel}
                        </Badge>
                        {item.callCount > 0 && (
                          <Badge tone="slate">
                            {item.callCount} {item.callCount === 1 ? 'call' : 'calls'}
                            {item.tokensUsed > 0 ? ` · ${item.tokensUsed} tokens` : ''}
                          </Badge>
                        )}
                        {item.provider && (
                          <Badge tone={item.provider === 'nvidia' ? 'emerald' : 'purple'}>
                            {item.provider === 'nvidia' ? 'NVIDIA' : 'Groq'}
                          </Badge>
                        )}
                        {item.model && <Badge tone="slate">{item.model}</Badge>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400">
                        {formatDateTime(item.createdAt, timezone)}
                      </span>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={exportingId === item.id}
                        aria-label={`Export PDF for ${item.documentName}`}
                        onClick={() => handleExportPdf(item)}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        Export PDF
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete summary for ${item.documentName}`}
                        className="hover:text-rose-400"
                        onClick={() => setDeleting(item)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {textless.length > 0 && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-200">
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                        aria-hidden="true"
                      />
                      <span>
                        Pages with no extractable text (not summarized):{' '}
                        <strong>{textless.join(', ')}</strong>
                      </span>
                    </div>
                  )}

                  <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-slate-200">
                    {item.summary}
                  </p>

                  {Array.isArray(item.keyPoints) && item.keyPoints.length > 0 && (
                    <div className="mt-4 rounded-xl border border-slate-700/40 bg-[#0b1120]/60 p-4">
                      <h5 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
                        <ListChecks className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                        Key Points
                      </h5>
                      <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-sm text-slate-300">
                        {item.keyPoints.map((point, idx) => (
                          <li key={idx}>{point}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete summary?"
        description={
          deleting
            ? `Delete the saved summary for "${deleting.documentName}" (${formatPageRange(deleting.startPage, deleting.endPage)})?`
            : ''
        }
        loading={deleteSummary.isPending}
      />
    </div>
  );
}

export default SummariesPage;
