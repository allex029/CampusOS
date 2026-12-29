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
    window.localStorage.clear();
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

  it('renders public landing page at / when signed out and Go to dashboard when signed in', async () => {
    const { unmount } = renderWithProviders(<AppRoutes />, {
      route: '/',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });

    expect(
      await screen.findByRole('heading', { name: /one intelligent platform for your student life/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /get started/i }).length).toBeGreaterThanOrEqual(1);
    unmount();

    renderWithProviders(<AppRoutes />, { route: '/' });
    expect(
      await screen.findAllByRole('link', { name: /go to dashboard/i }),
    ).not.toHaveLength(0);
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

  it('renders /signup and /forgot-password routes when signed out', async () => {
    const { unmount } = renderWithProviders(<AppRoutes />, {
      route: '/signup',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });
    expect(
      await screen.findByRole('heading', { name: /create your account/i }),
    ).toBeInTheDocument();
    unmount();

    renderWithProviders(<AppRoutes />, {
      route: '/forgot-password',
      authValue: { isAuthenticated: false, user: null, profile: null },
    });
    expect(
      await screen.findByRole('heading', { name: /reset your password/i }),
    ).toBeInTheDocument();
  });

  it('renders all 11 navigation routes, unread badge, skip link, and collapse toggle on /dashboard', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/dashboard' });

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
      'Exam Planner',
      'Past Papers',
      'Mock Tests',
      'Notifications',
      'Settings',
    ];
    for (const label of expectedLabels) {
      expect(nav).toHaveTextContent(label);
    }
    expect(nav).not.toHaveTextContent('Admin');

    expect(screen.getByRole('link', { name: /skip to main content/i })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(await screen.findByLabelText(/2 unread notifications/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /collapse sidebar/i }));
    expect(screen.getByRole('button', { name: /expand sidebar/i })).toBeInTheDocument();
  });

  it('redirects admin from /dashboard straight to /admin and hides all student menu items', async () => {
    renderWithProviders(<AppRoutes />, {
      route: '/dashboard',
      authValue: {
        isAuthenticated: true,
        user: { uid: 'admin1', email: 'admin@example.com' },
        profile: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
      },
    });

    const nav = await screen.findByRole('navigation', { name: /main navigation/i });
    expect(await screen.findByRole('heading', { name: /^admin$/i })).toBeInTheDocument();
    expect(nav).toHaveTextContent('Admin');
    expect(screen.getByText('Admin Console')).toBeInTheDocument();

    const hiddenStudentLabels = [
      'Dashboard',
      'My Notes & AI Chat',
      'MCQ Quiz',
      'Summaries',
      'Flashcards',
      'Assignments',
      'Exam Timetable',
      'Attendance',
      'Study Planner',
      'Exam Planner',
      'Past Papers',
      'Mock Tests',
      'Notifications',
      'Settings',
    ];
    for (const label of hiddenStudentLabels) {
      expect(nav).not.toHaveTextContent(label);
    }
    expect(screen.queryByRole('link', { name: /notifications/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /account settings/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/pending assignments/i)).not.toBeInTheDocument();
    expect(notificationsApi.listNotifications).not.toHaveBeenCalled();
  });

  it('shows Loading workspace on /login while profile loads and redirects admin straight to /admin', async () => {
    const { unmount } = renderWithProviders(<AppRoutes />, {
      route: '/login',
      authValue: {
        isAuthenticated: true,
        loading: false,
        profileLoading: true,
        user: { uid: 'admin1', email: 'admin@example.com' },
        profile: null,
      },
    });
    expect(await screen.findByText(/loading workspace/i)).toBeInTheDocument();
    unmount();

    renderWithProviders(<AppRoutes />, {
      route: '/login',
      authValue: {
        isAuthenticated: true,
        loading: false,
        profileLoading: false,
        user: { uid: 'admin1', email: 'admin@example.com' },
        profile: { id: 'a1', name: 'Admin', email: 'admin@example.com', role: 'admin' },
      },
    });
    expect(await screen.findByRole('heading', { name: /^admin$/i })).toBeInTheDocument();
    expect(screen.queryByText(/pending assignments/i)).not.toBeInTheDocument();
  });

  it('waits for profileLoading before rendering student sidebar to prevent admin flicker', async () => {
    renderWithProviders(<AppRoutes />, {
      route: '/dashboard',
      authValue: {
        isAuthenticated: true,
        loading: false,
        profileLoading: true,
        user: { uid: 'admin1', email: 'admin@example.com' },
        profile: null,
      },
    });

    expect(await screen.findByText(/loading workspace/i)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: /main navigation/i })).not.toBeInTheDocument();
  });
});
