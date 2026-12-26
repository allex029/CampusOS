import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, GraduationCap, Lock, Mail, User, Sparkles, CalendarClock, CheckSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Field, Input } from '../components/ui/FormFields.jsx';

export function LoginPage() {
  const { isAuthenticated, isConfigured, signInWithEmail, signUpWithEmail, signInWithGoogle } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = location.state?.from?.pathname || '/';

  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        await signUpWithEmail(name, email, password);
      } else {
        await signInWithEmail(email, password);
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to sign in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError('');
    setGoogleSubmitting(true);
    try {
      await signInWithGoogle();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err?.message || 'Google sign-in failed.');
    } finally {
      setGoogleSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col items-center justify-center gap-10 px-4 py-10 lg:flex-row lg:gap-16 lg:px-8">
        {/* Left Brand Intro */}
        <section className="max-w-lg flex-1 text-center lg:text-left">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-slate-700/50 bg-[#111a2e] px-3.5 py-1.5 text-xs font-medium text-blue-300">
            <GraduationCap className="h-4 w-4" aria-hidden="true" />
            CampusOS
          </div>
          <h1 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Your entire semester, organized with AI grounded in your notes.
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-400 sm:text-base">
            Track assignments, exams, attendance thresholds, and study sessions in one focused
            workspace — and ask questions directly against your uploaded PDF lecture notes with page
            citations.
          </p>

          <ul className="mt-7 grid gap-3 text-left sm:grid-cols-3 lg:grid-cols-1">
            <li className="flex items-start gap-3 rounded-xl border border-slate-700/40 bg-[#111a2e]/70 p-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-400">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Citation-backed AI Chat</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Answers strictly grounded in your uploaded PDFs with document and page chips.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-slate-700/40 bg-[#111a2e]/70 p-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                <CalendarClock className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Exams & Study Planner</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Smart timezone-aware schedules and automated reminders before deadlines.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 rounded-xl border border-slate-700/40 bg-[#111a2e]/70 p-3.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                <CheckSquare className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">Attendance Guardrails</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  Track every subject against your target percentage with clear alerts.
                </p>
              </div>
            </li>
          </ul>
        </section>

        {/* Right Auth Card */}
        <section className="w-full max-w-md rounded-2xl border border-slate-700/50 bg-[#111a2e] p-6 shadow-2xl shadow-black/40 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold text-white">
              {mode === 'signin' ? 'Sign in to CampusOS' : 'Create your account'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === 'signin'
                ? 'Continue with your student email or Google account.'
                : 'Start managing your courses, deadlines, and notes.'}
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

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/25 p-3 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {mode === 'signup' && (
              <Field label="Full Name" htmlFor="auth-name">
                <div className="relative">
                  <User
                    className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500"
                    aria-hidden="true"
                  />
                  <Input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Alex Rivera"
                    className="pl-9"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
              </Field>
            )}

            <Field label="Email address" htmlFor="auth-email" required>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500"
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

            <Field label="Password" htmlFor="auth-password" required>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500"
                  aria-hidden="true"
                />
                <Input
                  id="auth-password"
                  type="password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  placeholder="••••••••"
                  className="pl-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
            </Field>

            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={submitting}
              disabled={!isConfigured || googleSubmitting}
            >
              {mode === 'signin' ? 'Sign In' : 'Create Account'}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
            <span className="h-px flex-1 bg-slate-700/50" aria-hidden="true" />
            OR
            <span className="h-px flex-1 bg-slate-700/50" aria-hidden="true" />
          </div>

          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={handleGoogleSignIn}
            loading={googleSubmitting}
            disabled={!isConfigured || submitting}
          >
            Continue with Google
          </Button>

          <p className="mt-6 text-center text-xs text-slate-400">
            {mode === 'signin' ? (
              <>
                New to CampusOS?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError('');
                  }}
                  className="font-medium text-blue-400 hover:text-blue-300"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setError('');
                  }}
                  className="font-medium text-blue-400 hover:text-blue-300"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </section>
      </div>
    </div>
  );
}
