import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotesChatPage } from '../src/pages/NotesChatPage.jsx';
import { academicApi } from '../src/api/academic.api.js';
import { authApi } from '../src/api/auth.api.js';
import { ragApi } from '../src/api/rag.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/auth.api.js', () => ({
  authApi: {
    getMe: vi.fn(),
    updateMe: vi.fn(),
  },
}));

vi.mock('../src/api/academic.api.js', () => ({
  academicApi: {
    listSubjects: vi.fn(),
  },
}));

vi.mock('../src/api/rag.api.js', () => ({
  ragApi: {
    listDocuments: vi.fn(),
    uploadDocument: vi.fn(),
    deleteDocument: vi.fn(),
    listChats: vi.fn(),
    getChat: vi.fn(),
    askQuestion: vi.fn(),
  },
}));

describe('NotesChatPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    academicApi.listSubjects.mockResolvedValue({
      data: [{ id: 's1', name: 'Operating Systems', code: 'CS302', color: '#3b82f6' }],
    });
    ragApi.listDocuments.mockResolvedValue({
      data: [
        {
          id: 'doc1',
          subjectId: 's1',
          name: 'OS_Lecture_3.pdf',
          sizeBytes: 245760,
          pageCount: 18,
          chunkCount: 42,
          status: 'ready',
          error: null,
          createdAt: '2026-12-26T09:00:00.000Z',
        },
        {
          id: 'doc2',
          subjectId: 's1',
          name: 'Scanned_Notes.pdf',
          sizeBytes: 512000,
          pageCount: 0,
          chunkCount: 0,
          status: 'failed',
          error: 'This PDF appears to be scanned and contains no extractable text.',
          createdAt: '2026-12-26T09:05:00.000Z',
        },
      ],
    });
    ragApi.listChats.mockResolvedValue({ data: [] });
  });

  it('shows readable failure error for failed documents and validates PDF uploads client-side', async () => {
    renderWithProviders(<NotesChatPage />);

    expect(
      await screen.findByText(/appears to be scanned and contains no extractable text/i),
    ).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/upload pdf note file/i);

    // Non-PDF file rejected
    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [txtFile] } });
    expect(await screen.findByText(/only pdf \(\.pdf\) files are supported/i)).toBeInTheDocument();
    expect(ragApi.uploadDocument).not.toHaveBeenCalled();

    // Oversized PDF (>10 MB) rejected
    const bigPdf = new File([new Uint8Array(10 * 1024 * 1024 + 10)], 'huge.pdf', {
      type: 'application/pdf',
    });
    fireEvent.change(fileInput, { target: { files: [bigPdf] } });
    expect(await screen.findByText(/exceeds the 10(\.0)? mb maximum upload size/i)).toBeInTheDocument();
    expect(ragApi.uploadDocument).not.toHaveBeenCalled();
  });

  it('renders clickable citation chips and opens excerpt modal, plus insufficient-context banner', async () => {
    const user = userEvent.setup();
    ragApi.askQuestion.mockResolvedValueOnce({
      data: {
        chatId: 'chat1',
        message: {
          id: 'm1',
          question: 'What is deadlock?',
          answer: 'Deadlock occurs when processes wait cyclically for resources.',
          citations: [
            {
              documentId: 'doc1',
              documentName: 'OS_Lecture_3.pdf',
              page: 7,
              chunkIndex: 12,
              score: 0.87,
              excerpt: 'A deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.',
            },
          ],
          insufficientContext: false,
          cached: false,
          model: 'openai/gpt-oss-20b',
          createdAt: '2026-12-26T10:00:00.000Z',
        },
      },
    });
    ragApi.getChat.mockResolvedValue({
      data: {
        chat: { id: 'chat1', title: 'What is deadlock?' },
        messages: [
          {
            id: 'm1',
            question: 'What is deadlock?',
            answer: 'Deadlock occurs when processes wait cyclically for resources.',
            citations: [
              {
                documentId: 'doc1',
                documentName: 'OS_Lecture_3.pdf',
                page: 7,
                chunkIndex: 12,
                score: 0.87,
                excerpt:
                  'A deadlock requires mutual exclusion, hold and wait, no preemption, and circular wait.',
              },
            ],
            insufficientContext: false,
            cached: false,
            model: 'openai/gpt-oss-20b',
            createdAt: '2026-12-26T10:00:00.000Z',
          },
          {
            id: 'm2',
            question: 'What is quantum gravity?',
            answer: 'I could not find relevant information in your uploaded notes.',
            citations: [],
            insufficientContext: true,
            cached: false,
            model: 'openai/gpt-oss-20b',
            createdAt: '2026-12-26T10:01:00.000Z',
          },
        ],
      },
    });

    renderWithProviders(<NotesChatPage />);
    await screen.findByText('OS_Lecture_3.pdf');

    // Switch scope to document
    await user.selectOptions(screen.getByLabelText(/search scope/i), 'document');
    await user.selectOptions(screen.getByLabelText(/target pdf/i), 'doc1');

    const input = screen.getByLabelText(/ask a question about your notes/i);
    await user.type(input, 'What is deadlock?');
    await user.click(screen.getByRole('button', { name: /ask ai/i }));

    await waitFor(() => {
      expect(ragApi.askQuestion).toHaveBeenCalledWith({
        question: 'What is deadlock?',
        scope: { type: 'document', documentId: 'doc1' },
      });
    });

    // Click citation chip and verify excerpt modal
    const chip = await screen.findByRole('button', { name: /OS_Lecture_3\.pdf.*p\.7/i });
    await user.click(chip);
    expect(await screen.findByRole('dialog')).toHaveTextContent(/circular wait/i);

    // Insufficient context banner visible for m2
    expect(screen.getByText(/insufficient context found in your selected notes/i)).toBeInTheDocument();
  });

  it('shows inline Add Subject action and opens Manage Subjects modal when user has no subjects', async () => {
    const user = userEvent.setup();
    academicApi.listSubjects.mockResolvedValue({ data: [] });
    ragApi.listDocuments.mockResolvedValue({ data: [] });

    renderWithProviders(<NotesChatPage />);

    expect(
      await screen.findByText(/create a subject first so your pdf notes can be organized/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /upload pdf/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^add subject$/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/manage subjects/i);
  });

  it('renders general-knowledge badge without yellow warning/citations, mixed split sections, and persists fallback toggle', async () => {
    const user = userEvent.setup();
    authApi.updateMe.mockResolvedValueOnce({
      data: { id: 'u1', name: 'Test', email: 't@e.com', useGeneralFallback: false },
    });
    ragApi.listChats.mockResolvedValue({
      data: [{ id: 'chat-mix', title: 'Python & AI/ML' }],
    });
    ragApi.getChat.mockResolvedValue({
      data: {
        chat: { id: 'chat-mix', title: 'Python & AI/ML' },
        messages: [
          {
            id: 'm-gen',
            question: 'why python is required in aiml',
            answer: 'Python has a rich ecosystem of numerical and ML libraries.',
            answerSource: 'general',
            citations: [],
            insufficientContext: false,
            cached: false,
            model: 'openai/gpt-oss-20b',
            createdAt: '2026-12-28T15:00:00.000Z',
          },
          {
            id: 'm-mix',
            question: 'Compare Python libraries and decision tree metrics',
            answer: 'mixed',
            answerSource: 'mixed',
            notesAnswer: 'Decision trees split using Entropy or Gini Impurity.',
            generalAnswer: 'Python offers scikit-learn and PyTorch for fast prototyping.',
            citations: [
              {
                documentId: 'doc1',
                documentName: 'OS_Lecture_3.pdf',
                page: 4,
                chunkIndex: 10,
                score: 0.72,
                excerpt: 'Gini impurity is used by default in CART classifiers.',
              },
            ],
            insufficientContext: false,
            cached: false,
            model: 'openai/gpt-oss-20b',
            createdAt: '2026-12-28T15:01:00.000Z',
          },
        ],
      },
    });

    renderWithProviders(<NotesChatPage />);
    await screen.findByText('OS_Lecture_3.pdf');

    await user.selectOptions(screen.getByLabelText(/^conversation$/i, { selector: 'select' }), 'chat-mix');

    // General answer shows disclaimer badge and NO yellow warning box
    expect(await screen.findByText('Python has a rich ecosystem of numerical and ML libraries.')).toBeInTheDocument();
    expect(
      screen.getAllByText(/general ai answer, not from your notes\. verify before using in exams\./i),
    ).toHaveLength(2);
    expect(screen.queryByText(/insufficient context found in your selected notes/i)).not.toBeInTheDocument();

    // Mixed answer shows both separate sections + citation only for notes section
    expect(screen.getByText('From your notes')).toBeInTheDocument();
    expect(screen.getByText('Decision trees split using Entropy or Gini Impurity.')).toBeInTheDocument();
    expect(screen.getByText('Python offers scikit-learn and PyTorch for fast prototyping.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /OS_Lecture_3\.pdf.*p\.4/i })).toHaveLength(1);

    // Toggle general fallback off -> persists via PATCH /me
    const toggle = screen.getByRole('switch', {
      name: /use general ai when notes don't have the answer/i,
    });
    expect(toggle).toBeChecked();
    await user.click(toggle);
    await waitFor(() => {
      expect(authApi.updateMe).toHaveBeenCalledWith({ useGeneralFallback: false });
    });
  });

  it('shows ErrorState with Request ID when subjects request fails instead of No subjects yet', async () => {
    const reqErr = Object.assign(new Error('An unexpected internal error occurred'), {
      status: 500,
      requestId: 'req-abc-123',
    });
    academicApi.listSubjects.mockRejectedValue(reqErr);
    ragApi.listDocuments.mockRejectedValue(reqErr);
    ragApi.listChats.mockRejectedValue(reqErr);

    renderWithProviders(<NotesChatPage />);

    expect(
      await screen.findByRole('heading', { name: /could not load subjects/i }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/create a subject first/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/request id:\s*req-abc-123/i).length).toBeGreaterThanOrEqual(1);
  });

  it('pre-selects document scope when navigated with ?documentId= query param', async () => {
    renderWithProviders(<NotesChatPage />, { route: '/notes-chat?documentId=doc1' });

    await screen.findAllByText('OS_Lecture_3.pdf');
    expect(screen.getByLabelText(/search scope/i)).toHaveValue('document');
    expect(screen.getByLabelText(/target pdf/i)).toHaveValue('doc1');
  });
});
