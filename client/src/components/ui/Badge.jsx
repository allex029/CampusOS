import { cn } from '../../utils/format.js';

const TONE_CLASSES = {
  slate: 'bg-slate-800/80 text-slate-300 border-slate-700/60',
  blue: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  purple: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  rose: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export function Badge({ tone = 'slate', className, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone] || TONE_CLASSES.slate,
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}

export function SubjectChip({ name, code, color = '#3b82f6', className }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-slate-700/50 bg-[#17233d] px-2.5 py-0.5 text-xs font-medium text-slate-200 whitespace-nowrap',
        className,
      )}
    >
      <span
        className="h-2 w-2 rounded-full shrink-0"
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
      <span>{code || name || 'Subject'}</span>
    </span>
  );
}
