import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { ProtectedRoute } from './ProtectedRoute.jsx';
import { PageLoader } from '../components/ui/StateViews.jsx';

const LandingPage = lazy(() =>
  import('../pages/LandingPage.jsx').then((m) => ({ default: m.LandingPage })),
);
const LoginPage = lazy(() =>
  import('../pages/LoginPage.jsx').then((m) => ({ default: m.LoginPage })),
);
const SignupPage = lazy(() =>
  import('../pages/SignupPage.jsx').then((m) => ({ default: m.SignupPage })),
);
const ForgotPasswordPage = lazy(() =>
  import('../pages/ForgotPasswordPage.jsx').then((m) => ({ default: m.ForgotPasswordPage })),
);
const DashboardPage = lazy(() =>
  import('../pages/DashboardPage.jsx').then((m) => ({ default: m.DashboardPage })),
);
const NotesChatPage = lazy(() =>
  import('../pages/NotesChatPage.jsx').then((m) => ({ default: m.NotesChatPage })),
);
const AssignmentsPage = lazy(() =>
  import('../pages/AssignmentsPage.jsx').then((m) => ({ default: m.AssignmentsPage })),
);
const ExamsPage = lazy(() =>
  import('../pages/ExamsPage.jsx').then((m) => ({ default: m.ExamsPage })),
);
const AttendancePage = lazy(() =>
  import('../pages/AttendancePage.jsx').then((m) => ({ default: m.AttendancePage })),
);
const StudyPlannerPage = lazy(() =>
  import('../pages/StudyPlannerPage.jsx').then((m) => ({ default: m.StudyPlannerPage })),
);
const NotificationsPage = lazy(() =>
  import('../pages/NotificationsPage.jsx').then((m) => ({ default: m.NotificationsPage })),
);
const SettingsPage = lazy(() =>
  import('../pages/SettingsPage.jsx').then((m) => ({ default: m.SettingsPage })),
);
const McqsPage = lazy(() =>
  import('../pages/McqsPage.jsx').then((m) => ({ default: m.McqsPage })),
);
const SummariesPage = lazy(() =>
  import('../pages/SummariesPage.jsx').then((m) => ({ default: m.SummariesPage })),
);
const FlashcardsPage = lazy(() =>
  import('../pages/FlashcardsPage.jsx').then((m) => ({ default: m.FlashcardsPage })),
);

function FullPageFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0b1120]">
      <PageLoader label="Loading CampusOS..." />
    </div>
  );
}

function withSuspense(element) {
  return <Suspense fallback={<PageLoader label="Loading page..." />}>{element}</Suspense>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <Suspense fallback={<FullPageFallback />}>
            <LandingPage />
          </Suspense>
        }
      />
      <Route
        path="/login"
        element={
          <Suspense fallback={<FullPageFallback />}>
            <LoginPage />
          </Suspense>
        }
      />
      <Route
        path="/signup"
        element={
          <Suspense fallback={<FullPageFallback />}>
            <SignupPage />
          </Suspense>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <Suspense fallback={<FullPageFallback />}>
            <ForgotPasswordPage />
          </Suspense>
        }
      />
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={withSuspense(<DashboardPage />)} />
        <Route path="/notes-chat" element={withSuspense(<NotesChatPage />)} />
        <Route path="/mcqs" element={withSuspense(<McqsPage />)} />
        <Route path="/summaries" element={withSuspense(<SummariesPage />)} />
        <Route path="/flashcards" element={withSuspense(<FlashcardsPage />)} />
        <Route path="/assignments" element={withSuspense(<AssignmentsPage />)} />
        <Route path="/exams" element={withSuspense(<ExamsPage />)} />
        <Route path="/attendance" element={withSuspense(<AttendancePage />)} />
        <Route path="/study-planner" element={withSuspense(<StudyPlannerPage />)} />
        <Route path="/notifications" element={withSuspense(<NotificationsPage />)} />
        <Route path="/settings" element={withSuspense(<SettingsPage />)} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
