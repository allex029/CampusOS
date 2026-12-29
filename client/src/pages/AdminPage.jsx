import { useCallback, useState } from 'react';
import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  FileText,
  HardDrive,
  History,
  LayoutDashboard,
  Megaphone,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Shield,
  ShieldBan,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card, CardHeader, StatCard } from '../components/ui/Card.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Field, Input, Select, Textarea } from '../components/ui/FormFields.jsx';
import { Modal } from '../components/ui/Modal.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  useAdminAiUsage,
  useAdminAnnouncements,
  useAdminAuditLogs,
  useAdminHealth,
  useAdminJobs,
  useAdminOverview,
  useAdminUsers,
  useBlockUser,
  useCancelAdminJob,
  useCreateAnnouncement,
  useDeleteAnnouncement,
  useRetryAdminJob,
  useUnblockUser,
  useUpdateUserQuota,
} from '../hooks/useAdmin.js';
import { formatDateTime } from '../utils/date.js';
import { cn, extractErrorMessage, formatBytes } from '../utils/format.js';

const TABS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'ai-usage', label: 'AI Usage', icon: Cpu },
  { id: 'jobs', label: 'Jobs', icon: BarChart3 },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'health', label: 'Health', icon: Activity },
  { id: 'announcements', label: 'Announcements', icon: Megaphone },
  { id: 'audit-logs', label: 'Audit Log', icon: History },
];

const JOB_STATUS_TONES = {
  queued: 'blue',
  processing: 'purple',
  paused: 'amber',
  completed: 'emerald',
  failed: 'rose',
  cancelled: 'slate',
};

const HEALTH_STATUS_TONES = {
  up: 'emerald',
  healthy: 'emerald',
  stale: 'amber',
  degraded: 'amber',
  down: 'rose',
  unknown: 'slate',
};

function PaginationBar({ pagination, onPageChange }) {
  if (!pagination || pagination.totalPages <= 1) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-700/40 px-5 py-3 text-xs text-slate-400">
      <span>
        Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
      </span>
      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={!pagination.hasPrev}
          onClick={() => onPageChange(pagination.page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={!pagination.hasNext}
          onClick={() => onPageChange(pagination.page + 1)}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function OverviewTab() {
  const { data, isLoading, error, refetch } = useAdminOverview();

  if (isLoading) return <LoadingSkeleton rows={4} />;
  if (error) return <ErrorState title="Failed to load overview" error={error} onRetry={refetch} />;

  const users = data?.users || {};
  const docs = data?.documents || {};
  const jobs = data?.summaryJobs || {};
  const byStatus = jobs.byStatus || {};

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Total Users"
          value={users.total ?? 0}
          hint={`${users.activeLast7d ?? 0} active in last 7 days`}
          icon={Users}
          accent="blue"
        />
        <StatCard
          label="Blocked Users"
          value={users.blocked ?? 0}
          hint="Currently suspended"
          icon={ShieldBan}
          accent={users.blocked > 0 ? 'rose' : 'emerald'}
        />
        <StatCard
          label="Documents"
          value={docs.total ?? 0}
          hint={`${docs.gridfsFiles ?? 0} stored files`}
          icon={FileText}
          accent="purple"
        />
        <StatCard
          label="GridFS Storage"
          value={formatBytes(docs.storageBytes ?? 0)}
          hint="Metadata total size"
          icon={HardDrive}
          accent="amber"
        />
        <StatCard
          label="Summary Jobs"
          value={jobs.total ?? 0}
          hint={`${byStatus.processing ?? 0} processing · ${byStatus.queued ?? 0} queued`}
          icon={BarChart3}
          accent="blue"
        />
        <StatCard
          label="Completed Jobs"
          value={byStatus.completed ?? 0}
          hint={`${byStatus.failed ?? 0} failed · ${byStatus.paused ?? 0} paused`}
          icon={ShieldCheck}
          accent="emerald"
        />
      </div>

      <Card>
        <CardHeader
          title="Summary Jobs by Status"
          subtitle="Aggregate counts only — private student files and summaries are never exposed"
          action={
            <Button variant="secondary" size="sm" onClick={() => refetch()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          }
        />
        <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3 lg:grid-cols-6">
          {['queued', 'processing', 'paused', 'completed', 'failed', 'cancelled'].map((status) => (
            <div
              key={status}
              className="rounded-xl border border-slate-700/40 bg-[#0b1120] p-3.5 text-center"
            >
              <Badge tone={JOB_STATUS_TONES[status] || 'slate'} className="capitalize">
                {status}
              </Badge>
              <p className="mt-2.5 text-xl font-semibold text-white">{byStatus[status] ?? 0}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function AiUsageTab({ timezone }) {
  const { data, isLoading, error, refetch } = useAdminAiUsage();

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (error) return <ErrorState title="Failed to load AI usage" error={error} onRetry={refetch} />;

  const providers = data?.providers || {};
  const entries = [
    { key: 'groq', label: 'Groq', info: providers.groq || {} },
    { key: 'nvidia', label: 'NVIDIA', info: providers.nvidia || {} },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-400">
          Provider telemetry for UTC day <span className="font-mono text-slate-200">{data?.date || '—'}</span>
        </p>
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {entries.map(({ key, label, info }) => (
          <Card key={key}>
            <CardHeader
              title={label}
              subtitle={info.model || 'Model not reported'}
              action={
                <Badge tone={info.rateLimits429 > 0 ? 'amber' : 'emerald'}>
                  {info.rateLimits429 > 0 ? `${info.rateLimits429} × 429` : 'Healthy'}
                </Badge>
              }
            />
            <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
              <div>
                <p className="text-xs text-slate-400">Calls</p>
                <p className="mt-1 text-lg font-semibold text-white">{info.calls ?? 0}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Tokens</p>
                <p className="mt-1 text-lg font-semibold text-white">
                  {Number(info.tokens ?? 0).toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Errors</p>
                <p className="mt-1 text-lg font-semibold text-white">{info.errors ?? 0}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">429 Limits</p>
                <p className="mt-1 text-lg font-semibold text-white">{info.rateLimits429 ?? 0}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 border-t border-slate-700/40 px-5 py-3 text-xs text-slate-400 sm:grid-cols-3">
              <div>
                Remaining req:{' '}
                <span className="font-mono text-slate-200">
                  {info.remainingRequests ?? '—'}
                </span>
              </div>
              <div>
                Remaining tok:{' '}
                <span className="font-mono text-slate-200">
                  {info.remainingTokens ?? '—'}
                </span>
              </div>
              <div className="sm:text-right">
                {info.updatedAt ? formatDateTime(info.updatedAt, timezone) : 'No calls today'}
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function JobsTab({ timezone }) {
  const { toast } = useToast();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState(null);
  const closeCancelModal = useCallback(() => setCancelTarget(null), []);

  const query = useAdminJobs({ page, limit: 20, status: status || undefined });
  const retryMutation = useRetryAdminJob();
  const cancelMutation = useCancelAdminJob();

  const handleRetry = async (job) => {
    try {
      await retryMutation.mutateAsync(job.id);
      toast.success(`Job queued for retry (${job.documentName || job.id})`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleCancelConfirm = async () => {
    if (!cancelTarget) return;
    try {
      await cancelMutation.mutateAsync(cancelTarget.id);
      toast.success('Summary job cancelled');
      setCancelTarget(null);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const items = query.data?.data || [];
  const pagination = query.data?.pagination;

  return (
    <Card>
      <CardHeader
        title="Summary Jobs"
        subtitle="Job metadata and controls only — PDF bytes and summary content are hidden"
        action={
          <div className="flex items-center gap-2">
            <Select
              aria-label="Filter jobs by status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              className="h-8 w-36 py-1 text-xs"
            >
              <option value="">All statuses</option>
              <option value="queued">Queued</option>
              <option value="processing">Processing</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </Select>
            <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />

      <div className="p-5">
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : query.error ? (
          <ErrorState title="Failed to load jobs" error={query.error} onRetry={query.refetch} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="No summary jobs found"
            description={status ? `No jobs with status "${status}".` : 'No summary jobs have been queued yet.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-700/40 text-slate-400">
                  <th className="pb-2.5 pr-4 font-medium">Document</th>
                  <th className="pb-2.5 pr-4 font-medium">Status</th>
                  <th className="pb-2.5 pr-4 font-medium">Progress</th>
                  <th className="pb-2.5 pr-4 font-medium">Provider / Tokens</th>
                  <th className="pb-2.5 pr-4 font-medium">Updated</th>
                  <th className="pb-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {items.map((job) => {
                  const canRetry = ['paused', 'failed', 'cancelled'].includes(job.status);
                  const canCancel = job.status !== 'completed' && job.status !== 'cancelled';
                  return (
                    <tr key={job.id} className="align-top text-slate-200">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-white">{job.documentName || 'Untitled PDF'}</p>
                        <p className="text-slate-400">
                          Pages {job.startPage}–{job.endPage} · {job.phase}
                        </p>
                        {job.error && (
                          <p className="mt-1 max-w-xs text-rose-300">{job.error}</p>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone={JOB_STATUS_TONES[job.status] || 'slate'} className="capitalize">
                          {job.status}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        {job.completedBatches ?? 0} / {job.totalBatches ?? 0} batches
                      </td>
                      <td className="py-3 pr-4">
                        <p className="capitalize text-slate-200">{job.provider || '—'}</p>
                        <p className="text-slate-400">
                          {job.callCount ?? 0} calls · {Number(job.tokensUsed ?? 0).toLocaleString()} tok
                        </p>
                      </td>
                      <td className="py-3 pr-4 text-slate-400">
                        {job.updatedAt ? formatDateTime(job.updatedAt, timezone) : '—'}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canRetry && (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleRetry(job)}
                              loading={retryMutation.isPending}
                              aria-label={`Retry job ${job.documentName || job.id}`}
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Retry
                            </Button>
                          )}
                          {canCancel && (
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => setCancelTarget(job)}
                              aria-label={`Cancel job ${job.documentName || job.id}`}
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Cancel
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <PaginationBar pagination={pagination} onPageChange={setPage} />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={closeCancelModal}
        onConfirm={handleCancelConfirm}
        title="Cancel summary job?"
        description={`Stop processing "${cancelTarget?.documentName || 'this job'}"? Completed batches stay saved and it can be retried later.`}
        confirmLabel="Cancel job"
        loading={cancelMutation.isPending}
      />
    </Card>
  );
}

function UsersTab({ currentUserId, timezone }) {
  const { toast } = useToast();
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const [blockTarget, setBlockTarget] = useState(null);
  const [blockReason, setBlockReason] = useState('');
  const closeBlockModal = useCallback(() => setBlockTarget(null), []);

  const [quotaTarget, setQuotaTarget] = useState(null);
  const [quotaValue, setQuotaValue] = useState('');
  const [quotaError, setQuotaError] = useState('');
  const closeQuotaModal = useCallback(() => setQuotaTarget(null), []);

  const query = useAdminUsers({ page, limit: 20, q: searchQuery || undefined });
  const blockMutation = useBlockUser();
  const unblockMutation = useUnblockUser();
  const quotaMutation = useUpdateUserQuota();

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setSearchQuery(searchInput.trim());
    setPage(1);
  };

  const handleConfirmBlock = async () => {
    if (!blockTarget) return;
    try {
      await blockMutation.mutateAsync({ id: blockTarget.id, reason: blockReason.trim() });
      toast.success(`Blocked ${blockTarget.email}`);
      setBlockTarget(null);
      setBlockReason('');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleUnblock = async (user) => {
    try {
      await unblockMutation.mutateAsync(user.id);
      toast.success(`Unblocked ${user.email}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const openQuotaModal = (user) => {
    setQuotaTarget(user);
    setQuotaValue(user.dailyAiLimit === null || user.dailyAiLimit === undefined ? '' : String(user.dailyAiLimit));
    setQuotaError('');
  };

  const handleSaveQuota = async (e) => {
    e.preventDefault();
    if (!quotaTarget) return;
    const trimmed = quotaValue.trim();
    let parsed = null;
    if (trimmed !== '') {
      if (!/^\d+$/.test(trimmed)) {
        setQuotaError('Enter a whole number between 0 and 10000, or leave blank for default.');
        return;
      }
      parsed = Number.parseInt(trimmed, 10);
      if (parsed < 0 || parsed > 10000) {
        setQuotaError('Daily limit must be between 0 and 10000.');
        return;
      }
    }
    try {
      await quotaMutation.mutateAsync({ id: quotaTarget.id, dailyAiLimit: parsed });
      toast.success(`Updated AI quota for ${quotaTarget.email}`);
      setQuotaTarget(null);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const users = query.data?.data || [];
  const pagination = query.data?.pagination;

  return (
    <Card>
      <CardHeader
        title="Users"
        subtitle="Manage account access and daily AI request quotas"
        action={
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-slate-400"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search users by name or email"
                placeholder="Search name or email..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-8 w-52 pl-8 text-xs sm:w-64"
              />
            </div>
            <Button type="submit" variant="secondary" size="sm">
              Search
            </Button>
          </form>
        }
      />

      <div className="p-5">
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : query.error ? (
          <ErrorState title="Failed to load users" error={query.error} onRetry={query.refetch} />
        ) : users.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No users found"
            description={searchQuery ? `No accounts matched "${searchQuery}".` : 'No users registered yet.'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-700/40 text-slate-400">
                  <th className="pb-2.5 pr-4 font-medium">User</th>
                  <th className="pb-2.5 pr-4 font-medium">Role</th>
                  <th className="pb-2.5 pr-4 font-medium">Status</th>
                  <th className="pb-2.5 pr-4 font-medium">AI Quota (Today)</th>
                  <th className="pb-2.5 pr-4 font-medium">Last Active</th>
                  <th className="pb-2.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {users.map((u) => {
                  const isSelf = String(u.id) === String(currentUserId);
                  return (
                    <tr key={u.id} className="align-top text-slate-200">
                      <td className="py-3 pr-4">
                        <p className="font-medium text-white">
                          {u.name} {isSelf && <span className="text-slate-400">(you)</span>}
                        </p>
                        <p className="text-slate-400">{u.email}</p>
                      </td>
                      <td className="py-3 pr-4">
                        <Badge tone={u.role === 'admin' ? 'purple' : 'slate'} className="capitalize">
                          {u.role}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4">
                        {u.isBlocked ? (
                          <div>
                            <Badge tone="rose">Blocked</Badge>
                            {u.blockedReason && (
                              <p className="mt-1 max-w-[180px] text-slate-400">{u.blockedReason}</p>
                            )}
                          </div>
                        ) : (
                          <Badge tone="emerald">Active</Badge>
                        )}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="font-mono text-white">{u.aiUsedToday ?? 0}</span>
                        <span className="text-slate-400">
                          {' '}
                          / {u.dailyAiLimit === null || u.dailyAiLimit === undefined ? 'Default' : u.dailyAiLimit}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-400">
                        {u.lastActiveAt ? formatDateTime(u.lastActiveAt, timezone) : '—'}
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openQuotaModal(u)}
                            aria-label={`Set AI quota for ${u.email}`}
                          >
                            Quota
                          </Button>
                          {u.isBlocked ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleUnblock(u)}
                              loading={unblockMutation.isPending}
                              aria-label={`Unblock ${u.email}`}
                            >
                              Unblock
                            </Button>
                          ) : (
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={isSelf}
                              title={isSelf ? 'You cannot block your own admin account' : undefined}
                              onClick={() => {
                                setBlockTarget(u);
                                setBlockReason('');
                              }}
                              aria-label={`Block ${u.email}`}
                            >
                              Block
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <PaginationBar pagination={pagination} onPageChange={setPage} />

      <Modal
        open={Boolean(blockTarget)}
        onClose={closeBlockModal}
        title="Block user account?"
        subtitle={blockTarget?.email}
        size="sm"
      >
        <p className="text-sm text-slate-300">
          Blocking immediately denies API access on the user&apos;s next request.
        </p>
        <Field label="Reason (optional)" htmlFor="block-reason-input" className="mt-4">
          <Input
            id="block-reason-input"
            value={blockReason}
            onChange={(e) => setBlockReason(e.target.value)}
            placeholder="e.g. Repeated abuse or policy violation"
            maxLength={300}
          />
        </Field>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <Button variant="secondary" onClick={() => setBlockTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" onClick={handleConfirmBlock} loading={blockMutation.isPending}>
            Confirm block
          </Button>
        </div>
      </Modal>

      <Modal
        open={Boolean(quotaTarget)}
        onClose={closeQuotaModal}
        title="Set daily AI quota"
        subtitle={quotaTarget?.email}
        size="sm"
      >
        <form onSubmit={handleSaveQuota} className="space-y-4">
          <Field
            label="Daily AI request limit"
            htmlFor="user-quota-input"
            hint="Enter 0–10000, or leave blank to use the server default."
            error={quotaError}
          >
            <Input
              id="user-quota-input"
              type="number"
              min={0}
              max={10000}
              step={1}
              value={quotaValue}
              onChange={(e) => {
                setQuotaValue(e.target.value);
                setQuotaError('');
              }}
              placeholder="Default"
              hasError={Boolean(quotaError)}
            />
          </Field>
          <div className="flex items-center justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setQuotaTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={quotaMutation.isPending}>
              Save quota
            </Button>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

function HealthTab({ timezone }) {
  const { data, isLoading, error, refetch, isFetching } = useAdminHealth();

  if (isLoading) return <LoadingSkeleton rows={3} />;
  if (error) return <ErrorState title="Failed to load system health" error={error} onRetry={refetch} />;

  const checks = data?.checks || {};
  const services = [
    {
      id: 'mongo',
      name: 'MongoDB',
      icon: Database,
      status: checks.mongo?.status || 'unknown',
      detail: checks.mongo?.status === 'up' ? 'Connection ready' : 'Disconnected',
    },
    {
      id: 'redis',
      name: 'Redis',
      icon: Server,
      status: checks.redis?.status || 'unknown',
      detail: checks.redis?.status === 'up' ? 'PONG received' : 'Unreachable',
    },
    {
      id: 'chroma',
      name: 'ChromaDB',
      icon: HardDrive,
      status: checks.chroma?.status || 'unknown',
      detail:
        checks.chroma?.status === 'up'
          ? `Heartbeat OK (${checks.chroma?.endpoint || 'v2'})`
          : 'Heartbeat failed',
    },
    {
      id: 'worker',
      name: 'Background Worker',
      icon: Cpu,
      status: checks.worker?.status || 'unknown',
      detail:
        checks.worker?.ageSeconds !== null && checks.worker?.ageSeconds !== undefined
          ? `Last heartbeat ${checks.worker.ageSeconds}s ago${checks.worker.stale ? ' (stale)' : ''}`
          : 'No heartbeat detected',
    },
  ];

  return (
    <Card>
      <CardHeader
        title="System Health"
        subtitle={data?.timestamp ? `Checked at ${formatDateTime(data.timestamp, timezone)}` : undefined}
        action={
          <div className="flex items-center gap-2">
            <Badge tone={HEALTH_STATUS_TONES[data?.status] || 'slate'} className="capitalize">
              {data?.status || 'unknown'}
            </Badge>
            <Button variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        }
      />
      <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
        {services.map((svc) => {
          const Icon = svc.icon;
          return (
            <div
              key={svc.id}
              className="rounded-xl border border-slate-700/40 bg-[#0b1120] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium text-white">
                  <Icon className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  {svc.name}
                </span>
                <Badge tone={HEALTH_STATUS_TONES[svc.status] || 'slate'} className="capitalize">
                  {svc.status}
                </Badge>
              </div>
              <p className="mt-2.5 text-xs text-slate-400">{svc.detail}</p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function AnnouncementsTab({ timezone }) {
  const { toast } = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [formError, setFormError] = useState('');
  const [page, setPage] = useState(1);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const closeDeleteModal = useCallback(() => setDeleteTarget(null), []);

  const query = useAdminAnnouncements({ page, limit: 20 });
  const createMutation = useCreateAnnouncement();
  const deleteMutation = useDeleteAnnouncement();

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      setFormError('Both title and message body are required.');
      return;
    }
    setFormError('');
    try {
      const created = await createMutation.mutateAsync({ title: cleanTitle, body: cleanBody });
      toast.success(`Announcement sent to ${created?.sentCount ?? 0} users`);
      setTitle('');
      setBody('');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      toast.success('Announcement deleted');
      setDeleteTarget(null);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const items = query.data?.data || [];
  const pagination = query.data?.pagination;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Broadcast Announcement"
          subtitle="Sends an in-app notification to all non-blocked users"
        />
        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {formError && (
            <p role="alert" className="text-xs text-rose-400">
              {formError}
            </p>
          )}
          <Field label="Title" htmlFor="announcement-title" required hint={`${title.length}/160`}>
            <Input
              id="announcement-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={160}
              placeholder="Scheduled maintenance window"
            />
          </Field>
          <Field label="Message" htmlFor="announcement-body" required hint={`${body.length}/500`}>
            <Textarea
              id="announcement-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={500}
              placeholder="CampusOS will undergo brief maintenance on Sunday at 02:00 UTC."
            />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" loading={createMutation.isPending}>
              <Megaphone className="h-4 w-4" aria-hidden="true" />
              Send announcement
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader title="Sent Announcements" subtitle="Recent broadcasts and delivery counts" />
        <div className="p-5">
          {query.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : query.error ? (
            <ErrorState
              title="Failed to load announcements"
              error={query.error}
              onRetry={query.refetch}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Megaphone}
              title="No announcements yet"
              description="Announcements you broadcast will appear here."
            />
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-700/40 bg-[#0b1120] p-4 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-white">{item.title}</h3>
                      <Badge tone="blue">{item.sentCount ?? 0} sent</Badge>
                    </div>
                    <p className="text-xs text-slate-300">{item.body}</p>
                    <p className="text-xs text-slate-400">
                      By {item.authorEmail} ·{' '}
                      {item.createdAt ? formatDateTime(item.createdAt, timezone) : '—'}
                    </p>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setDeleteTarget(item)}
                    aria-label={`Delete announcement ${item.title}`}
                    className="shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </Button>
                </article>
              ))}
            </div>
          )}
        </div>
        <PaginationBar pagination={pagination} onPageChange={setPage} />
      </Card>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={closeDeleteModal}
        onConfirm={handleDeleteConfirm}
        title="Delete announcement?"
        description={`Remove "${deleteTarget?.title || 'this announcement'}" and its linked notifications for all users?`}
        confirmLabel="Delete"
        loading={deleteMutation.isPending}
      />
    </div>
  );
}

function AuditLogTab({ timezone }) {
  const [page, setPage] = useState(1);
  const query = useAdminAuditLogs({ page, limit: 25 });

  const items = query.data?.data || [];
  const pagination = query.data?.pagination;

  return (
    <Card>
      <CardHeader
        title="Audit Log"
        subtitle="Immutable record of all administrative actions (read-only)"
        action={
          <Button variant="secondary" size="sm" onClick={() => query.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
        }
      />
      <div className="p-5">
        {query.isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : query.error ? (
          <ErrorState
            title="Failed to load audit logs"
            error={query.error}
            onRetry={query.refetch}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={History}
            title="No audit events yet"
            description="Admin actions such as user blocks, quota changes, job controls, and announcements are recorded here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-700/40 text-slate-400">
                  <th className="pb-2.5 pr-4 font-medium">Timestamp</th>
                  <th className="pb-2.5 pr-4 font-medium">Actor</th>
                  <th className="pb-2.5 pr-4 font-medium">Action</th>
                  <th className="pb-2.5 pr-4 font-medium">Target</th>
                  <th className="pb-2.5 font-medium">Metadata</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {items.map((entry) => (
                  <tr key={entry.id} className="align-top text-slate-200">
                    <td className="whitespace-nowrap py-3 pr-4 text-slate-400">
                      {entry.createdAt ? formatDateTime(entry.createdAt, timezone) : '—'}
                    </td>
                    <td className="py-3 pr-4 text-slate-200">{entry.actorEmail}</td>
                    <td className="py-3 pr-4">
                      <Badge tone="blue">{entry.action}</Badge>
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-300">
                      {entry.targetType}
                      {entry.targetId ? `:${entry.targetId.slice(-6)}` : ''}
                    </td>
                    <td className="max-w-xs break-all py-3 font-mono text-slate-400">
                      {entry.metadata && Object.keys(entry.metadata).length > 0
                        ? JSON.stringify(entry.metadata)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <PaginationBar pagination={pagination} onPageChange={setPage} />
    </Card>
  );
}

export function AdminPage() {
  const { profile, timezone } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-violet-400" aria-hidden="true" />
            <h1 className="text-xl font-semibold tracking-tight text-white">Admin Panel</h1>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Operations, AI telemetry, user access, and system health. Private student content is never accessible here.
          </p>
        </div>
        <Badge tone="purple">Admin Mode</Badge>
      </header>

      <nav aria-label="Admin sections" className="overflow-x-auto pb-1">
        <div role="tablist" className="inline-flex min-w-full gap-1 rounded-xl border border-slate-700/40 bg-[#111a2e] p-1 sm:min-w-0">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`admin-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`admin-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500/60',
                  selected
                    ? 'bg-[#17233d] text-white shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200',
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>

      <div role="tabpanel" id={`admin-panel-${activeTab}`} aria-labelledby={`admin-tab-${activeTab}`}>
        {activeTab === 'overview' && <OverviewTab />}
        {activeTab === 'ai-usage' && <AiUsageTab timezone={timezone} />}
        {activeTab === 'jobs' && <JobsTab timezone={timezone} />}
        {activeTab === 'users' && <UsersTab currentUserId={profile?.id} timezone={timezone} />}
        {activeTab === 'health' && <HealthTab timezone={timezone} />}
        {activeTab === 'announcements' && <AnnouncementsTab timezone={timezone} />}
        {activeTab === 'audit-logs' && <AuditLogTab timezone={timezone} />}
      </div>
    </div>
  );
}

export default AdminPage;
