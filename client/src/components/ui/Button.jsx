import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/format.js';

const VARIANT_CLASSES = {
  primary: 'bg-[#3b82f6] text-white hover:bg-blue-500 border-transparent shadow-sm shadow-blue-950/50',
  accent:
    'bg-[#8b5cf6] text-white hover:bg-violet-500 border-transparent shadow-sm shadow-violet-950/50',
  secondary: 'bg-[#17233d] text-slate-100 hover:bg-[#1e2e4f] border-slate-700/50',
  danger: 'bg-rose-600/90 text-white hover:bg-rose-500 border-transparent',
  ghost: 'bg-transparent text-slate-300 hover:bg-slate-800/70 hover:text-white border-transparent',
};

const SIZE_CLASSES = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-9.5 px-4 text-sm gap-2 rounded-lg',
  lg: 'h-11 px-5 text-sm gap-2 rounded-xl',
  icon: 'h-9 w-9 p-0 rounded-lg justify-center',
};

export function Button({
  type = 'button',
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className,
  children,
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55',
        VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary,
        SIZE_CLASSES[size] || SIZE_CLASSES.md,
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}
