import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PlanningPage } from '../src/pages/PlanningPage.jsx';
import { planningApi } from '../src/api/planning.api.js';
import { academicApi } from '../src/api/academic.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/planning.api.js', () => ({
  planningApi: {
    getWeakTopics: vi.fn(),
    getAttendanceCalculator: vi.fn(),
    generateRevisionPlan: vi.fn(),
    listRevisionPlans: vi.fn(),
    saveRevisionPlan: vi.fn(),
  },
}));

vi.mock('../src/api/academic.api.js', () => ({
  academicApi: {
    listSubjects: vi.fn(),
    listExams: vi.fn(),
  },
}));

describe('PlanningPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    academicApi.listSubjects.mockResolvedValue({
      data: [
        { id: 'subj-1', name: 'Machine Learning', code: 'CS401', color: '#3b82f6' },
        { id: 'subj-2', name: 'Operating Systems', code: 'CS302', color: '#8b5cf6' },
      ],
    });
    academicApi.listExams.mockResolvedValue({
      data: [
        { id: 'exam-1', title: 'ML Midterm', startsAt: '2027-01-05T09:00:00.000Z' },
      ],
    });
    planningApi.getWeakTopics.mockResolvedValue({
      data: {
        topics: [
          {
            key: 'set1::0',
            mcqSetId: 'set1',
            documentId: 'doc-1',
            documentName: 'ML Lecture Notes.pdf',
            questionIndex: 0,
            topic: 'Gradient Boosting',
            page: 14,
            totalAttempts: 4,
            correctAttempts: 1,
            wrongAttempts: 3,
            accuracy: 25,
          },
        ],
        summary: {
          totalTopics: 1,
          weakCount: 1,
          totalAttempts: 4,
          totalWrong: 3,
        },
      },
    });
    planningApi.listRevisionPlans.mockResolvedValue({ data: [] });
    planningApi.getAttendanceCalculator.mockImplementation(async (target = 75) => ({
      data: {
        targetPercentage: target,
        overall: {
          totalClasses: 10,
          present: 7,
          absent: 3,
          excused: 1,
          percentage: 70,
          meetsTarget: target <= 70,
          canMiss: target <= 70 ? 0 : 0,
          mustAttend: target <= 70 ? 0 : Math.ceil((target * 10 - 700) / (100 - target)),
          unreachable: false,
          status: target <= 70 ? 'safe' : 'at_risk',
        },
        subjects: [
          {
            subjectId: 'subj-1',
            name: 'Machine Learning',
            code: 'CS401',
            color: '#3b82f6',
            totalClasses: 10,
            present: 9,
            absent: 1,
            excused: 0,
            percentage: 90,
            meetsTarget: target <= 90,
            canMiss: target <= 90 ? Math.floor((9 * 100) / target - 10) : 0,
            mustAttend: 0,
            unreachable: false,
            status: 'safe',
          },
          {
            subjectId: 'subj-2',
            name: 'Operating Systems',
            code: 'CS302',
            color: '#8b5cf6',
            totalClasses: 0,
            present: 0,
            absent: 0,
            excused: 0,
            percentage: null,
            meetsTarget: null,
            canMiss: 0,
            mustAttend: 0,
            unreachable: false,
            status: 'no_classes',
          },
        ],
      },
    }));
  });

  it('renders all 3 tabs and displays weak topic diagnostics with source links', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlanningPage />);

    expect(screen.getByRole('tab', { name: /weak topics/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /exam revision planner/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /attendance calculator/i })).toBeInTheDocument();

    expect(await screen.findByText('Gradient Boosting')).toBeInTheDocument();
    expect(screen.getByText('ML Lecture Notes.pdf')).toBeInTheDocument();
    expect(screen.getByText('Page 14')).toBeInTheDocument();
    expect(screen.getByText('3 wrong / 4 attempts')).toBeInTheDocument();
    expect(screen.getByText('25% accuracy')).toBeInTheDocument();

    const studyLink = screen.getByRole('link', { name: /study this/i });
    expect(studyLink).toHaveAttribute('href', expect.stringContaining('/notes-chat'));

    await user.click(screen.getByRole('tab', { name: /exam revision planner/i }));
    expect(await screen.findByText(/generate exam revision draft/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /attendance calculator/i }));
    expect(await screen.findByText(/target attendance percentage/i)).toBeInTheDocument();
  });

  it('generates a revision draft, edits an item inline, and saves to Study Planner', async () => {
    const user = userEvent.setup();
    planningApi.generateRevisionPlan.mockResolvedValueOnce({
      data: {
        title: 'ML Midterm Revision Plan',
        startDate: '2026-12-30',
        endDate: '2027-01-05',
        days: 7,
        dailyHours: 3,
        items: [
          {
            date: '2026-12-30',
            subjectId: 'subj-1',
            subjectName: 'Machine Learning',
            topic: 'ML Midterm — Revision Block 1',
            examId: 'exam-1',
            durationMinutes: 60,
            source: 'exam',
          },
        ],
        summary: {
          totalItems: 1,
          totalMinutes: 60,
          examBlocks: 1,
          weakTopicBlocks: 0,
          unfinishedBlocks: 0,
        },
      },
    });
    planningApi.saveRevisionPlan.mockResolvedValueOnce({
      data: {
        plan: { id: 'plan-1', title: 'ML Midterm Revision Plan', items: [] },
        createdSessions: [{ id: 'sess-1' }],
      },
    });

    renderWithProviders(<PlanningPage />);
    await user.click(screen.getByRole('tab', { name: /exam revision planner/i }));

    await user.click(await screen.findByRole('button', { name: /generate draft/i }));

    const topicInput = await screen.findByDisplayValue('ML Midterm — Revision Block 1');
    await user.clear(topicInput);
    await user.type(topicInput, 'Decision Trees & Boosting');

    const minutesInput = screen.getByLabelText(/^minutes$/i);
    fireEvent.change(minutesInput, { target: { value: '90' } });

    await user.click(screen.getByRole('button', { name: /save to study planner/i }));

    await waitFor(() => {
      expect(planningApi.saveRevisionPlan).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'ML Midterm Revision Plan',
          items: [
            expect.objectContaining({
              date: '2026-12-30',
              subjectId: 'subj-1',
              topic: 'Decision Trees & Boosting',
              durationMinutes: 90,
              source: 'exam',
            }),
          ],
        }),
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /save to study planner/i })).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/toast is not a function/i)).not.toBeInTheDocument();
    expect(await screen.findByText(/revision plan saved/i)).toBeInTheDocument();
  });

  it('updates attendance target percentage and shows safe margin / zero-class states', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PlanningPage />);

    await user.click(screen.getByRole('tab', { name: /attendance calculator/i }));

    expect(await screen.findByText(/can miss 2 classes/i)).toBeInTheDocument();
    expect(screen.getByText(/no classes yet/i)).toBeInTheDocument();

    const targetInput = screen.getByLabelText(/target %/i);
    fireEvent.change(targetInput, { target: { value: '90' } });

    await waitFor(() => {
      expect(planningApi.getAttendanceCalculator).toHaveBeenCalledWith(90, expect.anything());
    });

    expect(await screen.findByText(/can miss 0 classes/i)).toBeInTheDocument();
  });
});
