import React, { lazy, Suspense, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider } from './components/AuthProvider';
import { guestEntryEnabled, useAuth } from './hooks/useAuth';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ProfilePage } from './pages/ProfilePage';
import { AuthCallbackPage } from './pages/AuthCallbackPage';
import { LoadingSpinner } from './components/LoadingSpinner';
import { REVIEW_PATH } from './features/rowingReview/reviewConfig';

const RowingReviewPage = lazy(() => import('./features/rowingReview/RowingReviewPage'));

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="pb-app pb-page-status" role="status">
        <LoadingSpinner size="lg" /><span className="sr-only">Loading PB Dash…</span>
      </div>
    );
  }

  return user ? <>{children}</> : <Navigate to="/" replace />;
};

const AppRoutes: React.FC = () => {
  const { user, loading, guest } = useAuth();
  const { pathname } = useLocation();
  const [guestConnectionStarted, setGuestConnectionStarted] = useState(false);
  const keepWelcome = guestConnectionStarted && (!user || guest);

  if (loading && !(pathname === '/' && keepWelcome)) {
    return (
      <div className="pb-app pb-page-status" role="status">
        <LoadingSpinner size="lg" /><span className="sr-only">Loading PB Dash…</span>
      </div>
    );
  }

  return (
    <Routes>
      <Route index element={user && !keepWelcome ? <Navigate to="/dashboard" replace /> :
        guestEntryEnabled ? <LoginPage welcome onConnectStart={() => setGuestConnectionStarted(true)} /> : <Navigate to="/login" replace />} />
      <Route path="/login" element={!user || guest ? <LoginPage /> : <Navigate to="/dashboard" replace />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />
      <Route path={REVIEW_PATH} element={
        <ProtectedRoute>
          <Suspense fallback={<div className="pb-app pb-page-status" role="status"><LoadingSpinner size="lg" /> Loading review…</div>}>
            <RowingReviewPage />
          </Suspense>
        </ProtectedRoute>
      } />
      <Route element={<ProtectedRoute><Layout key={user?.uid} /></ProtectedRoute>}>
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="profile" element={<ProfilePage />} />
      </Route>
    </Routes>
  );
};

function App() {
  return (
    <Router>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </Router>
  );
}

export default App;
