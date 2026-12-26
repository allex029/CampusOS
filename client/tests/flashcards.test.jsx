import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FlashcardsPage } from '../src/pages/FlashcardsPage.jsx';
import { ragApi } from '../src/api/rag.api.js';
import { flashcardsApi } from '../src/api/flashcards.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/rag.api.js', () => ({
  ragApi: {
    listDocuments: vi.fn(),
  },
}));

vi.mock('../src/api/flashcards.api.js', () => ({
  flashcardsApi: {
    listFlashcards: vi.fn(),
    generateFlashcards: vi.fn(),
    reviewFlashcard: vi.fn(),
    deleteFlashcard: vi.fn(),
  },
}));

const sampleCards = [
  {
    id: 'fc-1',
    documentId: 'doc-1',
    documentName: 'OS_Lecture_4.pdf',
    front: 'What are the four Coffman conditions for deadlock?',
    back: 'Mutual exclusion, hold and wait, no preemption, and circular wait.',
    page: 7,
    reviewCount: 0,
    lastConfidence: null,
    lastReviewedAt: null,
    nextReviewAt: null,
    createdAt: '2026-12-26T10:00:00.000Z',
  },
  {
    id: 'fc-2',
    documentId: 'doc-1',
    documentName: 'OS_Lecture_4.pdf',
    front: 'What is thrashing?',
    back: 'Excessive paging that lowers CPU utilization sharply.',
    page: 12,
    reviewCount: 1,
    lastConfidence: 'hard',
    lastReviewedAt: '2026-12-25T10:00:00.000Z',
    nextReviewAt: '2026-12-26T09:00:00.000Z',
    createdAt: '2026-12-26T09:30:00.000Z',
  },
];

describe('FlashcardsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ragApi.listDocuments.mockResolvedValue({
      data: [
        {
          id: 'doc-1',
          name: 'OS_Lecture_4.pdf',
          pageCount: 20,
          status: 'ready',
        },
      ],
    });
    flashcardsApi.listFlashcards.mockResolvedValue({
      data: sampleCards,
      pagination: { page: 1, limit: 50, total: 2, totalPages: 1, hasNext: false, hasPrev: false },
    });
  });

  it('generates flashcards from a selected ready document', async () => {
    const user = userEvent.setup();
    flashcardsApi.generateFlashcards.mockResolvedValueOnce({ data: sampleCards });

    renderWithProviders(<FlashcardsPage />);
    await screen.findByRole('option', { name: /OS_Lecture_4\.pdf \(20p\)/i });

    const countInput = screen.getByLabelText(/card count/i);
    await user.clear(countInput);
    await user.type(countInput, '5');
    await user.click(screen.getByRole('button', { name: /generate flashcards/i }));

    await waitFor(() => {
      expect(flashcardsApi.generateFlashcards).toHaveBeenCalledWith({
        documentId: 'doc-1',
        count: 5,
      });
    });
  });

  it('flips card with keyboard Space/Enter and submits spaced repetition confidence review', async () => {
    const user = userEvent.setup();
    flashcardsApi.reviewFlashcard.mockResolvedValueOnce({
      data: {
        ...sampleCards[0],
        reviewCount: 1,
        lastConfidence: 'good',
        lastReviewedAt: '2026-12-26T12:00:00.000Z',
        nextReviewAt: '2026-12-29T12:00:00.000Z',
      },
    });

    renderWithProviders(<FlashcardsPage />);
    const cardButton = await screen.findByRole('button', {
      name: /flashcard question shown/i,
    });

    expect(cardButton).toHaveTextContent(/four coffman conditions/i);

    cardButton.focus();
    await user.keyboard('{Enter}');
    expect(
      screen.getByRole('button', { name: /flashcard answer shown/i }),
    ).toHaveTextContent(/mutual exclusion/i);

    await user.click(screen.getByRole('button', { name: /good/i }));
    await waitFor(() => {
      expect(flashcardsApi.reviewFlashcard).toHaveBeenCalledWith('fc-1', 'good');
    });
  });

  it('deletes a flashcard after confirmation dialog', async () => {
    const user = userEvent.setup();
    flashcardsApi.deleteFlashcard.mockResolvedValueOnce({
      data: { id: 'fc-1', deleted: true },
    });

    renderWithProviders(<FlashcardsPage />);
    const deleteBtn = await screen.findByRole('button', {
      name: /delete flashcard: what are the four coffman conditions/i,
    });
    await user.click(deleteBtn);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/delete flashcard\?/i);

    await user.click(screen.getByRole('button', { name: /^delete$/i }));
    await waitFor(() => {
      expect(flashcardsApi.deleteFlashcard).toHaveBeenCalledWith('fc-1');
    });
  });

  it('passes dueOnly query param when toggling Due only', async () => {
    const user = userEvent.setup();
    renderWithProviders(<FlashcardsPage />);
    await screen.findByRole('button', { name: /flashcard question shown/i });

    await user.click(screen.getByLabelText(/due only/i));
    await waitFor(() => {
      expect(flashcardsApi.listFlashcards).toHaveBeenCalledWith(
        expect.objectContaining({ dueOnly: true }),
        expect.anything(),
      );
    });
  });
});
