import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from '../layouts/AppLayout.jsx';
import { ProtectedRoute } from './ProtectedRoute.jsx';
import { LoginPage } from '../pages/LoginPage.jsx';
import { DashboardPage } from '../pages/DashboardPage.jsx';
import { NotesChatPage } from '../pages/NotesChatPage.jsx';
import { AssignmentsPage } from '../pages/AssignmentsPage.jsx';
import { ExamsPage } from '../pages/ExamsPage.jsx';
import { AttendancePage } from '../pages/AttendancePage.jsx';
import { StudyPlannerPage } from '../pages/StudyPlannerPage.jsx';
import { NotificationsPage } from '../pages/NotificationsPage.jsx';
import { SettingsPage } from '../pages/SettingsPage.jsx';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/" element={<DashboardPage />} />
        <Route path="/notes-chat" element={<NotesChatPage />} />
        <Route path="/assignments" element={<AssignmentsPage />} />
        <Route path="/exams" element={<ExamsPage />} />
        <Route path="/attendance" element={<AttendancePage />} />
        <Route path="/study-planner" element={<StudyPlannerPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
