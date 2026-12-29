import { useMemo, useRef, useState } from 'react';
import {
  FileSearch,
  FileText,
  Repeat,
  Sparkles,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useSubjectsQuery } from '../hooks/useAcademic.js';
import {
  useAnalyzePastPapers,
  useDeletePastPaper,
  usePastPapersQuery,
  useUploadPastPaper,
} from '../hooks/useStudyTools.js';
import { formatDateTime } from '../utils/date.js';
import { cn, extractErrorMessage } from '../utils/format.js';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select } from '../components/ui/FormFields.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function formatBytes(bytes = 0) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PastPapersPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef(null);

  const [file, setFile] = useState(null);
  const [subjectId, setSubjectId] = useState('');
  const [year, setYear] = useState('');
  const [examType, setExamType] = useState('');
  const [uploadError, setUploadError] = useState('');

  const [selectedIds, setSelectedIds] = useState([]);
  const [analysisResult, setAnalysisResult] = useState(null);
  const [analyzeError, setAnalyzeError] = useState('');
  const [deleting, setDeleting] = useState(null);

  const { data: subjectsRes } = useSubjectsQuery({ limit: 100 });
  const subjects = useMemo(() => subjectsRes?.data || [], [subjectsRes]);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const { data: papersRes, isLoading, error, refetch } = usePastPapersQuery({ limit: 50 });
  const papers = useMemo(() => papersRes?.data || [], [papersRes]);

  const uploadMutation = useUploadPastPaper();
  const analyzeMutation = useAnalyzePastPapers();
  const deleteMutation = useDeletePastPaper();

  const displayedAnalysis = useMemo(() => {
    if (analysisResult) return analysisResult;
    const withAnalysis = papers.find((p) => p.analysis?.analyzedAt);
    return withAnalysis?.analysis || null;
  }, [analysisResult, papers]);

  function togglePaperSelection(paperId) {
    setSelectedIds((prev) =>
      prev.includes(paperId) ? prev.filter((id) => id !== paperId) : [...prev, paperId],
    );
    setAnalyzeError('');
  }

  function handleSelectAll() {
    if (selectedIds.length === papers.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(papers.map((p) => p.id));
    }
  }

  async function handleUpload(event) {
    event.preventDefault();
    setUploadError('');

    if (!file) {
      setUploadError('Please select a PDF past paper to upload.');
      return;
    }

    const formData = new FormData();
    formData.append('file', file);
    if (subjectId) formData.append('subjectId', subjectId);
    if (year) formData.append('year', year);
    if (examType.trim()) formData.append('examType', examType.trim());

    try {
      const created = await uploadMutation.mutateAsync(formData);
      toast.success(`Uploaded "${created?.name || file.name}".`);
      setFile(null);
      setYear('');
      setExamType('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (created?.id) {
        setSelectedIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      }
    } catch (err) {
      setUploadError(extractErrorMessage(err, 'Failed to upload past paper.'));
    }
  }

  async function handleAnalyze() {
    setAnalyzeError('');
    if (selectedIds.length === 0) {
      setAnalyzeError('Select at least one past paper below to analyze.');
      return;
    }

    try {
      const result = await analyzeMutation.mutateAsync({
        paperIds: selectedIds,
        ...(subjectId ? { subjectId } : {}),
      });
      setAnalysisResult(result);
      toast.success('Past-paper analysis complete.');
    } catch (err) {
      setAnalyzeError(extractErrorMessage(err, 'Failed to analyze selected past papers.'));
    }
  }

  async function handleConfirmDelete() {
    if (!deleting) return;
    try {
      await deleteMutation.mutateAsync(deleting.id);
      setSelectedIds((prev) => prev.filter((id) => id !== deleting.id));
      toast.success('Past paper deleted.');
      setDeleting(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete past paper.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Past-Paper Analyzer</h2>
          <p className="text-xs text-slate-400">
            Upload previous exam PDFs, select multiple papers, and uncover repeated questions and
            high-priority topics with verified page citations.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Upload Past Paper"
          subtitle="PDF files only. Text is extracted page-by-page so every insight cites its real paper and page."
        />
        <form onSubmit={handleUpload} className="space-y-4 p-5" noValidate>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Field label="PDF File" htmlFor="past-paper-file" required className="lg:col-span-2">
              <Input
                ref={fileInputRef}
                id="past-paper-file"
                type="file"
                accept=".pdf,application/pdf"
                disabled={uploadMutation.isPending}
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setUploadError('');
                }}
              />
            </Field>

            <Field label="Subject (optional)" htmlFor="past-paper-subject">
              <Select
                id="past-paper-subject"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                disabled={uploadMutation.isPending}
              >
                <option value="">No subject</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Year" htmlFor="past-paper-year">
                <Input
                  id="past-paper-year"
                  type="number"
                  min={1900}
                  max={2100}
                  placeholder="2025"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  disabled={uploadMutation.isPending}
                />
              </Field>
              <Field label="Exam Type" htmlFor="past-paper-exam-type">
                <Input
                  id="past-paper-exam-type"
                  placeholder="Midterm"
                  maxLength={80}
                  value={examType}
                  onChange={(e) => setExamType(e.target.value)}
                  disabled={uploadMutation.isPending}
                />
              </Field>
            </div>
          </div>

          {uploadError && (
            <p
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
            >
              {uploadError}
            </p>
          )}

          <div className="flex justify-end">
            <Button type="submit" loading={uploadMutation.isPending}>
              <Upload className="h-4 w-4" aria-hidden="true" />
              Upload Paper
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Uploaded Past Papers"
          subtitle="Select one or more papers and click Analyze Selected."
          action={
            papers.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" size="sm" onClick={handleSelectAll}>
                  {selectedIds.length === papers.length ? 'Clear Selection' : 'Select All'}
                </Button>
                <Button
                  size="sm"
                  variant="accent"
                  onClick={handleAnalyze}
                  loading={analyzeMutation.isPending}
                  disabled={selectedIds.length === 0}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Analyze Selected ({selectedIds.length})
                </Button>
              </div>
            )
          }
        />
        <div className="p-5">
          {analyzeError && (
            <p
              role="alert"
              className="mb-4 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
            >
              {analyzeError}
            </p>
          )}

          {isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : error ? (
            <ErrorState title="Could not load past papers" error={error} onRetry={refetch} />
          ) : papers.length === 0 ? (
            <EmptyState
              icon={FileSearch}
              title="No past papers uploaded yet"
              description="Upload your previous midterm or final exam PDFs above to analyze repeated questions and recurring topics."
            />
          ) : (
            <div className="space-y-3">
              {papers.map((paper) => {
                const isSelected = selectedIds.includes(paper.id);
                const subject = paper.subjectId ? subjectById.get(paper.subjectId) : null;
                return (
                  <div
                    key={paper.id}
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition-colors',
                      isSelected
                        ? 'border-blue-500/60 bg-blue-500/10'
                        : 'border-slate-700/40 bg-[#0b1120]/60',
                    )}
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => togglePaperSelection(paper.id)}
                        aria-label={`Select ${paper.name}`}
                        className="mt-1 h-4 w-4 rounded border-slate-600 bg-[#17233d] text-blue-500 focus:ring-blue-500/50"
                      />
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
                          <span className="truncate text-sm font-semibold text-white">
                            {paper.name}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {subject && (
                            <SubjectChip
                              code={subject.code}
                              name={subject.name}
                              color={subject.color}
                            />
                          )}
                          {paper.year && <Badge tone="purple">{paper.year}</Badge>}
                          {paper.examType && <Badge tone="slate">{paper.examType}</Badge>}
                          <Badge tone="blue">{paper.pageCount} pages</Badge>
                          <Badge tone="slate">{formatBytes(paper.sizeBytes)}</Badge>
                          {paper.analysis?.analyzedAt && (
                            <Badge tone="emerald">Analyzed</Badge>
                          )}
                        </div>
                      </div>
                    </label>

                    <div className="flex items-center gap-2">
                      <span className="hidden text-xs text-slate-500 sm:inline">
                        {formatDateTime(paper.createdAt, timezone)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${paper.name}`}
                        className="hover:text-rose-400"
                        onClick={() => setDeleting(paper)}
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

      {displayedAnalysis && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title="Repeated Questions"
              subtitle="Questions or prompts appearing across your selected past papers."
              action={
                <Badge tone="blue">
                  <Repeat className="h-3 w-3" aria-hidden="true" />
                  {displayedAnalysis.repeatedQuestions?.length || 0} found
                </Badge>
              }
            />
            <div className="space-y-3 p-5">
              {(!displayedAnalysis.repeatedQuestions ||
                displayedAnalysis.repeatedQuestions.length === 0) ? (
                <p className="text-xs text-slate-400">
                  No clearly repeated questions detected across these papers.
                </p>
              ) : (
                displayedAnalysis.repeatedQuestions.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-700/40 bg-[#0b1120]/60 p-4"
                  >
                    <p className="text-sm font-medium text-slate-100">{item.question}</p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {(item.occurrences || []).map((occ, oIdx) => (
                        <Badge key={oIdx} tone="purple">
                          {occ.paperName} · p.{occ.page}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Important Topics"
              subtitle="Recurring themes ranked by frequency across uploaded papers."
              action={
                <Badge tone="emerald">
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {displayedAnalysis.importantTopics?.length || 0} topics
                </Badge>
              }
            />
            <div className="space-y-3 p-5">
              {(!displayedAnalysis.importantTopics ||
                displayedAnalysis.importantTopics.length === 0) ? (
                <p className="text-xs text-slate-400">
                  No recurring topics identified yet.
                </p>
              ) : (
                displayedAnalysis.importantTopics.map((topic, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-700/40 bg-[#0b1120]/60 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-white">{topic.topic}</span>
                      <Badge tone="amber">Frequency: {topic.frequency}</Badge>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {(topic.papers || []).map((ref, rIdx) => (
                        <Badge key={rIdx} tone="blue">
                          {ref.paperName} · p.{ref.page}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={handleConfirmDelete}
        title="Delete past paper?"
        description={
          deleting
            ? `Delete "${deleting.name}" and its stored PDF permanently?`
            : ''
        }
        loading={deleteMutation.isPending}
      />
    </div>
  );
}

export default PastPapersPage;
