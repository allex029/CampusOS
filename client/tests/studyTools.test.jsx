import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PastPapersPage } from '../src/pages/PastPapersPage.jsx';
import { MockTestsPage } from '../src/pages/MockTestsPage.jsx';
import { SummariesPage } from '../src/pages/SummariesPage.jsx';
import { FlashcardsPage } from '../src/pages/FlashcardsPage.jsx';
import { ExamsPage } from '../src/pages/ExamsPage.jsx';
import { academicApi } from '../src/api/academic.api.js';
import { ragApi } from '../src/api/rag.api.js';
import { mcqsApi } from '../src/api/mcqs.api.js';
import { summariesApi } from '../src/api/summaries.api.js';
import { flashcardsApi } from '../src/api/flashcards.api.js';
import { studyToolsApi } from '../src/api/studyTools.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/academic.api.js', () => ({
  academicApi: {
    listSubjects: vi.fn(),
    listExams: vi.fn(),
    createExam: vi.fn(),
    updateExam: vi.fn(),
    deleteExam: vi.fn(),
  },
}));

vi.mock('../src/api/rag.api.js', () => ({
  ragApi: { listDocuments: vi.fn() },
}));

vi.mock('../src/api/mcqs.api.js', () => ({
  mcqsApi: { list: vi.fn() },
}));

vi.mock('../src/api/summaries.api.js', () => ({
  summariesApi: {
    listSummaries: vi.fn(),
    listSummaryJobs: vi.fn(),
    generateSummary: vi.fn(),
    cancelSummaryJob: vi.fn(),
    retrySummaryJob: vi.fn(),
    deleteSummary: vi.fn(),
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

vi.mock('../src/api/studyTools.api.js', () => ({
  studyToolsApi: {
    listPastPapers: vi.fn(),
    uploadPastPaper: vi.fn(),
    analyzePastPapers: vi.fn(),
    deletePastPaper: vi.fn(),
    createMockTest: vi.fn(),
    listMockTests: vi.fn(),
    getMockTest: vi.fn(),
    saveMockAnswers: vi.fn(),
    submitMockTest: vi.fn(),
    exportSummaryPdf: vi.fn(),
    exportFlashcardsPdf: vi.fn(),
    exportCalendarIcs: vi.fn(),
  },
}));

describe('Track C Study Tools UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    academicApi.listSubjects.mockResolvedValue({
      data: [{ id: 'sub-1', code: 'CS301', name: 'Machine Learning', color: '#6366f1' }],
    });
    academicApi.listExams.mockResolvedValue({
      data: [
        {
          id: 'exam-1',
          title: 'ML Midterm',
          startsAt: '2026-12-30T09:00:00.000Z',
          location: 'Hall A',
          subjectId: { id: 'sub-1', code: 'CS301', name: 'Machine Learning', color: '#6366f1' },
        },
      ],
    });
    ragApi.listDocuments.mockResolvedValue({
      data: [{ id: 'doc-1', name: 'ML_Guide.pdf', pageCount: 8, status: 'ready' }],
    });
    mcqsApi.list.mockResolvedValue({
      data: [{ id: 'mcq-1', title: 'ML Practice Quiz', questions: [{}, {}, {}] }],
    });
    summariesApi.listSummaries.mockResolvedValue({
      data: [
        {
          id: 'sum-1',
          documentName: 'ML_Guide.pdf',
          scope: 'whole',
          startPage: 1,
          endPage: 8,
          pagesCovered: '1-8 of 8',
          summary: 'Overview of ML concepts.',
          keyPoints: ['Trees and Boosting'],
          chunkCount: 2,
          createdAt: '2026-12-20T10:00:00.000Z',
        },
      ],
    });
    summariesApi.listSummaryJobs.mockResolvedValue({ data: [] });
    flashcardsApi.listFlashcards.mockResolvedValue({
      data: [
        {
          id: 'fc-1',
          documentName: 'ML_Guide.pdf',
          page: 4,
          front: 'What is boosting?',
          back: 'Sequential ensemble of weak learners.',
          reviewCount: 0,
        },
      ],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
    });
  });

  it('PastPapersPage selects papers, runs analysis, and renders paper + page badges', async () => {
    const user = userEvent.setup();
    studyToolsApi.listPastPapers.mockResolvedValue({
      data: [
        {
          id: 'pp-1',
          name: 'ML_2024.pdf',
          year: 2024,
          examType: 'Midterm',
          pageCount: 4,
          sizeBytes: 102400,
          createdAt: '2026-12-20T10:00:00.000Z',
        },
      ],
    });
    studyToolsApi.analyzePastPapers.mockResolvedValue({
      data: {
        repeatedQuestions: [
          {
            question: 'Explain gradient boosting vs bagging.',
            occurrences: [{ paperId: 'pp-1', paperName: 'ML_2024.pdf', page: 3 }],
          },
        ],
        importantTopics: [
          {
            topic: 'Decision Trees',
            frequency: 2,
            papers: [{ paperId: 'pp-1', paperName: 'ML_2024.pdf', page: 2 }],
          },
        ],
      },
    });

    renderWithProviders(<PastPapersPage />);

    const checkbox = await screen.findByLabelText(/select ML_2024\.pdf/i);
    await user.click(checkbox);
    await user.click(screen.getByRole('button', { name: /analyze selected \(1\)/i }));

    expect(await screen.findByText('Explain gradient boosting vs bagging.')).toBeInTheDocument();
    expect(screen.getByText('ML_2024.pdf · p.3')).toBeInTheDocument();
    expect(screen.getByText('Decision Trees')).toBeInTheDocument();
    expect(screen.getByText('ML_2024.pdf · p.2')).toBeInTheDocument();
  });

  it('MockTestsPage starts a timed test, shows timer, hides answers, and reviews after submit', async () => {
    const user = userEvent.setup();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    const inProgress = {
      id: 'mt-1',
      title: 'ML Practice Quiz (Mock Test)',
      status: 'in_progress',
      durationMinutes: 10,
      startedAt: new Date().toISOString(),
      expiresAt,
      autoSubmitted: false,
      total: 1,
      score: null,
      percentage: null,
      answers: [-1],
      questions: [
        {
          question: 'Which model reduces variance via bagging?',
          options: ['Random Forest', 'Perceptron', 'KNN', 'Linear Regression'],
          page: 4,
        },
      ],
    };
    const submitted = {
      ...inProgress,
      status: 'submitted',
      submittedAt: new Date().toISOString(),
      answers: [0],
      score: 1,
      percentage: 100,
      questions: [
        {
          ...inProgress.questions[0],
          correctIndex: 0,
          explanation: 'Random Forest averages bootstrapped decision trees.',
        },
      ],
      results: [
        {
          index: 0,
          selectedIndex: 0,
          correctIndex: 0,
          isCorrect: true,
          page: 4,
          explanation: 'Random Forest averages bootstrapped decision trees.',
        },
      ],
    };

    studyToolsApi.listMockTests.mockResolvedValue({ data: [] });
    studyToolsApi.createMockTest.mockResolvedValue({ data: inProgress });
    studyToolsApi.getMockTest.mockResolvedValue({ data: inProgress });
    studyToolsApi.submitMockTest.mockResolvedValue({ data: submitted });

    renderWithProviders(<MockTestsPage />);

    await waitFor(() => expect(mcqsApi.list).toHaveBeenCalled());
    await user.click(screen.getByRole('button', { name: /start mock test/i }));

    expect(await screen.findByText('Which model reduces variance via bagging?')).toBeInTheDocument();
    expect(screen.getByRole('timer')).toBeInTheDocument();
    expect(screen.queryByText(/explanation:/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Random Forest/i }));
    await user.click(screen.getByRole('button', { name: /submit test/i }));

    expect(await screen.findByText(/1\/1 \(100%\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Random Forest averages bootstrapped decision trees/i)).toBeInTheDocument();
  });

  it('wires Export PDF and Export .ics buttons across Summaries, Flashcards, and Exams', async () => {
    const user = userEvent.setup();
    studyToolsApi.exportSummaryPdf.mockResolvedValue({ filename: 'sum.pdf' });
    studyToolsApi.exportFlashcardsPdf.mockResolvedValue({ filename: 'fc.pdf' });
    studyToolsApi.exportCalendarIcs.mockResolvedValue({ filename: 'cal.ics' });

    const { unmount: u1 } = renderWithProviders(<SummariesPage />);
    await user.click(await screen.findByRole('button', { name: /export pdf for ML_Guide\.pdf/i }));
    expect(studyToolsApi.exportSummaryPdf).toHaveBeenCalledWith('sum-1', 'ML_Guide_summary.pdf');
    u1();

    const { unmount: u2 } = renderWithProviders(<FlashcardsPage />);
    await user.click(await screen.findByRole('button', { name: /export pdf/i }));
    expect(studyToolsApi.exportFlashcardsPdf).toHaveBeenCalledWith(undefined);
    u2();

    renderWithProviders(<ExamsPage />);
    await user.click(await screen.findByRole('button', { name: /export \.ics/i }));
    expect(studyToolsApi.exportCalendarIcs).toHaveBeenCalled();
  });
});
