import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  CalendarClock,
  CheckSquare,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Lock,
  Mail,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Field, Input } from '../components/ui/FormFields.jsx';
import { PageLoader } from '../components/ui/StateViews.jsx';
import {
  LiquidSculptureBackdrop,
  ThemeToggleButton,
} from '../components/ui/liquid-sculpture-hero.jsx';

function GoogleIcon({ className = 'h-4 w-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.97 10.97 0 0 0 1 12c0 1.77.42 3.45 1.18 4.93l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
}

function getRedirectTarget(locationState) {
  const from = locationState?.from;
  if (!from) return '/dashboard';
  if (typeof from === 'string') {
    return from.startsWith('/') && !from.startsWith('//') ? from : '/dashboard';
  }
  const path = `${from.pathname || '/dashboard'}${from.search || ''}${from.hash || ''}`;
  return path.startsWith('/') && !path.startsWith('//') ? path : '/dashboard';
}

export function LoginPage() {
  const {
    isAuthenticated,
    isConfigured,
    profile,
    profileLoading,
    authError,
    clearAuthError,
    signInWithEmail,
    signInWithGoogle,
  } = useAuth();
  const { theme, palette } = useTheme();
  const location = useLocation();
  const redirectTo = getRedirectTarget(location.state);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  if (isAuthenticated) {
    if (profileLoading) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#0b1120]">
          <PageLoader label="Loading workspace..." />
        </div>
      );
    }
    const target = profile?.role === 'admin' ? '/admin' : redirectTo;
    return <Navigate to={target} replace />;
  }

  const displayedError = error || authError || '';

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setStatusMessage('');
    clearAuthError?.();

    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setError(err?.message || 'Invalid email or password. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError('');
    setStatusMessage('');
    clearAuthError?.();
    setGoogleSubmitting(true);
    try {
      const user = await signInWithGoogle();
      if (user === null) {
        setStatusMessage('Sign-in popup was blocked by your browser. Redirecting to Google sign-in...');
        return;
      }
    } catch (err) {
      setError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleSubmitting(false);
    }
  }

  return (
    <div
      data-theme={theme}
      data-palette={palette}
      className="cb cb-app relative isolate min-h-screen overflow-hidden bg-[var(--cb-bg)] text-[var(--cb-text)] transition-colors duration-300"
    >
      {/* Ambient Corbel mesh + Interactive Liquid Sculpture particle backdrop */}
      <div className="cb-mesh pointer-events-none fixed inset-0 -z-20 overflow-hidden" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <LiquidSculptureBackdrop
        opacity={theme === 'dark' ? 0.48 : 0.55}
        backdropText="CampusOS"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            theme === 'dark'
              ? 'radial-gradient(circle at 50% 50%, rgba(10,17,24,0.38) 0%, rgba(10,17,24,0.68) 100%)'
              : 'radial-gradient(circle at 50% 50%, rgba(228,235,240,0.28) 0%, rgba(228,235,240,0.62) 100%)',
        }}
      />
      <div className="fixed right-4 top-4 z-30">
        <ThemeToggleButton />
      </div>

      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col items-center justify-center gap-10 px-4 py-10 lg:flex-row lg:gap-16 lg:px-8">
        {/* Left Brand Intro */}
        <section className="max-w-lg flex-1 text-center lg:text-left">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-full border border-[var(--cb-line-2)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cb-primary-ink)] shadow-sm backdrop-blur-xl transition-colors hover:border-[var(--cb-primary)]"
            style={{ backgroundColor: 'color-mix(in srgb, var(--cb-surface) 84%, transparent)' }}
          >
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            CampusOS
          </Link>
          <div
            className="mt-5 rounded-3xl border border-[var(--cb-line)] p-5 shadow-xl backdrop-blur-xl sm:p-6"
            style={{ backgroundColor: 'color-mix(in srgb, var(--cb-surface) 78%, transparent)' }}
          >
            <h1 className="text-3xl font-bold tracking-tight text-[var(--cb-text)] sm:text-4xl">
              Your entire semester, organized with AI grounded in your notes.
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--cb-muted)] sm:text-base">
              Track assignments, exams, attendance thresholds, and study sessions in one focused
              workspace — and ask questions directly against your uploaded PDF lecture notes with page
              citations.
            </p>
          </div>

          <ul className="mt-4 grid gap-3 text-left sm:grid-cols-3 lg:grid-cols-1">
            <li
              className="flex items-start gap-3 rounded-2xl border border-[var(--cb-line)] p-3.5 shadow-lg backdrop-blur-xl"
              style={{ backgroundColor: 'color-mix(in srgb, var(--cb-surface) 84%, transparent)' }}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-400">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--cb-text)]">Citation-backed AI Chat</p>
                <p className="mt-0.5 text-xs text-[var(--cb-muted)]">
                  Answers strictly grounded in your uploaded PDFs with document and page chips.
                </p>
              </div>
            </li>
            <li
              className="flex items-start gap-3 rounded-2xl border border-[var(--cb-line)] p-3.5 shadow-lg backdrop-blur-xl"
              style={{ backgroundColor: 'color-mix(in srgb, var(--cb-surface) 84%, transparent)' }}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-blue-400">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--cb-text)]">Exams &amp; Study Planner</p>
                <p className="mt-0.5 text-xs text-[var(--cb-muted)]">
                  Smart timezone-aware schedules and automated reminders before deadlines.
                </p>
              </div>
            </li>
            <li
              className="flex items-start gap-3 rounded-2xl border border-[var(--cb-line)] p-3.5 shadow-lg backdrop-blur-xl"
              style={{ backgroundColor: 'color-mix(in srgb, var(--cb-surface) 84%, transparent)' }}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                <CheckSquare className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-[var(--cb-text)]">Attendance Guardrails</p>
                <p className="mt-0.5 text-xs text-[var(--cb-muted)]">
                  Track every subject against your target percentage with clear alerts.
                </p>
              </div>
            </li>
          </ul>
        </section>

        {/* Right Auth Card */}
        <section
          className="cb-auth-card w-full max-w-md rounded-3xl border border-[var(--cb-line-2)] p-6 shadow-2xl shadow-black/50 backdrop-blur-2xl sm:p-8"
          style={{ backgroundColor: 'color-mix(in srgb, var(--cb-surface) 92%, transparent)' }}
        >
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-[var(--cb-text)]">Sign in to CampusOS</h2>
            <p className="mt-1 text-xs text-[var(--cb-muted)]">
              Continue with your student email or Google account.
            </p>
          </div>

          {!isConfigured && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 text-xs text-amber-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                Firebase web credentials are not configured. Set the{' '}
                <code className="rounded bg-amber-500/15 px-1">VITE_FIREBASE_*</code> environment
                variables to enable sign-in.
              </span>
            </div>
          )}

          {displayedError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/25 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{displayedError}</span>
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              aria-live="polite"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-blue-500/35 bg-blue-950/25 p-3 text-xs text-blue-200"
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={handleGoogleSignIn}
            loading={googleSubmitting}
            disabled={!isConfigured || submitting}
          >
            {!googleSubmitting && <GoogleIcon className="h-4 w-4 shrink-0" />}
            Continue with Google
          </Button>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
            <span className="h-px flex-1 bg-slate-700/50" aria-hidden="true" />
            OR
            <span className="h-px flex-1 bg-slate-700/50" aria-hidden="true" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <Field label="Email address" htmlFor="auth-email" required>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  placeholder="student@university.edu"
                  className="pl-9"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </Field>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="auth-password" className="block text-xs font-medium text-slate-300">
                  Password<span className="ml-0.5 text-rose-400">*</span>
                </label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-medium text-blue-400 hover:text-blue-300"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="pl-9 pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide characters' : 'Show characters'}
                  aria-controls="auth-password"
                  aria-pressed={showPassword}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800/70 hover:text-slate-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={!isConfigured || googleSubmitting}
            >
              Sign In
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">
            New to CampusOS?{' '}
            <Link to="/signup" state={location.state} className="font-medium text-blue-400 hover:text-blue-300">
              Create an account
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}

export default LoginPage;
