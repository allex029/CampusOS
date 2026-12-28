import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SummariesPage } from '../src/pages/SummariesPage.jsx';
import { ragApi } from '../src/api/rag.api.js';
import { summariesApi } from '../src/api/summaries.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/rag.api.js', () => ({
  ragApi: {
    listDocuments: vi.fn(),
  },
}));

vi.mock('../src/api/summaries.api.js', () => ({
  summariesApi: {
    generateSummary: vi.fn(),
    listSummaryJobs: vi.fn(),
    getSummaryJobStatus: vi.fn(),
    cancelSummaryJob: vi.fn(),
    retrySummaryJob: vi.fn(),
    listSummaries: vi.fn(),
    getSummary: vi.fn(),
    deleteSummary: vi.fn(),
  },
}));

describe('SummariesPage', () => {
  const readyDocs = [
    {
      id: 'doc1',
      name: 'OS_Lecture_Notes.pdf',
      pageCount: 12,
      chunkCount: 24,
      status: 'ready',
    },
    {
      id: 'doc2',
      name: 'DBMS_Unit_2.pdf',
      pageCount: 6,
      chunkCount: 12,
      status: 'ready',
    },
  ];

  const savedSummary = {
    id: 'sum1',
    documentId: 'doc1',
    documentName: 'OS_Lecture_Notes.pdf',
    scope: 'range',
    startPage: 2,
    endPage: 5,
    totalDocPages: 12,
    pagesCovered: '2-5 of 12',
    textlessPages: [4],
    summary: 'Paging splits virtual memory into fixed-size pages mapped by page tables.',
    keyPoints: [
      'Avoids external fragmentation.',
      'TLB caches recent virtual-to-physical translations.',
    ],
    chunkCount: 3,
    callCount: 4,
    tokensUsed: 2400,
    model: 'openai/gpt-oss-20b',
    createdAt: '2026-12-26T10:30:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    ragApi.listDocuments.mockResolvedValue({ data: readyDocs });
    summariesApi.listSummaries.mockResolvedValue({ data: [savedSummary], pagination: { total: 1 } });
    summariesApi.listSummaryJobs.mockResolvedValue({ data: [], pagination: { total: 0 } });
  });

  it('renders saved summary with pages covered, textless warning, batch count, and key points', async () => {
    renderWithProviders(<SummariesPage />);

    expect(await screen.findByText(savedSummary.summary)).toBeInTheDocument();
    expect(screen.getAllByText('Page range').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Pages covered: 2-5 of 12')).toBeInTheDocument();
    expect(screen.getByText(/pages with no extractable text/i)).toHaveTextContent('4');
    expect(screen.getByText(/document text is sent to nvidia api for summarization/i)).toBeInTheDocument();
    expect(screen.getByText('3 batches')).toBeInTheDocument();
    expect(screen.getByText('4 calls · 2400 tokens')).toBeInTheDocument();
    expect(screen.getByText('Avoids external fragmentation.')).toBeInTheDocument();
  });

  it('renders active and paused summary jobs with progress bar, cancel, and resume actions', async () => {
    const user = userEvent.setup();
    summariesApi.listSummaryJobs.mockResolvedValue({
      data: [
        {
          id: 'job-active',
          jobId: 'job-active',
          documentName: 'OS_Lecture_Notes.pdf',
          startPage: 1,
          endPage: 12,
          status: 'processing',
          phase: 'mapping',
          totalBatches: 10,
          completedBatches: 4,
          estimatedRemainingSeconds: 48,
        },
        {
          id: 'job-paused',
          jobId: 'job-paused',
          documentName: 'DBMS_Unit_2.pdf',
          startPage: 1,
          endPage: 6,
          status: 'paused',
          phase: 'mapping',
          totalBatches: 6,
          completedBatches: 3,
          resumeAt: '2026-12-29T00:00:05.000Z',
          error: 'Daily Groq quota reached. Summary paused with progress saved.',
        },
      ],
      pagination: { total: 2 },
    });
    summariesApi.cancelSummaryJob.mockResolvedValueOnce({ data: { id: 'job-active', status: 'cancelled' } });
    summariesApi.retrySummaryJob.mockResolvedValueOnce({ data: { id: 'job-paused', status: 'queued' } });

    renderWithProviders(<SummariesPage />);

    expect(await screen.findByText('Batch 4 of 10')).toBeInTheDocument();
    expect(screen.getByText('Batch 3 of 6')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: /os_lecture_notes\.pdf/i })).toHaveAttribute(
      'aria-valuenow',
      '40',
    );
    expect(screen.getByText(/daily groq quota reached/i)).toBeInTheDocument();
    expect(screen.getByText(/will resume automatically at/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    await waitFor(() => {
      expect(summariesApi.cancelSummaryJob).toHaveBeenCalledWith('job-active');
    });

    await user.click(screen.getByRole('button', { name: /^resume$/i }));
    await waitFor(() => {
      expect(summariesApi.retrySummaryJob).toHaveBeenCalledWith('job-paused');
    });
  });

  it('toggles between whole document and page range and validates bounds client-side', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SummariesPage />);

    await screen.findByLabelText(/^document/i);
    expect(screen.queryByLabelText(/start page/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: /page range/i }));
    const startInput = screen.getByLabelText(/start page/i);
    const endInput = screen.getByLabelText(/end page/i);

    await user.clear(startInput);
    await user.type(startInput, '5');
    await user.clear(endInput);
    await user.type(endInput, '2');
    await user.click(screen.getByRole('button', { name: /generate summary/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /end page must be greater than or equal to start page/i,
    );
    expect(summariesApi.generateSummary).not.toHaveBeenCalled();

    await user.clear(startInput);
    await user.type(startInput, '1');
    await user.clear(endInput);
    await user.type(endInput, '20');
    await user.click(screen.getByRole('button', { name: /generate summary/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /cannot exceed this document's length \(12 pages\)/i,
    );
    expect(summariesApi.generateSummary).not.toHaveBeenCalled();

    summariesApi.generateSummary.mockResolvedValueOnce({
      data: { id: 'job1', jobId: 'job1', status: 'queued' },
    });
    await user.clear(startInput);
    await user.type(startInput, '2');
    await user.clear(endInput);
    await user.type(endInput, '4');
    await user.click(screen.getByRole('button', { name: /generate summary/i }));

    await waitFor(() => {
      expect(summariesApi.generateSummary).toHaveBeenCalledWith({
        documentId: 'doc1',
        scope: 'range',
        startPage: 2,
        endPage: 4,
      });
    });
  });

  it('submits whole document summary and supports delete confirmation', async () => {
    const user = userEvent.setup();
    summariesApi.generateSummary.mockResolvedValueOnce({
      data: { id: 'job2', jobId: 'job2', status: 'queued' },
    });
    summariesApi.deleteSummary.mockResolvedValueOnce({
      data: { id: 'sum1', deleted: true },
    });

    renderWithProviders(<SummariesPage />);
    await screen.findByText(savedSummary.summary);

    await user.click(screen.getByRole('button', { name: /generate summary/i }));
    await waitFor(() => {
      expect(summariesApi.generateSummary).toHaveBeenCalledWith({
        documentId: 'doc1',
        scope: 'whole',
      });
    });

    await user.click(screen.getByRole('button', { name: /delete summary for OS_Lecture_Notes\.pdf/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/delete summary\?/i);
    await user.click(screen.getByRole('button', { name: /^delete$/i }));

    await waitFor(() => {
      expect(summariesApi.deleteSummary).toHaveBeenCalledWith('sum1');
    });
  });

  it('shows empty state when no ready documents exist', async () => {
    ragApi.listDocuments.mockResolvedValueOnce({ data: [] });
    summariesApi.listSummaries.mockResolvedValueOnce({ data: [] });

    renderWithProviders(<SummariesPage />);
    expect(await screen.findByText(/no ready pdfs available/i)).toBeInTheDocument();
    expect(screen.getByText(/no summaries yet/i)).toBeInTheDocument();
  });
});
