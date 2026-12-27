import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LogIn, AlertCircle, Shield, UserCheck, GraduationCap, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthIdentityHeader } from '../components/UniversityBrand';

const DEMO_ACCOUNTS = [
  {
    roleLabel: 'Faculty Admin (HOD)',
    email: 'hodibtech@sanjivani.edu.in',
    pass: '8010989708',
    icon: <Shield className="w-4 h-4 text-[#1B365D]" />,
  },
  {
    roleLabel: 'Event Coordinator',
    email: 'coord.ibtech@sanjivani.edu.in',
    pass: 'Coord@2026',
    icon: <UserCheck className="w-4 h-4 text-teal-700" />,
  },
  {
    roleLabel: 'Student – CSE (Sem 4)',
    email: 'aarav.patil@sanjivani.edu.in',
    pass: 'Student@2026',
    icon: <GraduationCap className="w-4 h-4 text-amber-700" />,
  },
  {
    roleLabel: 'Student – AIML (Sem 4)',
    email: 'diya.sharma@sanjivani.edu.in',
    pass: 'Student@2026',
    icon: <GraduationCap className="w-4 h-4 text-indigo-700" />,
  },
];

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(identifier.trim(), password);
      if (user.must_change_password) navigate('/change-password');
      else if (user.role === 'admin') navigate('/admin');
      else if (user.role === 'coordinator') navigate('/coordinator');
      else navigate('/student');
    } catch (err: any) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (email: string, pass: string) => {
    setIdentifier(email);
    setPassword(pass);
    setError('');
  };

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center py-10 px-4 sm:px-6">
      <div className="w-full max-w-xl space-y-6">
        <AuthIdentityHeader />

        <div className="su-card p-6 sm:p-8">
          <h2 className="text-lg font-bold text-slate-900">Portal Sign In</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sign in with your Sanjivani University Email or PRN Number
          </p>

          {error && (
            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                University Email or PRN Number
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. aarav.patil@sanjivani.edu.in or SU24IBCSE001"
                className="su-input"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="su-input"
              />
            </div>

            <button type="submit" disabled={submitting} className="su-btn-primary w-full py-2.5">
              <LogIn className="w-4 h-4" />
              {submitting ? 'Authenticating…' : 'Sign In to EventSphere'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-600">
            New Integrated B.Tech student?{' '}
            <Link to="/register" className="font-bold text-[#1B365D] hover:text-[#D97706] hover:underline">
              Create your student account
            </Link>
          </p>
        </div>

        {/* Convenient role-based demo credentials for evaluation */}
        <div className="su-card p-5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
            <KeyRound className="w-3.5 h-3.5 text-[#D97706]" />
            Department Demo Accounts (Click to Autofill)
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => quickFill(acc.email, acc.pass)}
                className="flex items-start gap-2.5 rounded-lg border border-slate-200 hover:border-[#1B365D] hover:bg-slate-50 p-3 text-left transition-colors"
              >
                <div className="mt-0.5 shrink-0">{acc.icon}</div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900">{acc.roleLabel}</p>
                  <p className="text-[11px] text-slate-500 truncate">{acc.email}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
