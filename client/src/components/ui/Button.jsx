import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/format.js';
import { StarBorder } from './StarBorder.jsx';

const VARIANT_CONFIG = {
  primary: {
    color: '#ffffff',
    trailColor: '#ffffff',
    backgroundColor: '#0c0c0f',
    textColor: '#fafafa',
    borderColor: 'rgba(255, 255, 255, 0.14)',
    glow: 0.6,
    hover: 'lap',
    className: 'shadow-sm shadow-blue-950/50 transition-opacity hover:opacity-95',
  },
  accent: {
    color: '#c4b5fd',
    trailColor: '#8b5cf6',
    backgroundColor: '#15102b',
    textColor: '#f5f3ff',
    borderColor: 'rgba(139, 92, 246, 0.35)',
    glow: 0.6,
    hover: 'lap',
    className: 'shadow-sm shadow-violet-950/50 transition-opacity hover:opacity-95',
  },
  secondary: {
    color: '#93c5fd',
    trailColor: '#3b82f6',
    backgroundColor: '#17233d',
    textColor: '#f1f5f9',
    borderColor: 'rgba(51, 65, 85, 0.65)',
    glow: 0.45,
    hover: 'lap',
    className: 'transition-colors hover:bg-[#1e2e4f]',
  },
  danger: {
    color: '#fda4af',
    trailColor: '#f43f5e',
    backgroundColor: '#7f1d1d',
    textColor: '#fff1f2',
    borderColor: 'rgba(244, 63, 94, 0.45)',
    glow: 0.55,
    hover: 'lap',
    className: 'transition-opacity hover:opacity-95',
  },
  ghost: {
    color: '#cbd5e1',
    trailColor: '#60a5fa',
    backgroundColor: 'transparent',
    textColor: '#cbd5e1',
    borderColor: 'transparent',
    glow: 0.35,
    hover: 'reveal',
    className: 'transition-colors hover:bg-slate-800/70 hover:text-white',
  },
};

const SIZE_CONFIG = {
  sm: { className: 'h-8 px-3 py-0 text-xs gap-1.5', radius: 8 },
  md: { className: 'h-9.5 px-4 py-0 text-sm gap-2', radius: 8 },
  lg: { className: 'h-11 px-5 py-0 text-sm gap-2', radius: 12 },
  icon: { className: 'h-9 w-9 p-0 justify-center', radius: 8 },
};

export function Button({
  as = 'button',
  type = 'button',
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  className,
  children,
  ...props
}) {
  const variantCfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.primary;
  const sizeCfg = SIZE_CONFIG[size] || SIZE_CONFIG.md;
  const isNativeButton = as === 'button';

  return (
    <StarBorder
      as={as}
      {...(isNativeButton ? { type, disabled: disabled || loading } : {})}
      color={variantCfg.color}
      trailColor={variantCfg.trailColor}
      duration={4}
      direction="clockwise"
      stars={1}
      trailLength={0.3}
      thickness={1}
      radius={sizeCfg.radius}
      glow={variantCfg.glow}
      hover={variantCfg.hover}
      sparkle={false}
      clickPulse
      theme="dark"
      backgroundColor={variantCfg.backgroundColor}
      textColor={variantCfg.textColor}
      borderColor={variantCfg.borderColor}
      className={cn(
        'transition-colors motion-reduce:transition-none',
        variantCfg.className,
        sizeCfg.className,
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {children}
    </StarBorder>
  );
}
