import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { McqsPage } from '../src/pages/McqsPage.jsx';
import { ragApi } from '../src/api/rag.api.js';
import { mcqsApi } from '../src/api/mcqs.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/rag.api.js', () => ({
  ragApi: {
    listDocuments: vi.fn(),
  },
}));

vi.mock('../src/api/mcqs.api.js', () => ({
  mcqsApi: {
    list: vi.fn(),
    get: vi.fn(),
    generate: vi.fn(),
    score: vi.fn(),
    remove: vi.fn(),
  },
}));

const sampleQuiz = {
  id: 'mcq-1',
  documentId: 'doc-1',
  documentName: 'OS_Lecture_3.pdf',
  title: 'Deadlock & Paging Quiz',
  model: 'openai/gpt-oss-20b',
  attempts: [],
  createdAt: '2026-12-26T10:00:00.000Z',
  questions: [
    {
      question: 'Which condition is required for deadlock?',
      options: ['Circular wait', 'Fast caching', 'Loop unrolling', 'Pipelining'],
      correctIndex: 0,
      explanation: 'Deadlock requires circular wait among blocked processes.',
      page: 4,
    },
    {
      question: 'What structure maps virtual pages to physical frames?',
      options: ['Scheduler', 'Page table', 'Compiler', 'Heap'],
      correctIndex: 1,
      explanation: 'The page table stores virtual-to-physical frame mappings.',
      page: 7,
    },
    {
      question: 'Which hardware cache speeds up address translation?',
      options: ['NIC', 'DMA', 'TLB', 'BIOS'],
      correctIndex: 2,
      explanation: 'The Translation Lookaside Buffer caches recent translations.',
      page: 9,
    },
  ],
};

describe('McqsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ragApi.listDocuments.mockResolvedValue({
      data: [
        {
          id: 'doc-1',
          name: 'OS_Lecture_3.pdf',
          pageCount: 12,
          status: 'ready',
        },
        {
          id: 'doc-2',
          name: 'DBMS_Normalization.pdf',
          pageCount: 8,
          status: 'ready',
        },
      ],
    });
    mcqsApi.list.mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 50, total: 0, totalPages: 0, hasNext: false, hasPrev: false },
    });
  });

  it('shows empty state when no ready documents are available', async () => {
    ragApi.listDocuments.mockResolvedValueOnce({ data: [] });
    renderWithProviders(<McqsPage />);

    expect(await screen.findByText(/no ready pdfs available/i)).toBeInTheDocument();
  });

  it('generates MCQs, lets user select answers, submits score, and displays score + source page badges', async () => {
    const user = userEvent.setup();

    mcqsApi.generate.mockResolvedValueOnce({ data: sampleQuiz });
    mcqsApi.list
      .mockResolvedValueOnce({
        data: [],
        pagination: { page: 1, limit: 50, total: 0, totalPages: 0, hasNext: false, hasPrev: false },
      })
      .mockResolvedValue({
        data: [sampleQuiz],
        pagination: { page: 1, limit: 50, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
      });

    mcqsApi.score.mockResolvedValueOnce({
      data: {
        mcqSetId: 'mcq-1',
        score: 2,
        total: 3,
        percentage: 66.7,
        results: [
          {
            index: 0,
            selectedIndex: 0,
            correctIndex: 0,
            isCorrect: true,
            page: 4,
            explanation: 'Deadlock requires circular wait among blocked processes.',
          },
          {
            index: 1,
            selectedIndex: 0,
            correctIndex: 1,
            isCorrect: false,
            page: 7,
            explanation: 'The page table stores virtual-to-physical frame mappings.',
          },
          {
            index: 2,
            selectedIndex: 2,
            correctIndex: 2,
            isCorrect: true,
            page: 9,
            explanation: 'The Translation Lookaside Buffer caches recent translations.',
          },
        ],
        attempt: {
          answers: [0, 0, 2],
          score: 2,
          total: 3,
          submittedAt: '2026-12-26T11:00:00.000Z',
        },
      },
    });

    renderWithProviders(<McqsPage />);

    // Select document and count
    const docSelect = await screen.findByLabelText(/source document/i);
    await user.selectOptions(docSelect, 'doc-1');

    const countInput = screen.getByLabelText(/number of questions/i);
    await user.clear(countInput);
    await user.type(countInput, '3');

    await user.click(screen.getByRole('button', { name: /generate mcqs/i }));

    await waitFor(() => {
      expect(mcqsApi.generate).toHaveBeenCalledWith({
        documentId: 'doc-1',
        count: 3,
      });
    });

    // Quiz questions render
    expect(await screen.findByText(/Which condition is required for deadlock/i)).toBeInTheDocument();

    // Select options: Q1 correct (0), Q2 wrong (0), Q3 correct (2)
    await user.click(screen.getByLabelText(/Circular wait/i));
    await user.click(screen.getByLabelText(/Scheduler/i));
    await user.click(screen.getByLabelText(/TLB/i));

    expect(screen.getByText(/3 of 3 answered/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /submit quiz/i }));

    await waitFor(() => {
      expect(mcqsApi.score).toHaveBeenCalledWith('mcq-1', {
        answers: [0, 0, 2],
      });
    });

    // Verify score summary and source page badges
    expect(await screen.findByText(/Score: 2 \/ 3/i)).toBeInTheDocument();
    expect(screen.getByText('66.7%')).toBeInTheDocument();
    expect(screen.getByText('Page 4')).toBeInTheDocument();
    expect(screen.getByText('Page 7')).toBeInTheDocument();
    expect(screen.getByText('Page 9')).toBeInTheDocument();
    expect(screen.getByText(/Deadlock requires circular wait/i)).toBeInTheDocument();
    expect(screen.getAllByText('Correct')).toHaveLength(2);
    expect(screen.getByText('Incorrect')).toBeInTheDocument();
  });

  it('supports deleting a saved MCQ set after confirmation', async () => {
    const user = userEvent.setup();
    mcqsApi.list.mockResolvedValue({
      data: [sampleQuiz],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
    });
    mcqsApi.remove.mockResolvedValueOnce({ data: { id: 'mcq-1', deleted: true } });

    renderWithProviders(<McqsPage />);

    const deleteBtn = await screen.findByRole('button', {
      name: /delete deadlock & paging quiz/i,
    });
    await user.click(deleteBtn);

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^delete$/i }));

    await waitFor(() => {
      expect(mcqsApi.remove).toHaveBeenCalledWith('mcq-1');
    });
  });
});
