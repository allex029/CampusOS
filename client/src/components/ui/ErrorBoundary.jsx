import { Component } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

const RELOAD_STORAGE_KEY = 'campusos.chunk_reload_at';
const RELOAD_COOLDOWN_MS = 10_000;

export function isChunkLoadError(error) {
  const message = String(error?.message || error || '');
  const name = String(error?.name || '');
  return (
    name === 'ChunkLoadError' ||
    /failed to fetch dynamically imported module/i.test(message) ||
    /importing a module script failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /unable to preload css/i.test(message)
  );
}

export function triggerOneShotReload() {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_STORAGE_KEY) || '0');
    const now = Date.now();
    if (now - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(now));
  } catch {
    // Proceed without cooldown tracking if sessionStorage is unavailable
  }
  window.location.reload();
  return true;
}

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error)) {
      triggerOneShotReload();
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const chunkError = isChunkLoadError(this.state.error);
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b1120] px-4 text-slate-100">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-slate-700/50 bg-[#111a2e] p-6 text-center shadow-2xl"
        >
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-white">
            {chunkError ? 'CampusOS was updated' : 'Something went wrong'}
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {chunkError
              ? 'A newer version of the app is available. Reload to continue.'
              : 'An unexpected error interrupted this page. Reload to try again.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#3b82f6] px-4 text-sm font-medium text-white transition-colors hover:bg-blue-500"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Reload page
          </button>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
