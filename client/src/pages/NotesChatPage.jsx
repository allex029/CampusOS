import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  BookOpen,
  BookOpenText,
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquarePlus,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useUpdateProfileMutation } from '../hooks/useProfile.js';
import { useSubjectsQuery } from '../hooks/useAcademic.js';
import {
  useAskQuestion,
  useChatDetailQuery,
  useChatsQuery,
  useDeleteDocument,
  useDocumentsQuery,
  useUploadDocument,
} from '../hooks/useRag.js';
import { MAX_UPLOAD_BYTES } from '../utils/constants.js';
import { formatDateTime } from '../utils/date.js';
import { cn, extractErrorMessage, formatBytes } from '../utils/format.js';
import { SubjectManager } from '../components/subjects/SubjectManager.jsx';
import { Badge, SubjectChip } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Select, Textarea } from '../components/ui/FormFields.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

function DocStatusBadge({ status }) {
  if (status === 'ready') {
    return (
      <Badge tone="emerald">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        Ready
      </Badge>
    );
  }
  if (status === 'processing') {
    return (
      <Badge tone="blue">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        Processing
      </Badge>
    );
  }
  if (status === 'queued') {
    return (
      <Badge tone="purple">
        <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
        Queued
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

function validatePdfFile(file) {
  if (!file) return 'Please choose a PDF file.';
  const hasPdfExt = file.name.toLowerCase().endsWith('.pdf');
  const isPdfMime = !file.type || file.type === 'application/pdf';
  if (!hasPdfExt || !isPdfMime) {
    return 'Only PDF (.pdf) files are supported.';
  }
  if (file.size === 0) {
    return 'The selected PDF file is empty.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `File exceeds the ${formatBytes(MAX_UPLOAD_BYTES)} maximum upload size.`;
  }
  return null;
}

export function NotesChatPage() {
  const { timezone, profile } = useAuth();
  const { toast } = useToast();
  const updateProfile = useUpdateProfileMutation();
  const fileInputRef = useRef(null);
  const useGeneralFallback = profile?.useGeneralFallback !== false;

  const [subjectFilter, setSubjectFilter] = useState('');
  const [uploadSubjectId, setUploadSubjectId] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [deletingDoc, setDeletingDoc] = useState(null);
  const [subjectsModalOpen, setSubjectsModalOpen] = useState(false);

  const [searchParams] = useSearchParams();
  const requestedDocumentId = searchParams.get('documentId')?.trim() || '';

  const [selectedChatId, setSelectedChatId] = useState(null);
  const [scopeType, setScopeType] = useState(() => (requestedDocumentId ? 'document' : 'all'));
  const [scopeSubjectId, setScopeSubjectId] = useState('');
  const [scopeDocumentId, setScopeDocumentId] = useState(requestedDocumentId);
  const [question, setQuestion] = useState('');
  const [chatError, setChatError] = useState('');
  const [activeCitation, setActiveCitation] = useState(null);

  useEffect(() => {
    if (requestedDocumentId) {
      setScopeType('document');
      setScopeDocumentId(requestedDocumentId);
    }
  }, [requestedDocumentId]);

  const {
    data: subjectsRes,
    error: subjectsError,
    refetch: refetchSubjects,
  } = useSubjectsQuery({ limit: 100 });
  const subjects = useMemo(() => subjectsRes?.data || [], [subjectsRes]);
  const subjectById = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects],
  );

  const docQueryParams = useMemo(
    () => ({ limit: 50, ...(subjectFilter ? { subjectId: subjectFilter } : {}) }),
    [subjectFilter],
  );
  const {
    data: docsRes,
    isLoading: docsLoading,
    error: docsError,
    refetch: refetchDocs,
  } = useDocumentsQuery(docQueryParams);
  const documents = useMemo(() => docsRes?.data || [], [docsRes]);
  const readyDocuments = useMemo(
    () => documents.filter((d) => d.status === 'ready'),
    [documents],
  );

  const hasPendingDocs = useMemo(
    () => documents.some((d) => d.status === 'queued' || d.status === 'processing'),
    [documents],
  );
  const prevHasPendingRef = useRef(false);

  // Also fetch all ready docs if filtered list might hide selected doc
  const { data: allReadyRes, refetch: refetchAllReady } = useDocumentsQuery({
    limit: 100,
    status: 'ready',
  });
  const allReadyDocuments = useMemo(
    () => allReadyRes?.data || readyDocuments,
    [allReadyRes, readyDocuments],
  );

  // Refresh the "Target PDF" dropdown list as soon as any polling document finishes indexing
  useEffect(() => {
    if (prevHasPendingRef.current && !hasPendingDocs) {
      refetchAllReady();
    }
    prevHasPendingRef.current = hasPendingDocs;
  }, [hasPendingDocs, refetchAllReady]);

  const effectiveUploadSubjectId = useMemo(() => {
    if (uploadSubjectId && subjectById.has(uploadSubjectId)) return uploadSubjectId;
    if (subjectFilter && subjectById.has(subjectFilter)) return subjectFilter;
    return subjects[0]?.id || '';
  }, [uploadSubjectId, subjectFilter, subjectById, subjects]);

  const {
    data: chatsRes,
    isLoading: chatsLoading,
    error: chatsError,
    refetch: refetchChats,
  } = useChatsQuery({ limit: 30 });
  const chats = useMemo(() => chatsRes?.data || [], [chatsRes]);

  const {
    data: chatDetail,
    isLoading: chatDetailLoading,
    error: chatDetailError,
    refetch: refetchChatDetail,
  } = useChatDetailQuery(selectedChatId);
  const messages = chatDetail?.messages || [];

  const uploadDoc = useUploadDocument();
  const deleteDoc = useDeleteDocument();
  const askQuestion = useAskQuestion();

  async function handleFileSelected(event) {
    setUploadError('');
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validationError = validatePdfFile(file);
    if (validationError) {
      setUploadError(validationError);
      return;
    }

    const targetSubjectId = effectiveUploadSubjectId;
    if (!targetSubjectId) {
      setUploadError('Please select or create a subject before uploading notes.');
      return;
    }

    try {
      await uploadDoc.mutateAsync({ file, subjectId: targetSubjectId });
      toast.success(`Uploaded "${file.name}". Indexing started.`);
    } catch (err) {
      setUploadError(extractErrorMessage(err, 'Upload failed.'));
    }
  }

  async function handleDeleteDoc() {
    if (!deletingDoc) return;
    try {
      await deleteDoc.mutateAsync(deletingDoc.id);
      if (scopeDocumentId === deletingDoc.id) {
        setScopeDocumentId('');
        setScopeType('all');
      }
      toast.success(`Deleted "${deletingDoc.name}".`);
      setDeletingDoc(null);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not delete document.'));
    }
  }

  function buildScope() {
    if (scopeType === 'subject' && scopeSubjectId) {
      return { type: 'subject', subjectId: scopeSubjectId };
    }
    if (scopeType === 'document' && scopeDocumentId) {
      return { type: 'document', documentId: scopeDocumentId };
    }
    return { type: 'all' };
  }

  async function handleAskSubmit(event) {
    event.preventDefault();
    setChatError('');
    const trimmed = question.trim();
    if (!trimmed) {
      setChatError('Please enter a question about your notes.');
      return;
    }
    if (scopeType === 'subject' && !scopeSubjectId) {
      setChatError('Select a subject for subject-scoped chat.');
      return;
    }
    if (scopeType === 'document' && !scopeDocumentId) {
      setChatError('Select a ready PDF document for document-scoped chat.');
      return;
    }

    try {
      const result = await askQuestion.mutateAsync({
        ...(selectedChatId ? { chatId: selectedChatId } : {}),
        question: trimmed,
        scope: buildScope(),
      });
      setQuestion('');
      if (result?.chatId) {
        setSelectedChatId(result.chatId);
      }
    } catch (err) {
      setChatError(extractErrorMessage(err, 'Failed to get an answer from your notes.'));
    }
  }

  function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      handleAskSubmit(event);
    }
  }

  function startNewChat() {
    setSelectedChatId(null);
    setChatError('');
  }

  function chatWithDocument(doc) {
    setScopeType('document');
    setScopeDocumentId(doc.id);
    setChatError('');
  }

  async function handleToggleGeneralFallback(event) {
    const next = event.target.checked;
    try {
      await updateProfile.mutateAsync({ useGeneralFallback: next });
      toast.success(
        next
          ? 'General AI fallback enabled when notes do not cover a question.'
          : 'General AI fallback disabled. Answers will come strictly from your notes.',
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update chat preference.'));
    }
  }

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Left Panel: Notes Library */}
      <Card className="flex flex-col xl:col-span-5">
        <CardHeader
          title="My PDF Notes"
          subtitle="Upload text-searchable PDFs (max 10 MB)"
          action={
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setSubjectsModalOpen(true)}>
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                Manage Subjects
              </Button>
              <Badge tone="blue">
                {documents.filter((d) => d.status === 'ready').length} ready
              </Badge>
            </div>
          }
        />

        <div className="space-y-4 p-5">
          {/* Upload controls */}
          <div className="rounded-xl border border-dashed border-slate-700/60 bg-[#0b1120]/70 p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Upload to Subject" htmlFor="upload-subject">
                <Select
                  id="upload-subject"
                  value={effectiveUploadSubjectId}
                  onChange={(e) => setUploadSubjectId(e.target.value)}
                  disabled={subjects.length === 0}
                >
                  {subjectsError ? (
                    <option value="">Could not load subjects</option>
                  ) : subjects.length === 0 ? (
                    <option value="">No subjects yet</option>
                  ) : (
                    subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))
                  )}
                </Select>
              </Field>
              <div className="flex items-end">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  aria-label="Upload PDF note file"
                  tabIndex={-1}
                  className="sr-only"
                  onChange={handleFileSelected}
                />
                <Button
                  className="w-full"
                  onClick={() => fileInputRef.current?.click()}
                  loading={uploadDoc.isPending}
                  disabled={subjects.length === 0}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Upload PDF
                </Button>
              </div>
            </div>
            {subjectsError ? (
              <ErrorState
                title="Could not load subjects"
                error={subjectsError}
                onRetry={refetchSubjects}
                className="mt-3 py-4"
              />
            ) : subjects.length === 0 ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-950/25 px-3 py-2.5 text-xs text-amber-100">
                <span>
                  Create a subject first so your PDF notes can be organized and uploaded.
                </span>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => setSubjectsModalOpen(true)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Subject
                  </Button>
                  <Link
                    to="/settings"
                    className="font-medium text-blue-300 hover:text-blue-200"
                  >
                    Settings
                  </Link>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-slate-400">
                Only .pdf files up to {formatBytes(MAX_UPLOAD_BYTES)} are accepted. Ingestion status
                updates automatically.
              </p>
            )}
            {uploadError && (
              <p
                role="alert"
                className="mt-2.5 flex items-start gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-2 text-xs text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
                {uploadError}
              </p>
            )}
          </div>

          {/* Filter by subject */}
          <Field label="Filter Notes by Subject" htmlFor="notes-subject-filter">
            <Select
              id="notes-subject-filter"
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

          {/* Document list */}
          {docsLoading ? (
            <LoadingSkeleton rows={3} />
          ) : docsError ? (
            <ErrorState title="Could not load notes" error={docsError} onRetry={refetchDocs} />
          ) : documents.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No PDF notes uploaded"
              description="Upload a lecture PDF to index it and start asking cited questions."
            />
          ) : (
            <ul className="space-y-2.5" aria-label="Uploaded PDF documents">
              {documents.map((doc) => {
                const subject =
                  (doc.subject && typeof doc.subject === 'object' ? doc.subject : null) ||
                  subjectById.get(doc.subjectId);
                return (
                  <li
                    key={doc.id}
                    className="rounded-xl border border-slate-700/40 bg-[#0b1120]/70 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-start gap-2.5">
                        <FileText
                          className="mt-0.5 h-4 w-4 shrink-0 text-blue-400"
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white" title={doc.name}>
                            {doc.name}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            {subject && (
                              <SubjectChip
                                code={subject.code}
                                name={subject.name}
                                color={subject.color}
                              />
                            )}
                            <span>{formatBytes(doc.sizeBytes)}</span>
                            {doc.status === 'ready' && (
                              <span>
                                · {doc.pageCount || 0} pg · {doc.chunkCount || 0} chunks
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <DocStatusBadge status={doc.status} />
                    </div>

                    {doc.status === 'failed' && doc.error && (
                      <p
                        role="alert"
                        className="mt-2.5 rounded-lg border border-rose-500/30 bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-200"
                      >
                        {doc.error}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/30 pt-2.5">
                      <span className="text-[11px] text-slate-400">
                        {formatDateTime(doc.createdAt, timezone)}
                      </span>
                      <div className="flex items-center gap-1">
                        {doc.status === 'ready' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => chatWithDocument(doc)}
                          >
                            <Sparkles className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                            Chat
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${doc.name}`}
                          className="h-8 w-8 hover:text-rose-400"
                          onClick={() => setDeletingDoc(doc)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Card>

      {/* Right Panel: AI Study Chat */}
      <Card className="flex flex-col xl:col-span-7">
        <CardHeader
          title="AI Study Chat"
          subtitle="Answers from your PDF notes, with optional general AI fallback"
          action={
            <Button variant="secondary" size="sm" onClick={startNewChat}>
              <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
              New Chat
            </Button>
          }
        />

        <div className="flex flex-1 flex-col gap-4 p-5">
          {/* Chat history + Scope controls */}
          <div className="grid gap-3 rounded-xl border border-slate-700/40 bg-[#0b1120]/60 p-3.5 md:grid-cols-3">
            <Field label="Conversation" htmlFor="chat-history-select">
              <Select
                id="chat-history-select"
                value={selectedChatId || ''}
                onChange={(e) => setSelectedChatId(e.target.value || null)}
                disabled={chatsLoading}
              >
                <option value="">New conversation</option>
                {chats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </Select>
            </Field>

            <Field label="Search Scope" htmlFor="chat-scope-type">
              <Select
                id="chat-scope-type"
                value={scopeType}
                onChange={(e) => {
                  setScopeType(e.target.value);
                  setChatError('');
                }}
              >
                <option value="all">All notes</option>
                <option value="subject">Single subject</option>
                <option value="document">Single document</option>
              </Select>
            </Field>

            {scopeType === 'subject' ? (
              <Field label="Target Subject" htmlFor="chat-scope-subject">
                <Select
                  id="chat-scope-subject"
                  value={scopeSubjectId}
                  onChange={(e) => setScopeSubjectId(e.target.value)}
                >
                  <option value="">Select subject...</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : scopeType === 'document' ? (
              <Field label="Target PDF" htmlFor="chat-scope-doc">
                <Select
                  id="chat-scope-doc"
                  value={scopeDocumentId}
                  onChange={(e) => setScopeDocumentId(e.target.value)}
                >
                  <option value="">Select ready PDF...</option>
                  {allReadyDocuments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : (
              <div className="flex items-end pb-2 text-xs text-slate-400">
                Searching across all indexed PDFs.
              </div>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-700/40 bg-[#0b1120]/40 px-3.5 py-2.5 text-xs text-slate-300">
            <span className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-violet-400" aria-hidden="true" />
              <span>Use general AI when notes don&apos;t have the answer</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              aria-checked={useGeneralFallback}
              checked={useGeneralFallback}
              onChange={handleToggleGeneralFallback}
              disabled={updateProfile.isPending}
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-600 bg-[#111a2e] accent-[#8b5cf6]"
            />
          </label>

          {chatsError && (
            <ErrorState
              title="Could not load chat history"
              error={chatsError}
              onRetry={refetchChats}
            />
          )}

          {/* Message Thread */}
          <div
            role="log"
            aria-label="Chat conversation"
            className="min-h-[340px] flex-1 space-y-4 overflow-y-auto rounded-xl border border-slate-700/40 bg-[#0b1120]/50 p-4"
          >
            {selectedChatId && chatDetailLoading ? (
              <LoadingSkeleton rows={3} />
            ) : selectedChatId && chatDetailError ? (
              <ErrorState
                title="Could not load messages"
                error={chatDetailError}
                onRetry={refetchChatDetail}
              />
            ) : messages.length === 0 ? (
              <EmptyState
                icon={BookOpenText}
                title={
                  allReadyDocuments.length === 0
                    ? 'Upload a PDF note to start chatting'
                    : 'Ask a question about your notes'
                }
                description={
                  allReadyDocuments.length === 0
                    ? subjects.length === 0
                      ? 'Add a subject first, then upload a lecture PDF so the AI can answer with real page citations.'
                      : 'Upload a text-searchable PDF on the left and wait until its status shows Ready.'
                    : 'Every answer includes clickable citation chips pointing to the exact document and page number.'
                }
                className="border-none bg-transparent py-12"
              />
            ) : (
              messages.map((msg) => (
                <div key={msg.id} className="space-y-3">
                  {/* User question */}
                  <div className="flex justify-end">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#3b82f6] px-4 py-2.5 text-sm text-white">
                      {msg.question}
                    </div>
                  </div>

                  {/* Assistant response */}
                  <div className="flex justify-start">
                    <div className="max-w-[92%] space-y-2.5 rounded-2xl rounded-tl-sm border border-slate-700/50 bg-[#17233d] px-4 py-3 text-sm text-slate-100">
                      {msg.answerSource === 'general' ? (
                        <>
                          <Badge tone="purple" className="w-fit whitespace-normal text-left">
                            <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                            General AI answer, not from your notes. Verify before using in exams.
                          </Badge>
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.answer}</p>
                        </>
                      ) : msg.answerSource === 'mixed' ? (
                        <>
                          <div className="space-y-2">
                            <Badge tone="emerald" className="w-fit">
                              <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                              From your notes
                            </Badge>
                            <p className="whitespace-pre-wrap leading-relaxed">
                              {msg.notesAnswer || msg.answer}
                            </p>
                            {Array.isArray(msg.citations) && msg.citations.length > 0 && (
                              <div className="space-y-1.5 pt-1">
                                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                                  Sources
                                </p>
                                <div className="flex flex-wrap gap-1.5">
                                  {msg.citations.map((cit, idx) => (
                                    <button
                                      key={`${msg.id}-cit-${idx}`}
                                      type="button"
                                      onClick={() => setActiveCitation(cit)}
                                      title={`${cit.documentName} (page ${cit.page})`}
                                      className={cn(
                                        'inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-500/35 bg-blue-500/12 px-2.5 py-1 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-500/25 hover:text-white',
                                      )}
                                    >
                                      <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                                      <span className="max-w-[180px] truncate">
                                        {cit.documentName}
                                      </span>
                                      <span className="text-blue-300/90">p.{cit.page}</span>
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="space-y-2 border-t border-slate-700/50 pt-2.5">
                            <Badge tone="purple" className="w-fit whitespace-normal text-left">
                              <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
                              General AI answer, not from your notes. Verify before using in exams.
                            </Badge>
                            <p className="whitespace-pre-wrap leading-relaxed">
                              {msg.generalAnswer || ''}
                            </p>
                          </div>
                        </>
                      ) : msg.insufficientContext ? (
                        <>
                          <div
                            role="alert"
                            className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/35 px-3 py-2 text-xs text-amber-200"
                          >
                            <AlertTriangle
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400"
                              aria-hidden="true"
                            />
                            <span>
                              Insufficient context found in your selected notes to answer this
                              confidently. Try uploading relevant PDFs or widening the search scope.
                            </span>
                          </div>
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.answer}</p>
                        </>
                      ) : (
                        <>
                          <Badge tone="emerald" className="w-fit">
                            <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                            From your notes
                          </Badge>
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.answer}</p>
                          {Array.isArray(msg.citations) && msg.citations.length > 0 && (
                            <div className="space-y-1.5 border-t border-slate-700/40 pt-2.5">
                              <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                                Sources
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {msg.citations.map((cit, idx) => (
                                  <button
                                    key={`${msg.id}-cit-${idx}`}
                                    type="button"
                                    onClick={() => setActiveCitation(cit)}
                                    title={`${cit.documentName} (page ${cit.page})`}
                                    className={cn(
                                      'inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-500/35 bg-blue-500/12 px-2.5 py-1 text-xs font-medium text-blue-200 transition-colors hover:bg-blue-500/25 hover:text-white',
                                    )}
                                  >
                                    <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span className="max-w-[180px] truncate">
                                      {cit.documentName}
                                    </span>
                                    <span className="text-blue-300/90">p.{cit.page}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                        <span>{formatDateTime(msg.createdAt, timezone)}</span>
                        {msg.cached && <Badge tone="purple">Cached</Badge>}
                        {msg.model && <span className="truncate">{msg.model}</span>}
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Composer */}
          <form onSubmit={handleAskSubmit} className="space-y-2">
            {chatError && (
              <p
                role="alert"
                className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
              >
                {chatError}
              </p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label htmlFor="chat-question-input" className="sr-only">
                  Ask a question about your notes
                </label>
                <Textarea
                  id="chat-question-input"
                  rows={2}
                  className="min-h-[64px]"
                  placeholder="Ask anything from your lecture notes... (Enter to send, Shift+Enter for new line)"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={handleKeyDown}
                  maxLength={2000}
                  disabled={askQuestion.isPending}
                />
              </div>
              <Button
                type="submit"
                size="lg"
                loading={askQuestion.isPending}
                className="shrink-0 sm:h-[64px]"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                Ask AI
              </Button>
            </div>
          </form>
        </div>
      </Card>

      {/* Citation Excerpt Modal */}
      <Modal
        open={Boolean(activeCitation)}
        onClose={() => setActiveCitation(null)}
        title={activeCitation?.documentName || 'Source Citation'}
        subtitle={
          activeCitation
            ? `Page ${activeCitation.page} · Chunk #${activeCitation.chunkIndex ?? 0}${
                typeof activeCitation.score === 'number'
                  ? ` · Relevance ${(activeCitation.score * 100).toFixed(0)}%`
                  : ''
              }`
            : undefined
        }
        size="md"
      >
        <div className="rounded-xl border border-slate-700/50 bg-[#0b1120] p-4 text-sm leading-relaxed text-slate-200 whitespace-pre-wrap">
          {activeCitation?.excerpt || 'No excerpt text available.'}
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="secondary" size="sm" onClick={() => setActiveCitation(null)}>
            Close
          </Button>
        </div>
      </Modal>

      {/* Manage Subjects Modal */}
      <Modal
        open={subjectsModalOpen}
        onClose={() => setSubjectsModalOpen(false)}
        title="Manage Subjects"
        subtitle="Add or edit subjects without leaving My Notes & AI Chat."
        size="md"
      >
        <SubjectManager compact />
      </Modal>

      {/* Delete Document Confirmation */}
      <ConfirmDialog
        open={Boolean(deletingDoc)}
        onClose={() => setDeletingDoc(null)}
        onConfirm={handleDeleteDoc}
        title="Delete document?"
        description={
          deletingDoc
            ? `Delete "${deletingDoc.name}" and remove all of its indexed vectors from AI search?`
            : ''
        }
        loading={deleteDoc.isPending}
      />
    </div>
  );
}
