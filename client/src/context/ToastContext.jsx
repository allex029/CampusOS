import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '../utils/format.js';

export const ToastContext = createContext(null);

const TONE_STYLES = {
  success: 'border-[var(--cb-up)]/35 bg-[var(--cb-float)] text-[var(--cb-up)]',
  error: 'border-[var(--cb-down)]/35 bg-[var(--cb-float)] text-[var(--cb-down)]',
  info: 'border-[var(--cb-primary)]/35 bg-[var(--cb-float)] text-[var(--cb-primary)]',
};

const TONE_ICON = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message, tone = 'info', durationMs = 4000) => {
      idRef.current += 1;
      const id = idRef.current;
      setToasts((prev) => [...prev.slice(-4), { id, message, tone }]);
      if (durationMs > 0) {
        window.setTimeout(() => dismiss(id), durationMs);
      }
      return id;
    },
    [dismiss],
  );

  const value = useMemo(
    () => ({
      toast: {
        success: (msg, duration) => pushToast(msg, 'success', duration),
        error: (msg, duration) => pushToast(msg, 'error', duration ?? 5500),
        info: (msg, duration) => pushToast(msg, 'info', duration),
      },
      dismiss,
    }),
    [pushToast, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const Icon = TONE_ICON[item.tone] || Info;
          return (
            <div
              key={item.id}
              role="status"
              className={cn(
                'pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm shadow-lg shadow-black/40',
                TONE_STYLES[item.tone] || TONE_STYLES.info,
              )}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 text-[var(--cb-text)]">{item.message}</span>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="rounded-full p-0.5 text-[var(--cb-faint)] hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      toast: {
        success: () => {},
        error: () => {},
        info: () => {},
      },
      dismiss: () => {},
    };
  }
  return ctx;
}
