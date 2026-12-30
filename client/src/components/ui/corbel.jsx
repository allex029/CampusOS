import { useEffect, useId, useRef, useState } from 'react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { ArrowUp, Check, Info, X } from 'lucide-react';
import { CORBEL_PALETTES } from '../../context/ThemeContext.jsx';

export const EXPO = [0.16, 1, 0.3, 1];
export const IN_OUT = [0.65, 0, 0.35, 1];
export const CALM = [0.22, 1, 0.36, 1];

export const fillY = (value, max) => {
  if (!max || max <= 0) return 100;
  return (1 - Math.min(1, Math.max(0, value) / max)) * 100;
};

export function CorbelCount({ value, format, duration = 1.1, delay = 0, className }) {
  const reduce = useReducedMotion();
  const numericValue = Number.isFinite(Number(value)) ? Number(value) : 0;
  const mv = useMotionValue(reduce ? numericValue : 0);
  const text = useTransform(mv, (v) => format(v));

  useEffect(() => {
    if (reduce) {
      mv.set(numericValue);
      return undefined;
    }
    const ctrl = animate(mv, numericValue, {
      duration,
      delay,
      ease: [0.33, 1, 0.68, 1],
    });
    return () => ctrl.stop();
  }, [numericValue, duration, delay, reduce, mv]);

  return <motion.span className={className}>{text}</motion.span>;
}

export function CorbelDelta({ value, label, points = false }) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return null;
  }
  const num = Number(value);
  const down = num < 0;
  const txt =
    label ||
    (points ? `${Math.abs(num).toFixed(1)} pt` : `${Math.abs(num).toFixed(1)}%`);
  return (
    <span className={`cb-delta ${down ? 'is-down' : ''}`}>
      <ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />
      <span className="sr-only">{down ? 'down ' : 'up '}</span>
      {txt}
    </span>
  );
}

export function CorbelInfoDot({ text }) {
  return (
    <span
      className="cb-faint inline-grid cursor-help place-items-center rounded-full"
      tabIndex={0}
      role="note"
      aria-label={text}
      title={text}
    >
      <Info size={14} aria-hidden="true" />
    </span>
  );
}

export function CorbelSegmented({
  items,
  value,
  onChange,
  label,
  small = false,
  tabs = false,
  counts,
}) {
  const index = Math.max(
    0,
    items.findIndex((item) => item.id === value),
  );

  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const nextIdx = (index + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length;
    const next = items[nextIdx];
    if (!next) return;
    onChange(next.id);
    const btn = e.currentTarget.querySelectorAll('button')[nextIdx];
    btn?.focus();
  };

  return (
    <div
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
      onKeyDown={onKeyDown}
      className="cb-well relative inline-grid auto-cols-fr grid-flow-col rounded-full p-[3px]"
    >
      <span
        className="pointer-events-none absolute inset-y-[3px] left-[3px]"
        style={{ width: `calc((100% - 6px) / ${items.length})` }}
        aria-hidden="true"
      >
        <motion.span
          className="block h-full rounded-full bg-[var(--cb-glass-3)] shadow-[0_2px_8px_rgba(20,40,56,.12)]"
          initial={false}
          animate={{ x: `${index * 100}%` }}
          transition={{ duration: 0.45, ease: EXPO }}
        />
      </span>
      {items.map((item) => {
        const active = item.id === value;
        const count = counts?.[item.id];
        return (
          <button
            key={item.id}
            type="button"
            role={tabs ? 'tab' : undefined}
            aria-selected={tabs ? active : undefined}
            aria-pressed={tabs ? undefined : active}
            tabIndex={tabs && !active ? -1 : 0}
            onClick={() => onChange(item.id)}
            className={`relative z-[1] inline-flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-semibold transition-colors ${
              small ? 'h-7 px-[11px] text-xs' : 'h-8 px-3.5 text-[12.5px]'
            } ${active ? 'text-[var(--cb-text)]' : 'cb-muted hover:text-[var(--cb-text)]'}`}
          >
            {item.label}
            {count !== undefined && (
              <span
                className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-semibold leading-[18px] transition-colors ${
                  active
                    ? 'bg-[var(--cb-primary-soft)] text-[var(--cb-primary-ink)]'
                    : 'cb-well cb-faint'
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function CorbelRiseTitle({ text, className = '' }) {
  const words = String(text || '').split(' ');
  let n = 0;
  return (
    <h1
      aria-label={text}
      className={`text-[26px] font-semibold leading-[1.08] tracking-[-0.025em] text-[var(--cb-text)] sm:text-[32px] ${className}`}
    >
      {words.map((word, wi) => (
        <span key={`${word}-${wi}`} aria-hidden="true">
          <span className="-mb-[0.08em] inline-block overflow-hidden pb-[0.08em] align-top">
            {[...word].map((char, ci) => {
              const delay = n++ * 0.018;
              return (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={{ y: '105%' }}
                  animate={{ y: 0 }}
                  transition={{ duration: 0.72, ease: EXPO, delay }}
                >
                  {char}
                </motion.span>
              );
            })}
          </span>
          {wi < words.length - 1 ? ' ' : null}
        </span>
      ))}
    </h1>
  );
}

export function CorbelLand({ i = 0, className = '', children, label }) {
  return (
    <motion.section
      aria-label={label}
      className={className}
      initial={{ opacity: 0, y: 20, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.75, ease: EXPO, delay: 0.05 + i * 0.06 }}
    >
      {children}
    </motion.section>
  );
}

export function CorbelKpiTile({
  i = 0,
  tone = 'sky',
  label,
  tip,
  displayValue,
  numericValue,
  format,
  delta,
  deltaLabel,
  deltaPoints = false,
  meta,
  more,
  onMore,
  children,
}) {
  return (
    <motion.article
      className={`cb-tile cb-${tone} grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5`}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.55, ease: CALM, delay: 0.08 + i * 0.06 }}
      whileHover={{ y: -3, transition: { duration: 0.35, ease: CALM } }}
    >
      <h2 className="cb-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
        {label} {tip ? <CorbelInfoDot text={tip} /> : null}
      </h2>
      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-2">
          <p className="whitespace-nowrap text-[26px] font-semibold leading-[1.1] tracking-[-0.025em] max-sm:text-[22px]">
            {format ? (
              <CorbelCount value={numericValue ?? 0} format={format} duration={1.1} delay={0.18} />
            ) : (
              displayValue
            )}
          </p>
          <p className="cb-faint flex flex-wrap items-center gap-1.5 text-[12px]">
            {delta !== undefined && delta !== null ? (
              <CorbelDelta value={delta} label={deltaLabel} points={deltaPoints} />
            ) : null}
            {meta ? <span>{meta}</span> : null}
          </p>
        </div>
        {children ? (
          <div
            className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden"
            aria-hidden="true"
          >
            {children}
          </div>
        ) : null}
      </div>
      {more && onMore ? (
        <button
          type="button"
          onClick={onMore}
          className="cb-muted inline-flex w-full cursor-pointer items-center gap-1.5 border-t border-dashed border-[var(--cb-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--cb-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
        >
          {more}
        </button>
      ) : null}
    </motion.article>
  );
}

export function CorbelMiniBars({ values = [], delay = 0.2 }) {
  const safe = values.length > 0 ? values : [0, 0, 0];
  const max = Math.max(1, ...safe);
  return (
    <span className="flex h-[42px] items-stretch gap-[5px]">
      {safe.map((val, idx) => (
        <span key={idx} className="cb-well relative w-[13px] overflow-hidden rounded-[5px]">
          <motion.span
            className="absolute inset-0 rounded-[5px]"
            style={{ background: idx === safe.length - 1 ? 'var(--cb-primary)' : 'var(--cb-c2)' }}
            initial={{ y: '100%' }}
            animate={{ y: `${val <= 0 ? 94 : fillY(val, max)}%` }}
            transition={{ duration: 0.9, ease: EXPO, delay: delay + idx * 0.07 }}
          />
        </span>
      ))}
    </span>
  );
}

export function CorbelSpark({ values = [], delay = 0.2 }) {
  const id = useId().replace(/:/g, '');
  const pts = values.length >= 2 ? values : [0, ...values, 0];
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const range = Math.max(1, hi - lo);
  const xy = pts.map((v, i) => [4 + i * (76 / (pts.length - 1)), 34 - ((v - lo) / range) * 26]);
  const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const end = xy[xy.length - 1] || [80, 20];

  return (
    <svg viewBox="0 0 84 40" className="h-10 w-[84px] overflow-visible">
      <defs>
        <linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--cb-c1)', stopOpacity: 0.28 }} />
          <stop offset="1" style={{ stopColor: 'var(--cb-c1)', stopOpacity: 0 }} />
        </linearGradient>
      </defs>
      <motion.path
        d={`${line} L80 40 L4 40 Z`}
        fill={`url(#${id}g)`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.7, delay: delay + 0.35 }}
      />
      <motion.path
        d={line}
        fill="none"
        stroke="var(--cb-c1)"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.05, ease: IN_OUT, delay }}
      />
      <motion.circle
        cx={end[0]}
        cy={end[1]}
        r={3.2}
        fill="var(--cb-surface)"
        stroke="var(--cb-c1)"
        strokeWidth={2.2}
        initial={{ scale: 0 }}
        animate={{ scale: 1 }}
        transition={{ duration: 0.4, ease: CALM, delay: delay + 0.85 }}
      />
    </svg>
  );
}

export function CorbelMiniRing({ share = 0, delay = 0.2 }) {
  const clamped = Math.max(0, Math.min(1, share));
  return (
    <span className="relative h-[46px] w-[46px]">
      <svg viewBox="0 0 44 44" className="h-full w-full -rotate-90">
        <circle cx="22" cy="22" r="17" fill="none" strokeWidth={5} stroke="var(--cb-well)" />
        <motion.circle
          cx="22"
          cy="22"
          r="17"
          fill="none"
          strokeWidth={5}
          stroke="var(--cb-c3)"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: clamped }}
          transition={{ duration: 1.15, ease: IN_OUT, delay }}
        />
      </svg>
      <b className="absolute inset-0 grid place-items-center text-[11px] font-semibold">
        <CorbelCount
          value={clamped * 100}
          format={(n) => `${Math.round(n)}%`}
          duration={1.15}
          delay={delay}
        />
      </b>
    </span>
  );
}

export function CorbelEqualiser({ values = [], delay = 0.2 }) {
  const safe = values.length > 0 ? values : [0.2, 0.35, 0.5, 0.4, 0.65, 0.55, 0.75];
  return (
    <span className="flex h-[42px] items-stretch gap-[3px]">
      {safe.map((v, i) => (
        <span key={i} className="cb-well relative w-[5px] overflow-hidden rounded-[3px]">
          <motion.span
            className="absolute inset-0 rounded-[3px]"
            style={{ background: i === safe.length - 1 ? 'var(--cb-primary)' : 'var(--cb-c2)' }}
            initial={{ y: '100%' }}
            animate={{ y: `${fillY(Math.max(0.08, v), 1)}%` }}
            transition={{ duration: 0.75, ease: EXPO, delay: delay + i * 0.04 }}
          />
        </span>
      ))}
    </span>
  );
}

const GAUGE_TICKS = 31;
const GAUGE_ARC = 'M30 125 A90 90 0 0 1 210 125';
const TICK_LINES = Array.from({ length: GAUGE_TICKS }, (_, i) => {
  const angle = Math.PI - (i / (GAUGE_TICKS - 1)) * Math.PI;
  const r1 = 104;
  const r2 = i % 5 === 0 ? 113 : 109;
  return {
    x1: 120 + r1 * Math.cos(angle),
    y1: 125 - r1 * Math.sin(angle),
    x2: 120 + r2 * Math.cos(angle),
    y2: 125 - r2 * Math.sin(angle),
  };
});

export function CorbelGauge({ score = 0, delta = null, label = 'Academic score' }) {
  const id = useId().replace(/:/g, '');
  const reduce = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const mv = useMotionValue(reduce ? clamped : 0);

  useEffect(() => {
    if (reduce) {
      mv.set(clamped);
      return undefined;
    }
    const ctrl = animate(mv, clamped, { duration: 1.35, ease: IN_OUT });
    return () => ctrl.stop();
  }, [clamped, reduce, mv]);

  const len = useTransform(mv, (x) => x / 100);
  const kx = useTransform(mv, (x) => 120 + 90 * Math.cos(Math.PI - (x / 100) * Math.PI));
  const ky = useTransform(mv, (x) => 125 - 90 * Math.sin(Math.PI - (x / 100) * Math.PI));
  const txt = useTransform(mv, (x) => String(Math.round(x)));
  const [lit, setLit] = useState(reduce ? Math.round((clamped / 100) * (GAUGE_TICKS - 1)) : -1);

  useMotionValueEvent(mv, 'change', (x) => {
    const next = x > 0.5 ? Math.round((x / 100) * (GAUGE_TICKS - 1)) : -1;
    setLit((prev) => (prev === next ? prev : next));
  });

  return (
    <div className="relative mx-auto mt-1 w-full max-w-[290px]">
      <svg
        viewBox="0 0 240 136"
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`${label} ${clamped} of 100`}
      >
        <defs>
          <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" style={{ stopColor: 'var(--cb-c2)' }} />
            <stop offset=".55" style={{ stopColor: 'var(--cb-c1)' }} />
            <stop offset="1" style={{ stopColor: 'var(--cb-c4)' }} />
          </linearGradient>
        </defs>
        <g>
          {TICK_LINES.map((t, i) => (
            <line
              key={i}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke="var(--cb-primary)"
              strokeWidth={2}
              strokeLinecap="round"
              style={{ opacity: i <= lit ? 0.85 : 0.16, transition: 'opacity .25s' }}
            />
          ))}
        </g>
        <path
          d={GAUGE_ARC}
          fill="none"
          stroke="var(--cb-well)"
          strokeWidth={16}
          strokeLinecap="round"
        />
        <motion.path
          d={GAUGE_ARC}
          fill="none"
          stroke={`url(#${id}g)`}
          strokeWidth={16}
          strokeLinecap="round"
          style={{ pathLength: len }}
        />
        <motion.circle
          r={10}
          cx={kx}
          cy={ky}
          fill="var(--cb-surface)"
          stroke="var(--cb-primary)"
          strokeWidth={3}
        />
        <motion.circle r={4} cx={kx} cy={ky} fill="var(--cb-primary)" />
      </svg>
      <div className="absolute inset-x-0 bottom-0 grid justify-items-center gap-0.5">
        <p className="flex items-center gap-1.5">
          <motion.b className="text-[34px] font-semibold leading-none tracking-[-0.035em]">
            {txt}
          </motion.b>
          {delta !== null && delta !== undefined ? (
            <span className={`cb-delta ${delta < 0 ? 'is-down' : ''}`}>
              <ArrowUp size={12} strokeWidth={2.4} aria-hidden="true" />
              {delta >= 0 ? '+' : '−'}
              {Math.abs(delta)}
            </span>
          ) : null}
        </p>
        <small className="cb-faint text-xs">of 100 points</small>
      </div>
    </div>
  );
}

export function CorbelSheet({ open, onClose, title, children, footer }) {
  const closeRef = useRef(null);
  const previousFocus = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const t = window.setTimeout(() => closeRef.current?.focus(), 60);
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      previousFocus.current?.focus();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-[70]">
          <motion.div
            className="absolute inset-0 bg-[rgba(10,18,26,.46)] backdrop-blur-[6px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            onClick={onClose}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={typeof title === 'string' ? title : 'Details'}
            className="cb-float absolute bottom-3 right-3 top-3 flex w-[min(460px,calc(100vw-24px))] flex-col overflow-hidden rounded-[28px] text-[var(--cb-text)] max-sm:inset-0 max-sm:w-full max-sm:rounded-none"
            initial={{ x: '105%' }}
            animate={{ x: 0 }}
            exit={{ x: '105%' }}
            transition={{ duration: 0.48, ease: EXPO }}
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--cb-line)] px-[22px] py-5">
              <h2 className="truncate text-[20px] font-bold tracking-[-0.02em]">{title}</h2>
              <button
                ref={closeRef}
                type="button"
                onClick={onClose}
                aria-label="Close details"
                className="cb-muted ml-auto grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full transition-colors hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="cb-scroll grid flex-1 content-start gap-[18px] overflow-y-auto p-[22px]">
              {children}
            </div>
            {footer ? (
              <div className="flex items-center justify-end gap-2 border-t border-[var(--cb-line)] px-[22px] py-3.5">
                {footer}
              </div>
            ) : null}
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

export function CorbelPalettePicker({ value, onChange, labelId = 'cb-palette-label' }) {
  const refs = useRef([]);

  const onKey = (index) => (e) => {
    const dir =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!dir) return;
    e.preventDefault();
    const nextIdx = (index + dir + CORBEL_PALETTES.length) % CORBEL_PALETTES.length;
    onChange(CORBEL_PALETTES[nextIdx].id);
    refs.current[nextIdx]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelId}
      className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4"
    >
      {CORBEL_PALETTES.map((p, i) => {
        const active = p.id === value;
        return (
          <button
            key={p.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(p.id)}
            onKeyDown={onKey(i)}
            className={`relative flex cursor-pointer items-center gap-2.5 rounded-[14px] p-2 pr-3.5 text-[13px] font-semibold text-[var(--cb-text)] transition-[background-color,box-shadow] duration-300 ${
              active
                ? 'bg-[var(--cb-glass-3)] shadow-[inset_0_0_0_1.5px_var(--cb-text)]'
                : 'bg-[var(--cb-glass-2)] shadow-[inset_0_0_0_1px_var(--cb-line-2)] hover:bg-[var(--cb-glass-3)]'
            }`}
          >
            <span
              aria-hidden="true"
              className="grid h-8 w-8 flex-none grid-cols-2 overflow-hidden rounded-[10px] shadow-[inset_0_0_0_1px_rgba(0,0,0,.08)]"
            >
              {p.swatches.map((hex) => (
                <i key={hex} style={{ background: hex }} />
              ))}
            </span>
            {p.label}
            <AnimatePresence initial={false}>
              {active ? (
                <motion.span
                  aria-hidden="true"
                  className="ml-auto grid h-[18px] w-[18px] place-items-center rounded-full bg-[var(--cb-pill)] text-[var(--cb-on-pill)]"
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.7 }}
                  transition={{ duration: 0.25, ease: CALM }}
                >
                  <Check size={11} strokeWidth={3} />
                </motion.span>
              ) : null}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}
