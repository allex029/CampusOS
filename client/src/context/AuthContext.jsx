import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { setTokenProvider } from '../api/client.js';
import { authApi } from '../api/auth.api.js';
import { getFirebaseAuth, getGoogleProvider, isFirebaseConfigured } from '../utils/firebase.js';
import { DEFAULT_TIMEZONE, resolveTimezone } from '../utils/date.js';

export const AuthContext = createContext(null);

export const PASSWORD_RESET_SUCCESS_MESSAGE =
  'If an account exists for that email, a reset link has been sent.';

function friendlyFirebaseError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 8 characters with uppercase, lowercase, numbers, and symbols.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before finishing. Please try again.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in popup is already open. Please finish or close it and try again.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Redirecting to Google sign-in...';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Please sign in with your original provider.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service. Please check your connection and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    default:
      return error?.message || 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const lastUidRef = useRef(null);
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profile, setProfile] = useState(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(null);
  const [authError, setAuthError] = useState(null);

  const loadProfile = useCallback(async (user) => {
    if (!user) {
      lastUidRef.current = null;
      setProfile(null);
      setProfileError(null);
      setProfileLoading(false);
      return null;
    }
    if (lastUidRef.current && lastUidRef.current !== user.uid) {
      setProfile(null);
      queryClient.clear();
    }
    lastUidRef.current = user.uid;
    setProfileLoading(true);
    setProfileError(null);
    try {
      const response = await authApi.getMe();
      setProfile(response?.data || null);
      return response?.data || null;
    } catch (err) {
      setProfileError(err);
      return null;
    } finally {
      setProfileLoading(false);
    }
  }, [queryClient]);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setTokenProvider(async () => null);
      setAuthReady(true);
      return undefined;
    }

    let active = true;

    getRedirectResult(auth)
      .then(async (result) => {
        if (!active || !result?.user) return;
        setAuthError(null);
        setFirebaseUser(result.user);
        setEmailVerified(Boolean(result.user.emailVerified));
        setTokenProvider(async () => result.user.getIdToken());
        await loadProfile(result.user);
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(friendlyFirebaseError(err));
      });

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      if (user) {
        if (lastUidRef.current && lastUidRef.current !== user.uid) {
          setProfile(null);
          queryClient.clear();
        }
        setProfileLoading(true);
        setFirebaseUser(user);
        setEmailVerified(Boolean(user.emailVerified));
        setAuthError(null);
        setTokenProvider(async () => user.getIdToken());
        await loadProfile(user);
      } else {
        lastUidRef.current = null;
        setFirebaseUser(user);
        setEmailVerified(false);
        setTokenProvider(async () => null);
        setProfile(null);
        setProfileError(null);
        setProfileLoading(false);
        queryClient.clear();
      }
      if (active) {
        setAuthReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadProfile, queryClient]);

  const signInWithEmail = useCallback(async (email, password) => {
    const auth = getFirebaseAuth();
    if (!auth) {
      throw new Error('Firebase is not configured. Check VITE_FIREBASE_* environment variables.');
    }
    setAuthError(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setEmailVerified(Boolean(cred.user?.emailVerified));
      return cred.user;
    } catch (err) {
      throw new Error(friendlyFirebaseError(err), { cause: err });
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (name, email, password) => {
      const auth = getFirebaseAuth();
      if (!auth) {
        throw new Error('Firebase is not configured. Check VITE_FIREBASE_* environment variables.');
      }
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name?.trim()) {
          await updateFirebaseProfile(cred.user, { displayName: name.trim() });
        }
        // Non-fatal: do not block account creation if verification email send is rate-limited.
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // User can resend verification email from the in-app banner.
        }
        setTokenProvider(async () => cred.user.getIdToken(true));
        setEmailVerified(Boolean(cred.user?.emailVerified));
        await loadProfile(cred.user);
        return cred.user;
      } catch (err) {
        throw new Error(friendlyFirebaseError(err), { cause: err });
      }
    },
    [loadProfile],
  );

  const signInWithGoogle = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (!auth) {
      throw new Error('Firebase is not configured. Check VITE_FIREBASE_* environment variables.');
    }
    setAuthError(null);
    const provider = getGoogleProvider();
    try {
      const cred = await signInWithPopup(auth, provider);
      setEmailVerified(Boolean(cred.user?.emailVerified));
      return cred.user;
    } catch (err) {
      if (err?.code === 'auth/popup-blocked') {
        try {
          await signInWithRedirect(auth, provider);
          return null;
        } catch (redirectErr) {
          throw new Error(friendlyFirebaseError(redirectErr), { cause: redirectErr });
        }
      }
      throw new Error(friendlyFirebaseError(err), { cause: err });
    }
  }, []);

  const sendPasswordReset = useCallback(async (email) => {
    const auth = getFirebaseAuth();
    if (!auth) {
      throw new Error('Firebase is not configured. Check VITE_FIREBASE_* environment variables.');
    }
    const trimmed = String(email || '').trim();
    if (!trimmed) {
      throw new Error('Please enter a valid email address.');
    }
    try {
      await sendPasswordResetEmail(auth, trimmed);
      return { sent: true, message: PASSWORD_RESET_SUCCESS_MESSAGE };
    } catch (err) {
      // Non-enumerating: never reveal whether an email address is registered.
      if (err?.code === 'auth/user-not-found') {
        return { sent: true, message: PASSWORD_RESET_SUCCESS_MESSAGE };
      }
      throw new Error(friendlyFirebaseError(err), { cause: err });
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    const auth = getFirebaseAuth();
    const targetUser = firebaseUser || auth?.currentUser;
    if (!targetUser) {
      throw new Error('You must be signed in to resend a verification email.');
    }
    try {
      await sendEmailVerification(targetUser);
      return { sent: true };
    } catch (err) {
      throw new Error(friendlyFirebaseError(err), { cause: err });
    }
  }, [firebaseUser]);

  const reloadAuthUser = useCallback(async () => {
    const auth = getFirebaseAuth();
    const targetUser = firebaseUser || auth?.currentUser;
    if (!targetUser) {
      return null;
    }
    try {
      const wasVerified = emailVerified;
      await targetUser.reload();
      const refreshed = auth?.currentUser || targetUser;
      const nowVerified = Boolean(refreshed.emailVerified);
      setFirebaseUser(refreshed);
      setEmailVerified(nowVerified);
      if (nowVerified && !wasVerified) {
        await refreshed.getIdToken(true);
        setTokenProvider(async () => refreshed.getIdToken());
        await loadProfile(refreshed);
      }
      return refreshed;
    } catch (err) {
      throw new Error(friendlyFirebaseError(err), { cause: err });
    }
  }, [emailVerified, firebaseUser, loadProfile]);

  const logout = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth) {
      await signOut(auth);
    }
    setTokenProvider(async () => null);
    lastUidRef.current = null;
    setFirebaseUser(null);
    setEmailVerified(false);
    setProfile(null);
    setProfileError(null);
    setAuthError(null);
    queryClient.clear();
  }, [queryClient]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(() => loadProfile(firebaseUser), [firebaseUser, loadProfile]);

  const updateProfileState = useCallback((nextProfile) => {
    setProfile(nextProfile);
    setProfileError(null);
  }, []);

  const timezone = resolveTimezone(profile?.timezone || DEFAULT_TIMEZONE);
  const attendanceThreshold =
    typeof profile?.attendanceThreshold === 'number' ? profile.attendanceThreshold : 75;

  const value = useMemo(
    () => ({
      user: firebaseUser,
      emailVerified,
      profile,
      timezone,
      attendanceThreshold,
      isAuthenticated: Boolean(firebaseUser),
      isConfigured: isFirebaseConfigured,
      loading: !authReady || (Boolean(firebaseUser) && profileLoading && !profile),
      profileLoading,
      profileError,
      authError,
      clearAuthError,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      reloadAuthUser,
      logout,
      refreshProfile,
      updateProfileState,
    }),
    [
      firebaseUser,
      emailVerified,
      profile,
      timezone,
      attendanceThreshold,
      authReady,
      profileLoading,
      profileError,
      authError,
      clearAuthError,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      reloadAuthUser,
      logout,
      refreshProfile,
      updateProfileState,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
