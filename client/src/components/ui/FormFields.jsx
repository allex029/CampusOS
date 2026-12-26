import { cn } from '../../utils/format.js';

const BASE_CONTROL =
  'w-full rounded-lg border border-slate-700/60 bg-[#0b1120] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 transition-colors focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:cursor-not-allowed disabled:opacity-60';

export function Field({ label, htmlFor, error, hint, required, children, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="block text-xs font-medium text-slate-300">
          {label}
          {required && <span className="ml-0.5 text-rose-400">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="text-xs text-rose-400" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

export function Input({ className, hasError = false, ...props }) {
  return (
    <input
      aria-invalid={hasError || undefined}
      className={cn(BASE_CONTROL, hasError && 'border-rose-500/70 focus:border-rose-500', className)}
      {...props}
    />
  );
}

export function Select({ className, hasError = false, children, ...props }) {
  return (
    <select
      aria-invalid={hasError || undefined}
      className={cn(BASE_CONTROL, hasError && 'border-rose-500/70 focus:border-rose-500', className)}
      {...props}
    >
      {children}
    </select>
  );
}

export function Textarea({ className, hasError = false, ...props }) {
  return (
    <textarea
      aria-invalid={hasError || undefined}
      className={cn(
        BASE_CONTROL,
        'min-h-[88px] resize-y',
        hasError && 'border-rose-500/70 focus:border-rose-500',
        className,
      )}
      {...props}
    />
  );
}
