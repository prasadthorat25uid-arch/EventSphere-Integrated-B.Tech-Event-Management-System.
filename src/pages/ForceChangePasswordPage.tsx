import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, AlertCircle } from 'lucide-react';
import { api, setToken } from '../api';
import { useAuth } from '../context/AuthContext';
import { AuthIdentityHeader } from '../components/UniversityBrand';

export const ForceChangePasswordPage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) return setError('New password must be at least 8 characters long.');
    if (newPassword !== confirmPassword) return setError('Passwords do not match.');
    setBusy(true);
    try {
      const res = await api<{ token: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ new_password: newPassword, confirm_password: confirmPassword }),
      });
      setToken(res.token);
      await refreshUser();
      navigate(user?.role === 'admin' ? '/admin' : '/student', { replace: true });
    } catch (e: any) {
      setError(e.message || 'Could not update password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex items-center justify-center py-10 px-4">
      <div className="w-full max-w-lg space-y-6">
        <AuthIdentityHeader />
        <div className="su-card p-6 sm:p-8 space-y-4 border-t-4 border-t-[#D97706]">
          <div className="flex items-start gap-2.5">
            <Lock className="w-5 h-5 text-[#D97706] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-lg font-bold text-[#1B365D]">Password Change Required</h2>
              <p className="text-xs text-slate-600 mt-0.5">
                For your security, the HOD requires you ({user?.prn}) to create a new password before continuing to EventSphere.
              </p>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
              <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="su-input" placeholder="Minimum 8 characters" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
              <input type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="su-input" placeholder="Re-enter new password" />
            </div>
            <button type="submit" disabled={busy} className="su-btn-primary w-full">
              {busy ? 'Saving…' : 'Update Password & Continue'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
