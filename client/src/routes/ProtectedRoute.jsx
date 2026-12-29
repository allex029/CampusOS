import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { PageLoader } from '../components/ui/StateViews.jsx';

export function ProtectedRoute({ children }) {
  const { isAuthenticated, loading, profileLoading } = useAuth();
  const location = useLocation();

  if (loading || (isAuthenticated && profileLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0b1120]">
        <PageLoader label="Loading workspace..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
