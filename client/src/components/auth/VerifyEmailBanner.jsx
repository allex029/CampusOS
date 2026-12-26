import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MailCheck, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export function VerifyEmailBanner() {
  const { user, emailVerified, resendVerificationEmail, reloadAuthUser } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [resending, setResending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const isVerified = typeof emailVerified === 'boolean' ? emailVerified : Boolean(user?.emailVerified);

  useEffect(() => {
    setDismissed(false);
    setFeedback(null);
  }, [user?.uid]);

  if (!user || isVerified || dismissed) {
    return null;
  }

  async function handleResend() {
    setFeedback(null);
    setResending(true);
    try {
      await resendVerificationEmail();
      setFeedback({ type: 'success', message: 'Verification email sent. Please check your inbox.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Unable to resend verification email right now.',
      });
    } finally {
      setResending(false);
    }
  }

  async function handleRefresh() {
    setFeedback(null);
    setRefreshing(true);
    try {
      const refreshed = await reloadAuthUser();
      if (refreshed?.emailVerified) {
        setFeedback({ type: 'success', message: 'Your email is now verified.' });
      } else {
        setFeedback({
          type: 'info',
          message: 'Not verified yet. Open the link in your inbox, then try again.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Unable to refresh verification status.',
      });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div
      role="status"
      aria-label="Email verification notice"
      className="border-b border-amber-500/30 bg-[#111a2e] px-4 py-2.5 text-amber-100 sm:px-6"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400 sm:mt-0" aria-hidden="true" />
          <div className="min-w-0 text-xs">
            <p className="text-amber-100">
              Please verify your email address
              {user.email ? (
                <>
                  {' '}
                  (<span className="font-medium text-amber-200">{user.email}</span>)
                </>
              ) : null}{' '}
              to secure your account.
            </p>
            {feedback && (
              <p
                role={feedback.type === 'error' ? 'alert' : undefined}
                aria-live="polite"
                className={
                  feedback.type === 'error'
                    ? 'mt-1 text-rose-300'
                    : feedback.type === 'success'
                      ? 'mt-1 flex items-center gap-1 text-emerald-300'
                      : 'mt-1 text-amber-200/90'
                }
              >
                {feedback.type === 'success' && (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{feedback.message}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending || refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-100 transition-colors hover:bg-amber-500/25 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {resending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <MailCheck className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Resend verification email
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            disabled={resending || refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600/60 bg-[#0b1120]/70 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-[#17233d] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {refreshing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            I&apos;ve verified — refresh
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Dismiss email verification banner"
            className="rounded-lg p-1 text-amber-200/75 transition-colors hover:bg-amber-500/15 hover:text-amber-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default VerifyEmailBanner;
