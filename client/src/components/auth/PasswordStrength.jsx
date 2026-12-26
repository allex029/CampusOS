import { Check, Circle } from 'lucide-react';
import { cn } from '../../utils/format.js';

const STRENGTH_LEVELS = [
  { label: 'Weak', barClass: 'bg-rose-500', textClass: 'text-rose-400' },
  { label: 'Weak', barClass: 'bg-rose-500', textClass: 'text-rose-400' },
  { label: 'Fair', barClass: 'bg-amber-400', textClass: 'text-amber-300' },
  { label: 'Good', barClass: 'bg-blue-400', textClass: 'text-blue-300' },
  { label: 'Strong', barClass: 'bg-emerald-400', textClass: 'text-emerald-300' },
];

export function evaluatePasswordStrength(password = '') {
  const value = String(password);
  const checks = [
    { id: 'length', label: '8+ chars', met: value.length >= 8 },
    { id: 'case', label: 'Upper & lower', met: /[a-z]/.test(value) && /[A-Z]/.test(value) },
    { id: 'number', label: 'Number', met: /\d/.test(value) },
    { id: 'symbol', label: 'Symbol', met: /[^A-Za-z0-9]/.test(value) },
  ];
  const score = value.length === 0 ? 0 : checks.filter((c) => c.met).length;
  const level = STRENGTH_LEVELS[score] || STRENGTH_LEVELS[0];
  return { score, label: level.label, barClass: level.barClass, textClass: level.textClass, checks };
}

export function PasswordStrength({ password = '', className }) {
  if (!password) return null;

  const { score, label, barClass, textClass, checks } = evaluatePasswordStrength(password);
  const filledSegments = Math.max(1, score);

  return (
    <div
      className={cn('space-y-2 rounded-lg border border-slate-700/40 bg-[#0b1120]/70 p-2.5', className)}
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-slate-400">Password strength</span>
        <span className={cn('font-semibold', textClass)}>{label}</span>
      </div>

      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {[1, 2, 3, 4].map((segment) => (
          <span
            key={segment}
            className={cn(
              'h-1.5 rounded-full transition-colors',
              segment <= filledSegments ? barClass : 'bg-slate-700/60',
            )}
          />
        ))}
      </div>

      <ul className="grid grid-cols-2 gap-x-3 gap-y-1">
        {checks.map((check) => (
          <li
            key={check.id}
            className={cn(
              'flex items-center gap-1.5 text-[11px]',
              check.met ? 'text-emerald-300' : 'text-slate-400',
            )}
          >
            {check.met ? (
              <Check className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
            ) : (
              <Circle className="h-3 w-3 shrink-0 text-slate-500" aria-hidden="true" />
            )}
            <span>{check.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default PasswordStrength;
