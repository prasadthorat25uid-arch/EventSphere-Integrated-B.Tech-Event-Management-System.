import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { LogIn, AlertCircle, Shield, ArrowRight, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthIdentityHeader } from '../components/UniversityBrand';

export const LoginPage: React.FC<{ isAdminLogin?: boolean }> = ({ isAdminLogin = false }) => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fromPath = (location.state as any)?.from || '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(identifier.trim(), password);
      if (user.must_change_password) {
        navigate('/change-password', { replace: true });
      } else if (user.role === 'admin') {
        navigate(fromPath.startsWith('/admin') ? fromPath : '/admin', { replace: true });
      } else if (user.role === 'coordinator') {
        navigate(isAdminLogin ? '/admin/events' : '/coordinator', { replace: true });
      } else {
        setError('Access denied: student accounts cannot access the Admin Dashboard.');
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center py-10 px-4 sm:px-6">
      <div className="w-full max-w-lg space-y-6">
        <AuthIdentityHeader />

        <div className="su-card p-6 sm:p-8 border-t-4 border-t-[#1B365D]">
          <div className="flex items-center gap-2 text-[#1B365D] mb-1">
            {isAdminLogin ? <Shield className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            <h2 className="text-lg font-bold text-slate-900">
              {isAdminLogin ? 'EventSphere Admin Sign In' : 'Authorized Staff Sign In'}
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Restricted strictly to authorized HOD, Super Admin, and Event Coordinator accounts. No public admin registration is available.
          </p>

          {!isAdminLogin && (
            <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span>
                <strong>Students:</strong> No login or password required. Register per event and track your Pass, Feedback & Certificate using your PRN.
              </span>
              <Link to="/my-pass" className="shrink-0 font-bold text-[#1B365D] hover:underline inline-flex items-center gap-1">
                Event Pass <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          )}

          {error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4" autoComplete="on">
            <div>
              <label htmlFor="admin-identifier" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Authorized Email / Username
              </label>
              <input
                id="admin-identifier"
                name="username"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="official email address"
                className="su-input"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                id="admin-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="su-input"
              />
            </div>

            <button type="submit" disabled={submitting} className="su-btn-primary w-full py-2.5">
              <LogIn className="w-4 h-4" />
              {submitting ? 'Verifying Credentials…' : 'Sign In Securely'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500">
            Session attempts are rate-limited and audited. Student?{' '}
            <Link to="/events" className="font-bold text-[#1B365D] hover:text-[#D97706] hover:underline">
              Browse Events
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
