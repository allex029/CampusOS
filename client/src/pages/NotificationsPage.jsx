import { useState } from 'react';
import { Bell, Check, CheckCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationsQuery,
} from '../hooks/useNotifications.js';
import { NOTIFICATION_TYPE_META } from '../utils/constants.js';
import { formatDateTime, formatRelativeTime } from '../utils/date.js';
import { extractErrorMessage } from '../utils/format.js';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/StateViews.jsx';

export function NotificationsPage() {
  const { timezone } = useAuth();
  const { toast } = useToast();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);

  const { data, isLoading, error, refetch } = useNotificationsQuery({
    page,
    limit: 20,
    ...(unreadOnly ? { unreadOnly: true } : {}),
  });
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const notifications = data?.data || [];
  const pagination = data?.pagination || { page: 1, totalPages: 1, hasNext: false, hasPrev: false };
  const unreadCount = data?.unreadCount ?? 0;

  async function handleMarkRead(id) {
    try {
      await markRead.mutateAsync(id);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not mark notification as read.'));
    }
  }

  async function handleMarkAllRead() {
    try {
      const res = await markAllRead.mutateAsync();
      toast.success(
        res?.updatedCount
          ? `Marked ${res.updatedCount} notification${res.updatedCount === 1 ? '' : 's'} as read.`
          : 'All notifications are already read.',
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not mark all notifications as read.'));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-white">Notifications</h2>
            {unreadCount > 0 && <Badge tone="purple">{unreadCount} unread</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Deadlines, upcoming exams, study reminders, and note indexing alerts ({timezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-slate-700/50 bg-[#111a2e] p-1"
            role="group"
            aria-label="Filter notifications"
          >
            <button
              type="button"
              aria-pressed={!unreadOnly}
              onClick={() => {
                setUnreadOnly(false);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                !unreadOnly ? 'bg-[#3b82f6] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              All
            </button>
            <button
              type="button"
              aria-pressed={unreadOnly}
              onClick={() => {
                setUnreadOnly(true);
                setPage(1);
              }}
              className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                unreadOnly ? 'bg-[#3b82f6] text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              Unread
            </button>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleMarkAllRead}
            loading={markAllRead.isPending}
            disabled={unreadCount === 0}
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            Mark all read
          </Button>
        </div>
      </div>

      {isLoading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState title="Could not load notifications" error={error} onRetry={refetch} />
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={Bell}
          title={unreadOnly ? 'No unread notifications' : 'No notifications yet'}
          description={
            unreadOnly
              ? 'You have caught up on all alerts.'
              : 'Reminders for upcoming assignments, exams, study sessions, and PDF indexing will appear here.'
          }
        />
      ) : (
        <Card className="divide-y divide-slate-800/80">
          {notifications.map((item) => {
            const isUnread = !item.readAt;
            const meta = NOTIFICATION_TYPE_META[item.type] || { label: 'Alert', tone: 'blue' };
            const timestamp = item.sentAt || item.scheduledFor || item.createdAt;
            return (
              <div
                key={item.id}
                className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between ${
                  isUnread ? 'bg-blue-500/[0.04]' : ''
                }`}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                      isUnread ? 'bg-[#8b5cf6]' : 'bg-slate-700'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">{item.body}</p>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(timestamp, timezone)} · {formatRelativeTime(timestamp)}
                    </p>
                  </div>
                </div>

                {isUnread && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleMarkRead(item.id)}
                    loading={markRead.isPending}
                    className="shrink-0 self-start"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Mark read
                  </Button>
                )}
              </div>
            );
          })}
        </Card>
      )}

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-slate-400">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!pagination.hasPrev}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!pagination.hasNext}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
