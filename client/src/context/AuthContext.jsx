import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseProfile,
} from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { setTokenProvider } from '../api/client.js';
import { authApi } from '../api/auth.api.js';
import { getFirebaseAuth, getGoogleProvider, isFirebaseConfigured } from '../utils/firebase.js';
import { DEFAULT_TIMEZONE, resolveTimezone } from '../utils/date.js';

export const AuthContext = createContext(null);

function friendlyFirebaseError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before finishing.';
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Please allow popups for this site.';
    case 'auth/network-request-failed':
      return 'Network error while contacting authentication service.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment and try again.';
    default:
      return error?.message || 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(null);

  const loadProfile = useCallback(async (user) => {
    if (!user) {
      setProfile(null);
      setProfileError(null);
      setProfileLoading(false);
      return null;
    }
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
  }, []);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setTokenProvider(async () => null);
      setAuthReady(true);
      return undefined;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        setTokenProvider(async () => user.getIdToken());
        await loadProfile(user);
      } else {
        setTokenProvider(async () => null);
        setProfile(null);
        setProfileError(null);
        queryClient.clear();
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [loadProfile, queryClient]);

  const signInWithEmail = useCallback(async (email, password) => {
    const auth = getFirebaseAuth();
    if (!auth) {
      throw new Error('Firebase is not configured. Check VITE_FIREBASE_* environment variables.');
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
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
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (name?.trim()) {
          await updateFirebaseProfile(cred.user, { displayName: name.trim() });
        }
        setTokenProvider(async () => cred.user.getIdToken(true));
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
    try {
      const cred = await signInWithPopup(auth, getGoogleProvider());
      return cred.user;
    } catch (err) {
      throw new Error(friendlyFirebaseError(err), { cause: err });
    }
  }, []);

  const logout = useCallback(async () => {
    const auth = getFirebaseAuth();
    if (auth) {
      await signOut(auth);
    }
    setTokenProvider(async () => null);
    setFirebaseUser(null);
    setProfile(null);
    setProfileError(null);
    queryClient.clear();
  }, [queryClient]);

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
      profile,
      timezone,
      attendanceThreshold,
      isAuthenticated: Boolean(firebaseUser),
      isConfigured: isFirebaseConfigured,
      loading: !authReady || (Boolean(firebaseUser) && profileLoading && !profile),
      profileLoading,
      profileError,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      logout,
      refreshProfile,
      updateProfileState,
    }),
    [
      firebaseUser,
      profile,
      timezone,
      attendanceThreshold,
      authReady,
      profileLoading,
      profileError,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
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
