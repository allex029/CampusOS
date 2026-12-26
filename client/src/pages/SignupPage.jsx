import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  BookOpenText,
  Eye,
  EyeOff,
  GraduationCap,
  Info,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Field, Input } from '../components/ui/FormFields.jsx';
import { PasswordStrength } from '../components/auth/PasswordStrength.jsx';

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

export function SignupPage() {
  const { isAuthenticated, isConfigured, authError, clearAuthError, signUpWithEmail, signInWithGoogle } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = getRedirectTarget(location.state);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  const displayedError = error || authError || '';
  const confirmMismatch = confirmPassword.length > 0 && confirmPassword !== password;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setStatusMessage('');
    clearAuthError?.();

    const trimmedName = name.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setError('Please enter your full name.');
      return;
    }
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter a password.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await signUpWithEmail(trimmedName, trimmedEmail, password);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to create your account. Please try again.');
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
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col items-center justify-center gap-10 px-4 py-10 lg:flex-row lg:gap-16 lg:px-8">
        {/* Left Brand Intro */}
        <section className="max-w-lg flex-1 text-center lg:text-left">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-full border border-slate-700/50 bg-[#111a2e] px-3.5 py-1.5 text-xs font-medium text-blue-300 transition-colors hover:border-blue-500/40 hover:text-blue-200"
          >
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            CampusOS
          </Link>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Build your focused study workspace in seconds.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
            Create a free CampusOS account to upload lecture PDFs, generate quizzes and flashcards,
            and stay ahead of every deadline and attendance requirement.
          </p>

          <ul className="mt-7 grid gap-3 text-left sm:grid-cols-3 lg:grid-cols-1">
            <li className="flex items-start gap-3 rounded-xl border border-slate-700/40 bg-[#111a2e]/70 p-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                <BookOpenText className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">One place for every course</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Organize subjects, assignments, exams, attendance, and study sessions together.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-slate-700/40 bg-[#111a2e]/70 p-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-400">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">AI Study Tools</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Turn PDF lecture notes into cited Q&amp;A, MCQ quizzes, summaries, and flashcards.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-slate-700/40 bg-[#111a2e]/70 p-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Secured by Firebase Auth</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Your password is never stored on CampusOS servers, and your data stays private.
                </p>
              </div>
            </li>
          </ul>
        </section>

        {/* Right Signup Card */}
        <section className="w-full max-w-md rounded-2xl border border-slate-700/50 bg-[#111a2e] p-6 shadow-2xl shadow-black/40 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-white">Create your account</h2>
            <p className="mt-1 text-xs text-slate-400">
              Start managing your courses, deadlines, and notes.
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
                variables to enable sign-up.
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
            <Field label="Full Name" htmlFor="signup-name" required>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  placeholder="Alex Rivera"
                  className="pl-9"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            </Field>

            <Field label="Email address" htmlFor="signup-email" required>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="signup-email"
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

            <Field label="Password" htmlFor="signup-password" required>
              <div className="space-y-2">
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    id="signup-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Create a strong password"
                    className="pl-9 pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800/70 hover:text-slate-200"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <PasswordStrength password={password} />
              </div>
            </Field>

            <Field
              label="Confirm Password"
              htmlFor="signup-confirm-password"
              required
              error={confirmMismatch ? 'Passwords do not match.' : undefined}
            >
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  id="signup-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  className="pl-9 pr-10"
                  hasError={confirmMismatch}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  aria-pressed={showConfirmPassword}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-800/70 hover:text-slate-200"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </Field>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={!isConfigured || googleSubmitting}
            >
              Create Account
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-400">
            Already have an account?{' '}
            <Link to="/login" state={location.state} className="font-medium text-blue-400 hover:text-blue-300">
              Sign in
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}

export default SignupPage;
