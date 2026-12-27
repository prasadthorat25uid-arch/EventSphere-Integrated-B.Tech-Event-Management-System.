import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { EventsCatalogPage } from './pages/EventsCatalogPage';
import { VerifyCertificatePage } from './pages/VerifyCertificatePage';
import { StudentDashboard } from './pages/StudentDashboard';
import { CoordinatorPortal } from './pages/CoordinatorPortal';
import { AdminDashboard } from './pages/AdminDashboard';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ForceChangePasswordPage } from './pages/ForceChangePasswordPage';
import { MyEventPassPage } from './pages/MyEventPassPage';

const RequireAuth: React.FC<{ children: React.ReactNode; roles?: string[]; allowMustChange?: boolean }> = ({
  children,
  roles,
  allowMustChange = false,
}) => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-sm font-semibold text-[#1B365D] animate-pulse">Loading EventSphere Portal…</div>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.must_change_password && !allowMustChange) {
    return <Navigate to="/change-password" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={user.role === 'admin' ? '/admin' : '/student'} replace />;
  }
  return <>{children}</>;
};

export const App: React.FC = () => (
  <AuthProvider>
    <BrowserRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<Navigate to="/events" replace />} />
          <Route path="/student" element={<Navigate to="/my-pass" replace />} />
          <Route path="/my-pass" element={<MyEventPassPage />} />
          <Route path="/events" element={<EventsCatalogPage />} />
          <Route path="/verify-certificate" element={<VerifyCertificatePage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="/change-password"
            element={
              <RequireAuth allowMustChange>
                <ForceChangePasswordPage />
              </RequireAuth>
            }
          />
          <Route
            path="/coordinator"
            element={
              <RequireAuth roles={['coordinator', 'admin']}>
                <CoordinatorPortal />
              </RequireAuth>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAuth roles={['admin']}>
                <AdminDashboard />
              </RequireAuth>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  </AuthProvider>
);

export default App;
