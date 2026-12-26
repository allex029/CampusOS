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
    summary: 'Paging splits virtual memory into fixed-size pages mapped by page tables.',
    keyPoints: [
      'Avoids external fragmentation.',
      'TLB caches recent virtual-to-physical translations.',
    ],
    chunkCount: 3,
    model: 'openai/gpt-oss-20b',
    createdAt: '2026-12-26T10:30:00.000Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    ragApi.listDocuments.mockResolvedValue({ data: readyDocs });
    summariesApi.listSummaries.mockResolvedValue({ data: [savedSummary], pagination: { total: 1 } });
  });

  it('renders saved summary with scope badge, page range, chunk count, and key points', async () => {
    renderWithProviders(<SummariesPage />);

    expect(await screen.findByText(savedSummary.summary)).toBeInTheDocument();
    expect(screen.getAllByText('Page range').length).toBeGreaterThanOrEqual(2); // radio + badge
    expect(screen.getByText('Pages 2–5')).toBeInTheDocument();
    expect(screen.getByText('3 chunks')).toBeInTheDocument();
    expect(screen.getByText('Avoids external fragmentation.')).toBeInTheDocument();
    expect(
      screen.getByText('TLB caches recent virtual-to-physical translations.'),
    ).toBeInTheDocument();
  });

  it('toggles between whole document and page range and validates bounds client-side', async () => {
    const user = userEvent.setup();
    renderWithProviders(<SummariesPage />);

    await screen.findByLabelText(/^document/i);
    expect(screen.queryByLabelText(/start page/i)).not.toBeInTheDocument();

    // Switch to page range
    await user.click(screen.getByRole('radio', { name: /page range/i }));
    const startInput = screen.getByLabelText(/start page/i);
    const endInput = screen.getByLabelText(/end page/i);

    // Inverted range
    await user.clear(startInput);
    await user.type(startInput, '5');
    await user.clear(endInput);
    await user.type(endInput, '2');
    await user.click(screen.getByRole('button', { name: /generate summary/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /end page must be greater than or equal to start page/i,
    );
    expect(summariesApi.generateSummary).not.toHaveBeenCalled();

    // Out-of-bounds range (> 12 pages)
    await user.clear(startInput);
    await user.type(startInput, '1');
    await user.clear(endInput);
    await user.type(endInput, '20');
    await user.click(screen.getByRole('button', { name: /generate summary/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /cannot exceed this document's length \(12 pages\)/i,
    );
    expect(summariesApi.generateSummary).not.toHaveBeenCalled();

    // Valid range submits
    summariesApi.generateSummary.mockResolvedValueOnce({
      data: {
        ...savedSummary,
        id: 'sum2',
        startPage: 2,
        endPage: 4,
        chunkCount: 2,
      },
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
      data: {
        ...savedSummary,
        id: 'sum3',
        scope: 'whole',
        startPage: 1,
        endPage: 12,
        chunkCount: 4,
      },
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
