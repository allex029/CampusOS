import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppRoutes } from '../src/routes/AppRoutes.jsx';
import { academicApi } from '../src/api/academic.api.js';
import { notificationsApi } from '../src/api/notifications.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/academic.api.js', () => ({
  academicApi: {
    getDashboard: vi.fn(),
    listSubjects: vi.fn(),
    listAssignments: vi.fn(),
    listExams: vi.fn(),
    listStudySessions: vi.fn(),
    listAttendance: vi.fn(),
    getAttendanceSummary: vi.fn(),
  },
}));

vi.mock('../src/api/notifications.api.js', () => ({
  notificationsApi: {
    listNotifications: vi.fn(),
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  },
}));

describe('auth and routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    academicApi.getDashboard.mockResolvedValue({
      data: {
        pendingAssignments: [],
        upcomingExams: [],
        attendanceSummary: { threshold: 75, overall: { percentage: null }, subjects: [] },
        todayStudySessions: [],
        unreadNotifications: 2,
        stats: { pendingCount: 0, upcomingExamCount: 0, documentCount: 0, todayStudyMinutes: 0 },
      },
    });
    notificationsApi.listNotifications.mockResolvedValue({
      data: [],
      pagination: { page: 1, limit: 1, total: 0, totalPages: 0, hasNext: false, hasPrev: false },
      unreadCount: 2,
    });
  });

  it('redirects unauthenticated users to /login', async () => {
    renderWithProviders(<AppRoutes />, {
      route: '/assignments',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });

    expect(await screen.findByRole('heading', { name: /sign in to campusos/i })).toBeInTheDocument();
  });

  it('validates login form before calling signInWithEmail', async () => {
    const user = userEvent.setup();
    const signInWithEmail = vi.fn();
    renderWithProviders(<AppRoutes />, {
      route: '/login',
      authValue: { isAuthenticated: false, user: null, profile: null, signInWithEmail },
    });

    await user.click(screen.getByRole('button', { name: /^sign in$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/email and password/i);
    expect(signInWithEmail).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/email address/i), 'student@campus.edu');
    await user.type(screen.getByLabelText(/password/i), 'secret123');
    signInWithEmail.mockResolvedValueOnce({ uid: '1' });
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    await waitFor(() => {
      expect(signInWithEmail).toHaveBeenCalledWith('student@campus.edu', 'secret123');
    });
  });

  it('renders all 8 navigation routes, unread badge, skip link, and collapse toggle', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/' });

    const nav = await screen.findByRole('navigation', { name: /main navigation/i });
    const expectedLabels = [
      'Dashboard',
      'My Notes & AI Chat',
      'MCQ Quiz',
      'Summaries',
      'Flashcards',
      'Assignments',
      'Exam Timetable',
      'Attendance',
      'Study Planner',
      'Notifications',
      'Settings',
    ];
    for (const label of expectedLabels) {
      expect(nav).toHaveTextContent(label);
    }

    expect(screen.getByRole('link', { name: /skip to main content/i })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(await screen.findByLabelText(/2 unread notifications/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /collapse sidebar/i }));
    expect(screen.getByRole('button', { name: /expand sidebar/i })).toBeInTheDocument();
  });
});
