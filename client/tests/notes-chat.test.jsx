import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NotesChatPage } from '../src/pages/NotesChatPage.jsx';
import { academicApi } from '../src/api/academic.api.js';
import { ragApi } from '../src/api/rag.api.js';
import { renderWithProviders } from './test-utils.jsx';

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
});
