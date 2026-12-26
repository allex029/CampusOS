import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';
import { AuthContext } from '../src/context/AuthContext.jsx';
import { ToastProvider } from '../src/context/ToastContext.jsx';

export function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function buildAuthValue(overrides = {}) {
  return {
    user: { uid: 'uid-1', email: 'maya@campus.edu', displayName: 'Maya Patel' },
    profile: {
      id: 'user-1',
      name: 'Maya Patel',
      email: 'maya@campus.edu',
      course: 'B.Tech CS',
      semester: 'Sem 5',
      timezone: 'Asia/Kolkata',
      attendanceThreshold: 75,
    },
    timezone: 'Asia/Kolkata',
    attendanceThreshold: 75,
    isAuthenticated: true,
    isConfigured: true,
    loading: false,
    profileLoading: false,
    profileError: null,
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    signInWithGoogle: vi.fn(),
    logout: vi.fn(),
    refreshProfile: vi.fn(),
    updateProfileState: vi.fn(),
    ...overrides,
  };
}

export function renderWithProviders(ui, { route = '/', authValue, queryClient } = {}) {
  const client = queryClient || createTestQueryClient();
  const auth = buildAuthValue(authValue);

  function Wrapper({ children }) {
    return (
      <QueryClientProvider client={client}>
        <ToastProvider>
          <AuthContext.Provider value={auth}>
            <MemoryRouter initialEntries={[route]}>{children}</MemoryRouter>
          </AuthContext.Provider>
        </ToastProvider>
      </QueryClientProvider>
    );
  }

  return {
    ...render(ui, { wrapper: Wrapper }),
    queryClient: client,
    auth,
  };
}
