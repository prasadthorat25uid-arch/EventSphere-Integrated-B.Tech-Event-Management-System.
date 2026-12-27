import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { EventsCatalogPage } from './pages/EventsCatalogPage';
import { VerifyCertificatePage } from './pages/VerifyCertificatePage';
import { CoordinatorPortal } from './pages/CoordinatorPortal';
import { AdminDashboard } from './pages/AdminDashboard';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ForceChangePasswordPage } from './pages/ForceChangePasswordPage';
import { MyEventPassPage } from './pages/MyEventPassPage';

const RequireAuth: React.FC<{
  children: React.ReactNode;
  roles?: string[];
  redirectTo?: string;
  allowMustChange?: boolean;
}> = ({ children, roles, redirectTo = '/admin/login', allowMustChange = false }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="text-sm font-semibold text-[#1B365D] animate-pulse">Verifying session…</div>
      </div>
    );
  }
  if (!user) return <Navigate to={redirectTo} state={{ from: location.pathname }} replace />;
  if (user.must_change_password && !allowMustChange) {
    return <Navigate to="/change-password" replace />;
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={user.role === 'coordinator' ? '/coordinator' : '/admin/login'} replace />;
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
          <Route path="/admin/login" element={<LoginPage isAdminLogin />} />
          <Route path="/register" element={<Navigate to="/events" replace />} />
          <Route path="/student" element={<Navigate to="/my-pass" replace />} />
          <Route path="/my-pass" element={<MyEventPassPage />} />
          <Route path="/events" element={<EventsCatalogPage />} />
          <Route path="/verify-certificate" element={<VerifyCertificatePage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route
            path="/change-password"
            element={
              <RequireAuth allowMustChange redirectTo="/login">
                <ForceChangePasswordPage />
              </RequireAuth>
            }
          />
          <Route
            path="/coordinator"
            element={
              <RequireAuth roles={['coordinator', 'admin']} redirectTo="/admin/login">
                <CoordinatorPortal />
              </RequireAuth>
            }
          />
          {/* All strictly protected Admin routes */}
          <Route path="/admin" element={<RequireAuth roles={['admin', 'coordinator']}><AdminDashboard initialTab="analytics" /></RequireAuth>} />
          <Route path="/admin/events" element={<RequireAuth roles={['admin', 'coordinator']}><AdminDashboard initialTab="events" /></RequireAuth>} />
          <Route path="/admin/registrations" element={<RequireAuth roles={['admin', 'coordinator']}><AdminDashboard initialTab="registrations" /></RequireAuth>} />
          <Route path="/admin/attendance" element={<RequireAuth roles={['admin', 'coordinator']}><AdminDashboard initialTab="attendance" /></RequireAuth>} />
          <Route path="/admin/feedback" element={<RequireAuth roles={['admin', 'coordinator']}><AdminDashboard initialTab="post_event" /></RequireAuth>} />
          <Route path="/admin/certificates" element={<RequireAuth roles={['admin']}><AdminDashboard initialTab="certificates" /></RequireAuth>} />
          <Route path="/admin/notifications" element={<RequireAuth roles={['admin']}><AdminDashboard initialTab="notifications" /></RequireAuth>} />
          <Route path="/admin/home" element={<RequireAuth roles={['admin']}><AdminDashboard initialTab="home" /></RequireAuth>} />
          <Route path="/admin/settings" element={<RequireAuth roles={['admin']}><AdminDashboard initialTab="accounts" /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  </AuthProvider>
);

export default App;
