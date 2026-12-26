import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const firebaseAuthMocks = vi.hoisted(() => ({
  onAuthStateChanged: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  createUserWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signInWithRedirect: vi.fn(),
  getRedirectResult: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signOut: vi.fn(),
  updateProfile: vi.fn(),
}));

const firebaseUtilMocks = vi.hoisted(() => ({
  mockAuth: { currentUser: null },
  mockProvider: { providerId: 'google.com' },
  getFirebaseAuth: vi.fn(),
  getGoogleProvider: vi.fn(),
}));

vi.mock('firebase/auth', () => firebaseAuthMocks);

vi.mock('../src/utils/firebase.js', () => ({
  isFirebaseConfigured: true,
  getFirebaseAuth: firebaseUtilMocks.getFirebaseAuth,
  getGoogleProvider: firebaseUtilMocks.getGoogleProvider,
}));

vi.mock('../src/api/auth.api.js', () => ({
  authApi: {
    getMe: vi.fn(),
    updateMe: vi.fn(),
  },
}));

import { AuthProvider } from '../src/context/AuthContext.jsx';
import { LoginPage } from '../src/pages/LoginPage.jsx';
import { SignupPage } from '../src/pages/SignupPage.jsx';
import { ForgotPasswordPage } from '../src/pages/ForgotPasswordPage.jsx';
import { VerifyEmailBanner } from '../src/components/auth/VerifyEmailBanner.jsx';
import { PasswordStrength } from '../src/components/auth/PasswordStrength.jsx';
import { authApi } from '../src/api/auth.api.js';
import { createTestQueryClient, renderWithProviders } from './test-utils.jsx';

function LocationProbe({ label }) {
  const location = useLocation();
  return (
    <div data-testid="location-probe">
      {label}:{location.pathname}
      {location.search}
      {location.hash}
    </div>
  );
}

function renderWithRealAuth(initialEntry = '/login') {
  const queryClient = createTestQueryClient();
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>
              <Route path="/" element={<LocationProbe label="landing" />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/dashboard" element={<LocationProbe label="dashboard" />} />
              <Route path="/attendance" element={<LocationProbe label="attendance" />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
    ),
  };
}

describe('LoginPage & AuthProvider login flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebaseUtilMocks.mockAuth.currentUser = null;
    firebaseUtilMocks.getFirebaseAuth.mockReturnValue(firebaseUtilMocks.mockAuth);
    firebaseUtilMocks.getGoogleProvider.mockReturnValue(firebaseUtilMocks.mockProvider);
    firebaseAuthMocks.getRedirectResult.mockResolvedValue(null);
    firebaseAuthMocks.onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });
    authApi.getMe.mockResolvedValue({
      data: {
        id: 'u1',
        name: 'Student User',
        email: 'student@campus.edu',
        timezone: 'Asia/Kolkata',
        attendanceThreshold: 75,
      },
    });
  });

  it('toggles password visibility with accessible button', async () => {
    const user = userEvent.setup();
    renderWithRealAuth('/login');

    const passwordInput = await screen.findByPlaceholderText('••••••••');
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByRole('button', { name: /show characters/i });
    expect(toggleBtn).toHaveAttribute('aria-pressed', 'false');
    expect(toggleBtn).toHaveAttribute('aria-controls', 'auth-password');

    await user.click(toggleBtn);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /hide characters/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows non-enumerating error for wrong credentials and user-not-found', async () => {
    const user = userEvent.setup();
    firebaseAuthMocks.signInWithEmailAndPassword
      .mockRejectedValueOnce(Object.assign(new Error('wrong'), { code: 'auth/wrong-password' }))
      .mockRejectedValueOnce(Object.assign(new Error('missing'), { code: 'auth/user-not-found' }))
      .mockRejectedValueOnce(
        Object.assign(new Error('invalid'), { code: 'auth/invalid-credential' }),
      );

    renderWithRealAuth('/login');
    await user.type(await screen.findByLabelText(/email address/i), 'student@campus.edu');
    await user.type(screen.getByPlaceholderText('••••••••'), 'wrongpass');

    for (let i = 0; i < 3; i += 1) {
      await user.click(screen.getByRole('button', { name: /^sign in$/i }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Invalid email or password. Please try again.',
      );
    }
  });

  it('falls back to signInWithRedirect when Google popup is blocked', async () => {
    const user = userEvent.setup();
    firebaseAuthMocks.signInWithPopup.mockRejectedValueOnce(
      Object.assign(new Error('blocked'), { code: 'auth/popup-blocked' }),
    );
    firebaseAuthMocks.signInWithRedirect.mockResolvedValueOnce(undefined);

    renderWithRealAuth('/login');
    await user.click(await screen.findByRole('button', { name: /continue with google/i }));

    await waitFor(() => {
      expect(firebaseAuthMocks.signInWithRedirect).toHaveBeenCalledWith(
        firebaseUtilMocks.mockAuth,
        firebaseUtilMocks.mockProvider,
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent(/redirecting to google sign-in/i);
  });

  it('shows friendly message when Google sign-in popup is closed', async () => {
    const user = userEvent.setup();
    firebaseAuthMocks.signInWithPopup.mockRejectedValueOnce(
      Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' }),
    );

    renderWithRealAuth('/login');
    await user.click(await screen.findByRole('button', { name: /continue with google/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/popup was closed/i);
  });

  it('includes links to /signup, /forgot-password, and landing /', async () => {
    renderWithRealAuth('/login');

    expect(await screen.findByRole('link', { name: /create an account/i })).toHaveAttribute(
      'href',
      '/signup',
    );
    expect(screen.getByRole('link', { name: /forgot password\?/i })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
    expect(screen.getByRole('link', { name: /campusos/i })).toHaveAttribute('href', '/');
  });

  it('redirects authenticated users to location.state.from (pathname+search+hash) or /dashboard', () => {
    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/attendance" element={<LocationProbe label="target" />} />
        <Route path="/dashboard" element={<LocationProbe label="dashboard" />} />
      </Routes>,
      {
        route: {
          pathname: '/login',
          state: { from: { pathname: '/attendance', search: '?term=fall', hash: '#summary' } },
        },
        authValue: { isAuthenticated: true },
      },
    );

    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      'target:/attendance?term=fall#summary',
    );
    unmount();

    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<LocationProbe label="dashboard" />} />
      </Routes>,
      {
        route: '/login',
        authValue: { isAuthenticated: true },
      },
    );

    expect(screen.getByTestId('location-probe')).toHaveTextContent('dashboard:/dashboard');
  });

  it('handles getRedirectResult on mount and loads user profile', async () => {
    const redirectUser = {
      uid: 'google-1',
      email: 'g@campus.edu',
      emailVerified: true,
      getIdToken: vi.fn().mockResolvedValue('tok-1'),
    };
    firebaseAuthMocks.getRedirectResult.mockResolvedValueOnce({ user: redirectUser });

    renderWithRealAuth('/login');

    await waitFor(() => {
      expect(firebaseAuthMocks.getRedirectResult).toHaveBeenCalledWith(firebaseUtilMocks.mockAuth);
      expect(authApi.getMe).toHaveBeenCalled();
    });
  });
});

describe('SignupPage & PasswordStrength', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebaseUtilMocks.mockAuth.currentUser = null;
    firebaseUtilMocks.getFirebaseAuth.mockReturnValue(firebaseUtilMocks.mockAuth);
    firebaseUtilMocks.getGoogleProvider.mockReturnValue(firebaseUtilMocks.mockProvider);
    firebaseAuthMocks.getRedirectResult.mockResolvedValue(null);
    firebaseAuthMocks.onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });
    authApi.getMe.mockResolvedValue({
      data: {
        id: 'u-new',
        name: 'Asha Rao',
        email: 'asha@campus.edu',
        timezone: 'Asia/Kolkata',
        attendanceThreshold: 75,
      },
    });
  });

  it('updates password strength meter across Weak, Fair, Good, and Strong', () => {
    const { rerender } = render(<PasswordStrength password="" />);
    expect(screen.queryByText(/password strength/i)).not.toBeInTheDocument();

    rerender(<PasswordStrength password="abc" />);
    expect(screen.getByText('Weak')).toBeInTheDocument();

    rerender(<PasswordStrength password="abcdefgh" />);
    expect(screen.getByText('Weak')).toBeInTheDocument();

    rerender(<PasswordStrength password="Abcdefgh" />);
    expect(screen.getByText('Fair')).toBeInTheDocument();

    rerender(<PasswordStrength password="Abcdefg1" />);
    expect(screen.getByText('Good')).toBeInTheDocument();

    rerender(<PasswordStrength password="Abcdefg1!" />);
    expect(screen.getByText('Strong')).toBeInTheDocument();
  });

  it('validates name, email, password, and confirm password mismatch', async () => {
    const user = userEvent.setup();
    renderWithRealAuth('/signup');

    await user.click(await screen.findByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/full name/i);
    expect(firebaseAuthMocks.createUserWithEmailAndPassword).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/full name/i), 'Asha Rao');
    await user.type(screen.getByLabelText(/email address/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/valid email/i);

    await user.clear(screen.getByLabelText(/email address/i));
    await user.type(screen.getByLabelText(/email address/i), 'asha@campus.edu');
    await user.type(screen.getByPlaceholderText('Create a strong password'), 'StrongPass1!');
    await user.type(screen.getByPlaceholderText('Re-enter your password'), 'Different1!');

    expect(await screen.findByText(/passwords do not match/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(firebaseAuthMocks.createUserWithEmailAndPassword).not.toHaveBeenCalled();
  });

  it('creates account, updates profile name, triggers sendEmailVerification, and navigates to /dashboard', async () => {
    const user = userEvent.setup();
    const createdUser = {
      uid: 'new-1',
      email: 'asha@campus.edu',
      emailVerified: false,
      getIdToken: vi.fn().mockResolvedValue('fresh-tok'),
    };
    firebaseAuthMocks.createUserWithEmailAndPassword.mockResolvedValueOnce({ user: createdUser });
    firebaseAuthMocks.updateProfile.mockResolvedValueOnce(undefined);
    firebaseAuthMocks.sendEmailVerification.mockResolvedValueOnce(undefined);

    renderWithRealAuth('/signup');

    await user.type(await screen.findByLabelText(/full name/i), 'Asha Rao');
    await user.type(screen.getByLabelText(/email address/i), 'asha@campus.edu');
    await user.type(screen.getByPlaceholderText('Create a strong password'), 'StrongPass1!');
    await user.type(screen.getByPlaceholderText('Re-enter your password'), 'StrongPass1!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    await waitFor(() => {
      expect(firebaseAuthMocks.createUserWithEmailAndPassword).toHaveBeenCalledWith(
        firebaseUtilMocks.mockAuth,
        'asha@campus.edu',
        'StrongPass1!',
      );
      expect(firebaseAuthMocks.updateProfile).toHaveBeenCalledWith(createdUser, {
        displayName: 'Asha Rao',
      });
      expect(firebaseAuthMocks.sendEmailVerification).toHaveBeenCalledWith(createdUser);
      expect(screen.getByTestId('location-probe')).toHaveTextContent('dashboard:/dashboard');
    });
  });

  it('surfaces friendly errors for auth/email-already-in-use and auth/weak-password', async () => {
    const user = userEvent.setup();
    firebaseAuthMocks.createUserWithEmailAndPassword
      .mockRejectedValueOnce(
        Object.assign(new Error('exists'), { code: 'auth/email-already-in-use' }),
      )
      .mockRejectedValueOnce(Object.assign(new Error('weak'), { code: 'auth/weak-password' }));

    renderWithRealAuth('/signup');

    await user.type(await screen.findByLabelText(/full name/i), 'Asha Rao');
    await user.type(screen.getByLabelText(/email address/i), 'asha@campus.edu');
    await user.type(screen.getByPlaceholderText('Create a strong password'), 'StrongPass1!');
    await user.type(screen.getByPlaceholderText('Re-enter your password'), 'StrongPass1!');

    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /already exists.*signing in or resetting/i,
    );

    await user.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/password is too weak/i);
  });
});

describe('ForgotPasswordPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    firebaseUtilMocks.mockAuth.currentUser = null;
    firebaseUtilMocks.getFirebaseAuth.mockReturnValue(firebaseUtilMocks.mockAuth);
    firebaseUtilMocks.getGoogleProvider.mockReturnValue(firebaseUtilMocks.mockProvider);
    firebaseAuthMocks.getRedirectResult.mockResolvedValue(null);
    firebaseAuthMocks.onAuthStateChanged.mockImplementation((_auth, cb) => {
      cb(null);
      return () => {};
    });
  });

  it('shows non-enumerating success message even when auth/user-not-found is thrown', async () => {
    const user = userEvent.setup();
    firebaseAuthMocks.sendPasswordResetEmail.mockRejectedValueOnce(
      Object.assign(new Error('not found'), { code: 'auth/user-not-found' }),
    );

    renderWithRealAuth('/forgot-password');

    await user.type(await screen.findByLabelText(/email address/i), 'unknown@campus.edu');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(
      'If an account exists for that email, a reset link has been sent.',
    );
    expect(screen.getByRole('link', { name: /back to sign in/i })).toHaveAttribute('href', '/login');
  });

  it('surfaces rate-limit errors while keeping email non-enumerating', async () => {
    const user = userEvent.setup();
    firebaseAuthMocks.sendPasswordResetEmail.mockRejectedValueOnce(
      Object.assign(new Error('rate limited'), { code: 'auth/too-many-requests' }),
    );

    renderWithRealAuth('/forgot-password');

    await user.type(await screen.findByLabelText(/email address/i), 'student@campus.edu');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/too many attempts/i);
  });
});

describe('VerifyEmailBanner', () => {
  it('hides when verified or logged out, and renders when unverified', () => {
    const { unmount: unmountLoggedOut } = renderWithProviders(<VerifyEmailBanner />, {
      authValue: { user: null, emailVerified: false },
    });
    expect(
      screen.queryByRole('status', { name: /email verification notice/i }),
    ).not.toBeInTheDocument();
    unmountLoggedOut();

    const { unmount: unmountVerified } = renderWithProviders(<VerifyEmailBanner />, {
      authValue: {
        user: { uid: 'u1', email: 'ok@campus.edu', emailVerified: true },
        emailVerified: true,
      },
    });
    expect(
      screen.queryByRole('status', { name: /email verification notice/i }),
    ).not.toBeInTheDocument();
    unmountVerified();

    renderWithProviders(<VerifyEmailBanner />, {
      authValue: {
        user: { uid: 'u2', email: 'unverified@campus.edu', emailVerified: false },
        emailVerified: false,
      },
    });
    expect(screen.getByRole('status', { name: /email verification notice/i })).toHaveTextContent(
      'unverified@campus.edu',
    );
  });

  it('calls resendVerificationEmail and reloadAuthUser with inline feedback, and supports dismiss', async () => {
    const user = userEvent.setup();
    const resendVerificationEmail = vi.fn().mockResolvedValue({ sent: true });
    const reloadAuthUser = vi
      .fn()
      .mockResolvedValueOnce({ emailVerified: false })
      .mockResolvedValueOnce({ emailVerified: true });

    renderWithProviders(<VerifyEmailBanner />, {
      authValue: {
        user: { uid: 'u2', email: 'unverified@campus.edu', emailVerified: false },
        emailVerified: false,
        resendVerificationEmail,
        reloadAuthUser,
      },
    });

    await user.click(screen.getByRole('button', { name: /resend verification email/i }));
    await waitFor(() => expect(resendVerificationEmail).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/verification email sent/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /i've verified/i }));
    await waitFor(() => expect(reloadAuthUser).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/not verified yet/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /i've verified/i }));
    await waitFor(() => expect(reloadAuthUser).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(/your email is now verified/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /dismiss email verification banner/i }));
    expect(screen.queryByRole('status', { name: /email verification notice/i })).not.toBeInTheDocument();
  });
});
