import { cn } from '../../utils/format.js';

export function Card({ className, children, ...props }) {
  return (
    <section
      className={cn(
        'min-w-0 rounded-2xl border border-slate-700/40 bg-[#111a2e] shadow-sm shadow-black/20',
        className,
      )}
      {...props}
    >
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, action, className }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/40 px-5 py-4',
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="truncate text-sm font-semibold text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

const ACCENT_MAP = {
  blue: 'bg-blue-500/12 text-blue-400 border-blue-500/25',
  purple: 'bg-violet-500/12 text-violet-400 border-violet-500/25',
  emerald: 'bg-emerald-500/12 text-emerald-400 border-emerald-500/25',
  amber: 'bg-amber-500/12 text-amber-400 border-amber-500/25',
  rose: 'bg-rose-500/12 text-rose-400 border-rose-500/25',
};

export function StatCard({ label, value, hint, icon: Icon, accent = 'blue' }) {
  return (
    <div className="rounded-2xl border border-slate-700/40 bg-[#111a2e] p-4 shadow-sm shadow-black/20 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-white">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
        </div>
        {Icon && (
          <div
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
              ACCENT_MAP[accent] || ACCENT_MAP.blue,
            )}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
        )}
      </div>
    </div>
  );
}
