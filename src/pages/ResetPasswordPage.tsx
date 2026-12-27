import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import { api } from '../api';
import { AuthIdentityHeader } from '../components/UniversityBrand';

export const ResetPasswordPage: React.FC = () => {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [checking, setChecking] = useState(true);
  const [student, setStudent] = useState<{ full_name: string; prn: string; email: string } | null>(null);
  const [error, setError] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) {
      setError('Reset link is missing its token.');
      setChecking(false);
      return;
    }
    api<{ valid: boolean; student: any }>(`/api/auth/reset-password/validate?token=${encodeURIComponent(token)}`)
      .then((d) => setStudent(d.student))
      .catch((e) => setError(e.message || 'This reset link is invalid or expired.'))
      .finally(() => setChecking(false));
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) return setError('Password must be at least 8 characters long.');
    if (newPassword !== confirmPassword) return setError('Passwords do not match.');
    setSubmitting(true);
    try {
      await api('/api/auth/reset-password/complete', {
        method: 'POST',
        body: JSON.stringify({ token, new_password: newPassword, confirm_password: confirmPassword }),
      });
      setDone(true);
    } catch (e: any) {
      setError(e.message || 'Could not update password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center py-10 px-4">
      <div className="w-full max-w-lg space-y-6">
        <AuthIdentityHeader />
        <div className="su-card p-6 sm:p-8 space-y-4">
          <h2 className="text-lg font-bold text-[#1B365D] flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#D97706]" /> Create New Password
          </h2>

          {checking ? (
            <p className="text-sm text-slate-500">Validating one-time reset link…</p>
          ) : done ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900 flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
                <div>
                  <p className="font-bold">Password Updated Successfully</p>
                  <p className="text-xs mt-1">
                    This one-time reset link has been invalidated, all prior sessions were revoked, and the HOD has been notified.
                  </p>
                </div>
              </div>
              <Link to="/login" className="su-btn-primary w-full">Sign In with New Password</Link>
            </div>
          ) : !student ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm text-rose-800 flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
              <Link to="/login" className="su-btn-secondary w-full">Back to Login</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                <p className="font-bold text-[#1B365D]">{student.full_name} ({student.prn})</p>
                <p className="text-slate-500">{student.email}</p>
              </div>
              {error && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">{error}</div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
                <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="su-input" placeholder="Minimum 8 characters" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
                <input type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="su-input" placeholder="Re-enter new password" />
              </div>
              <button type="submit" disabled={submitting} className="su-btn-primary w-full">
                {submitting ? 'Updating Password…' : 'Set New Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
