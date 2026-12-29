import { AlertTriangle, Inbox, Loader2, RefreshCw } from 'lucide-react';
import { Button } from './Button.jsx';
import { cn, extractErrorMessage } from '../../utils/format.js';

export function LoadingSkeleton({ rows = 3, className }) {
  return (
    <div
      className={cn('space-y-3', className)}
      role="status"
      aria-busy="true"
      aria-label="Loading content"
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-14 animate-pulse rounded-xl border border-slate-700/30 bg-[#17233d]/70"
        />
      ))}
      <span className="sr-only">Loading...</span>
    </div>
  );
}

export function PageLoader({ label = 'Loading CampusOS...' }) {
  return (
    <div
      className="flex min-h-[260px] flex-col items-center justify-center gap-3 p-8 text-center"
      role="status"
      aria-busy="true"
    >
      <Loader2 className="h-7 w-7 animate-spin text-blue-400" aria-hidden="true" />
      <p className="text-sm text-slate-400">{label}</p>
    </div>
  );
}

export function InlineSpinner({ label = 'Loading...' }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-400" role="status">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/50 bg-[#111a2e]/60 px-6 py-10 text-center',
        className,
      )}
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/50 bg-[#17233d] text-slate-400">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-slate-100">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs text-slate-400">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Unable to load data', error, onRetry, className }) {
  const message = extractErrorMessage(error);
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-950/20 px-6 py-8 text-center',
        className,
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-400">
        <AlertTriangle className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-rose-100">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-rose-200/80">{message}</p>
      {error?.requestId && (
        <p className="mt-1.5 font-mono text-[11px] text-rose-300/70">
          Request ID: {error.requestId}
        </p>
      )}
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} className="mt-4">
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Try again
        </Button>
      )}
    </div>
  );
}
