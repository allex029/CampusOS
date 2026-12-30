import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DashboardPage } from '../src/pages/DashboardPage.jsx';
import { academicApi } from '../src/api/academic.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/academic.api.js', () => ({
  academicApi: {
    getDashboard: vi.fn(),
  },
}));

describe('DashboardPage', () => {
  beforeEach(() => {
    academicApi.getDashboard.mockReset();
  });

  it('shows loading skeleton while fetching dashboard', () => {
    academicApi.getDashboard.mockReturnValue(new Promise(() => {}));
    renderWithProviders(<DashboardPage />);
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });

  it('shows error state and retries when retry is clicked', async () => {
    const user = userEvent.setup();
    academicApi.getDashboard
      .mockRejectedValueOnce(new Error('Network down'))
      .mockResolvedValueOnce({
        data: {
          pendingAssignments: [],
          upcomingExams: [],
          attendanceSummary: { threshold: 75, overall: { percentage: null }, subjects: [] },
          todayStudySessions: [],
          unreadNotifications: 0,
          stats: { pendingCount: 0, upcomingExamCount: 0, documentCount: 0, todayStudyMinutes: 0 },
        },
      });

    renderWithProviders(<DashboardPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Network down');

    await user.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText(/you're all caught up/i)).toBeInTheDocument();
  });

  it('renders clean empty states when student has no data', async () => {
    academicApi.getDashboard.mockResolvedValueOnce({
      data: {
        pendingAssignments: [],
        upcomingExams: [],
        attendanceSummary: { threshold: 75, overall: { percentage: null }, subjects: [] },
        todayStudySessions: [],
        unreadNotifications: 0,
        stats: { pendingCount: 0, upcomingExamCount: 0, documentCount: 0, todayStudyMinutes: 0 },
      },
    });

    renderWithProviders(<DashboardPage />);
    expect(await screen.findByText(/you're all caught up/i)).toBeInTheDocument();
    expect(screen.getByText(/no upcoming exams/i)).toBeInTheDocument();
    expect(screen.getByText(/no study sessions today/i)).toBeInTheDocument();
    expect(screen.getByText(/overall: —/i)).toBeInTheDocument();
  });

  it('renders populated stats, unread notifications, and below-threshold warning', async () => {
    academicApi.getDashboard.mockResolvedValueOnce({
      data: {
        pendingAssignments: [
          {
            id: 'a1',
            title: 'Binary Trees Lab',
            dueAt: '2026-12-28T10:00:00.000Z',
            priority: 'high',
            status: 'pending',
            subjectId: { id: 's1', name: 'Algorithms', code: 'CS301', color: '#3b82f6' },
          },
        ],
        upcomingExams: [
          {
            id: 'e1',
            title: 'OS Midterm',
            startsAt: '2026-12-30T04:30:00.000Z',
            location: 'Hall A',
            subjectId: { id: 's2', name: 'Operating Systems', code: 'CS302', color: '#8b5cf6' },
          },
        ],
        attendanceSummary: {
          threshold: 75,
          overall: { percentage: 68.5, belowThreshold: true },
          subjects: [
            {
              subjectId: 's1',
              name: 'Algorithms',
              code: 'CS301',
              color: '#3b82f6',
              totalClasses: 10,
              present: 6,
              absent: 4,
              excused: 0,
              percentage: 60,
              belowThreshold: true,
              classesNeeded: 6,
            },
          ],
        },
        todayStudySessions: [
          {
            id: 'st1',
            title: 'Graphs revision',
            startsAt: '2026-12-26T12:00:00.000Z',
            durationMinutes: 90,
            status: 'planned',
            subjectId: { id: 's1', name: 'Algorithms', code: 'CS301', color: '#3b82f6' },
          },
        ],
        unreadNotifications: 3,
        stats: {
          pendingCount: 1,
          upcomingExamCount: 1,
          documentCount: 4,
          todayStudyMinutes: 90,
        },
      },
    });

    renderWithProviders(<DashboardPage />);
    expect((await screen.findAllByText('Binary Trees Lab')).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('OS Midterm').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Graphs revision').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('1h 30m')).toBeInTheDocument();
    expect(screen.getByText(/1 below 75%/i)).toBeInTheDocument();
    expect(screen.getByText(/CS301: 60% \(attend 6\)/i)).toBeInTheDocument();
    expect(screen.getByText(/unread notifications/i)).toBeInTheDocument();
  });
});
