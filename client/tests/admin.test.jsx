import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AdminPage } from '../src/pages/AdminPage.jsx';
import { adminApi } from '../src/api/admin.api.js';
import { renderWithProviders } from './test-utils.jsx';

vi.mock('../src/api/admin.api.js', () => ({
  adminApi: {
    getOverview: vi.fn(),
    getAiUsage: vi.fn(),
    listJobs: vi.fn(),
    retryJob: vi.fn(),
    cancelJob: vi.fn(),
    listUsers: vi.fn(),
    blockUser: vi.fn(),
    unblockUser: vi.fn(),
    updateUserQuota: vi.fn(),
    getHealth: vi.fn(),
    listAnnouncements: vi.fn(),
    createAnnouncement: vi.fn(),
    deleteAnnouncement: vi.fn(),
    listAuditLogs: vi.fn(),
  },
}));

describe('AdminPage', () => {
  const adminProfile = {
    id: 'admin-1',
    name: 'Site Admin',
    email: 'admin@campus.edu',
    role: 'admin',
    timezone: 'Asia/Kolkata',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.getOverview.mockResolvedValue({
      data: {
        users: { total: 42, activeLast7d: 18, blocked: 2 },
        documents: { total: 105, storageBytes: 5 * 1024 * 1024, gridfsFiles: 105 },
        summaryJobs: {
          total: 15,
          byStatus: {
            queued: 1,
            processing: 2,
            paused: 1,
            completed: 9,
            failed: 1,
            cancelled: 1,
          },
        },
      },
    });
    adminApi.getAiUsage.mockResolvedValue({
      data: {
        date: '20261229',
        providers: {
          groq: {
            calls: 25,
            tokens: 14000,
            errors: 1,
            rateLimits429: 0,
            model: 'openai/gpt-oss-20b',
            remainingRequests: 75,
            remainingTokens: 6000,
            updatedAt: '2026-12-29T12:00:00.000Z',
          },
          nvidia: {
            calls: 10,
            tokens: 8000,
            errors: 0,
            rateLimits429: 2,
            model: 'nvidia/nemotron',
            remainingRequests: null,
            remainingTokens: null,
            updatedAt: '2026-12-29T12:00:00.000Z',
          },
        },
      },
    });
    adminApi.listUsers.mockResolvedValue({
      data: [
        {
          id: 'admin-1',
          name: 'Site Admin',
          email: 'admin@campus.edu',
          role: 'admin',
          isBlocked: false,
          blockedReason: '',
          dailyAiLimit: null,
          aiUsedToday: 3,
          lastActiveAt: '2026-12-29T10:00:00.000Z',
        },
        {
          id: 'student-1',
          name: 'Riya Verma',
          email: 'riya@campus.edu',
          role: 'student',
          isBlocked: false,
          blockedReason: '',
          dailyAiLimit: 100,
          aiUsedToday: 12,
          lastActiveAt: '2026-12-29T11:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 20, total: 2, totalPages: 1, hasNext: false, hasPrev: false },
    });
    adminApi.listJobs.mockResolvedValue({
      data: [
        {
          id: 'job-1',
          documentName: 'OS_Notes.pdf',
          startPage: 1,
          endPage: 20,
          phase: 'mapping',
          status: 'failed',
          completedBatches: 2,
          totalBatches: 5,
          provider: 'nvidia',
          callCount: 2,
          tokensUsed: 1800,
          error: 'Upstream timeout',
          updatedAt: '2026-12-29T10:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
    });
    adminApi.getHealth.mockResolvedValue({
      data: {
        status: 'degraded',
        timestamp: '2026-12-29T12:00:00.000Z',
        checks: {
          mongo: { status: 'up' },
          redis: { status: 'up' },
          chroma: { status: 'up', endpoint: 'v2' },
          worker: { status: 'stale', ageSeconds: 95, stale: true },
        },
      },
    });
    adminApi.listAnnouncements.mockResolvedValue({
      data: [
        {
          id: 'ann-1',
          title: 'Welcome back',
          body: 'New term starts Monday.',
          authorEmail: 'admin@campus.edu',
          sentCount: 40,
          createdAt: '2026-12-29T09:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
    });
    adminApi.listAuditLogs.mockResolvedValue({
      data: [
        {
          id: 'log-1',
          actorEmail: 'admin@campus.edu',
          action: 'user.quota',
          targetType: 'user',
          targetId: 'student-1',
          metadata: { dailyAiLimit: 100 },
          createdAt: '2026-12-29T08:00:00.000Z',
        },
      ],
      pagination: { page: 1, limit: 25, total: 1, totalPages: 1, hasNext: false, hasPrev: false },
    });
  });

  it('renders all tabs and displays overview cards', async () => {
    renderWithProviders(<AdminPage />, { authValue: { profile: adminProfile } });

    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(screen.getByText('105')).toBeInTheDocument();
    expect(screen.getByText('5.0 MB')).toBeInTheDocument();

    for (const label of ['Overview', 'AI Usage', 'Jobs', 'Users', 'Health', 'Announcements', 'Audit Log']) {
      expect(screen.getByRole('tab', { name: label })).toBeInTheDocument();
    }
  });

  it('switches to Users tab, disables self-block, and confirms blocking another user', async () => {
    const user = userEvent.setup();
    adminApi.blockUser.mockResolvedValueOnce({
      data: { id: 'student-1', isBlocked: true, blockedReason: 'Policy violation' },
    });

    renderWithProviders(<AdminPage />, { authValue: { profile: adminProfile } });
    await user.click(screen.getByRole('tab', { name: 'Users' }));

    expect(await screen.findByText('riya@campus.edu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /block admin@campus\.edu/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /block riya@campus\.edu/i }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/block user account\?/i);

    await user.type(screen.getByLabelText(/reason/i), 'Policy violation');
    await user.click(screen.getByRole('button', { name: /confirm block/i }));

    await waitFor(() => {
      expect(adminApi.blockUser).toHaveBeenCalledWith('student-1', 'Policy violation');
    });
  });

  it('switches to Announcements tab and creates a new announcement', async () => {
    const user = userEvent.setup();
    adminApi.createAnnouncement.mockResolvedValueOnce({
      data: {
        id: 'ann-2',
        title: 'Maintenance Notice',
        body: 'Brief maintenance on Sunday.',
        authorEmail: 'admin@campus.edu',
        sentCount: 40,
      },
    });

    renderWithProviders(<AdminPage />, { authValue: { profile: adminProfile } });
    await user.click(screen.getByRole('tab', { name: 'Announcements' }));

    expect(await screen.findByText('Welcome back')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^title/i), 'Maintenance Notice');
    await user.type(screen.getByLabelText(/^message/i), 'Brief maintenance on Sunday.');
    await user.click(screen.getByRole('button', { name: /send announcement/i }));

    await waitFor(() => {
      expect(adminApi.createAnnouncement).toHaveBeenCalledWith({
        title: 'Maintenance Notice',
        body: 'Brief maintenance on Sunday.',
      });
    });
  });

  it('displays stale worker heartbeat on Health tab and retries jobs on Jobs tab', async () => {
    const user = userEvent.setup();
    adminApi.retryJob.mockResolvedValueOnce({ data: { id: 'job-1', status: 'queued' } });

    renderWithProviders(<AdminPage />, { authValue: { profile: adminProfile } });
    await user.click(screen.getByRole('tab', { name: 'Health' }));
    expect(await screen.findByText(/95s ago \(stale\)/i)).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Jobs' }));
    expect(await screen.findByText('OS_Notes.pdf')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /retry job OS_Notes\.pdf/i }));

    await waitFor(() => {
      expect(adminApi.retryJob).toHaveBeenCalledWith('job-1');
    });
  });
});
