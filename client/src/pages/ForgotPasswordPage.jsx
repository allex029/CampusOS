import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, GraduationCap, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Field, Input } from '../components/ui/FormFields.jsx';

const RESET_CONFIRMATION = 'If an account exists for that email, a reset link has been sent.';

export function ForgotPasswordPage() {
  const { isConfigured, sendPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordReset(trimmed);
      setSubmitted(true);
    } catch (err) {
      setError(err?.message || 'Unable to send reset email right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0b1120] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-4 py-10">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-2.5 rounded-full border border-slate-700/50 bg-[#111a2e] px-3.5 py-1.5 text-xs font-medium text-blue-300 transition-colors hover:border-blue-500/40 hover:text-blue-200"
        >
          <GraduationCap className="h-4 w-4" aria-hidden="true" />
          CampusOS
        </Link>

        <section className="w-full rounded-2xl border border-slate-700/50 bg-[#111a2e] p-6 shadow-2xl shadow-black/40 sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-semibold text-white">Reset your password</h1>
            <p className="mt-1 text-xs text-slate-400">
              Enter your account email and we&apos;ll send you a link to choose a new password.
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
                variables to enable password resets.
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

          {submitted ? (
            <div className="space-y-5">
              <div
                role="status"
                aria-live="polite"
                className="flex items-start gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-4 text-xs text-emerald-100"
              >
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <p className="font-medium text-emerald-200">{RESET_CONFIRMATION}</p>
                  <p className="text-emerald-200/80">
                    Check your spam or junk folder if you don&apos;t see it within a few minutes.
                  </p>
                </div>
              </div>

              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setSubmitted(false);
                  setError('');
                }}
              >
                Send another reset link
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Field label="Email address" htmlFor="reset-email" required>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                    aria-hidden="true"
                  />
                  <Input
                    id="reset-email"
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

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={submitting}
                disabled={!isConfigured}
              >
                Send reset link
              </Button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-slate-400">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 font-medium text-blue-400 hover:text-blue-300"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to sign in
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}

export default ForgotPasswordPage;
