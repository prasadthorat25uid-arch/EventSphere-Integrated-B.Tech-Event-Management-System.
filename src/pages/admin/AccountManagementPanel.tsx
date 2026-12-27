import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  Search,
  KeyRound,
  Lock,
  LogOut,
  UserX,
  UserCheck,
  Eye,
  Smartphone,
  History,
  Bell,
  Copy,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { api } from '../../api';
import type { Branch, SecurityNotification, User } from '../../types';
import { Modal, StatusBadge, StatCard } from '../../components/Ui';

interface Props {
  branches: Branch[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}

function fmtDate(val?: string | null) {
  if (!val) return 'Never';
  const d = new Date(val.includes('T') ? val : val.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AccountManagementPanel: React.FC<Props> = ({ branches, toast }) => {
  const [students, setStudents] = useState<User[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [notifications, setNotifications] = useState<SecurityNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [showGlobalAudit, setShowGlobalAudit] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('all');
  const [branch, setBranch] = useState('all');
  const [semester, setSemester] = useState('all');
  const [status, setStatus] = useState('all');

  // Fresh HOD Re-authentication token (10-min step-up)
  const [reauthToken, setReauthToken] = useState<string | null>(null);
  const [reauthExpiresAt, setReauthExpiresAt] = useState<string | null>(null);
  const [reauthModalOpen, setReauthModalOpen] = useState(false);
  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthError, setReauthError] = useState('');
  const [pendingAction, setPendingAction] = useState<(() => Promise<void>) | null>(null);

  // Reset Password Modal
  const [resetStudent, setResetStudent] = useState<User | null>(null);
  const [resetMode, setResetMode] = useState<'one_time_link' | 'temporary_password'>('one_time_link');
  const [deliveryChannel, setDeliveryChannel] = useState<'both' | 'email' | 'mobile'>('both');
  const [resetReason, setResetReason] = useState('');
  const [resetResult, setResetResult] = useState<any>(null);
  const [resetBusy, setResetBusy] = useState(false);

  // View Profile & History / OTP Modal
  const [profileStudent, setProfileStudent] = useState<User | null>(null);
  const [profileHistory, setProfileHistory] = useState<{ resetHistory: any[]; auditLogs: any[] } | null>(null);
  const [newMobile, setNewMobile] = useState('');
  const [otpRequest, setOtpRequest] = useState<{ verification_id: number; otp_preview?: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [activationPreview, setActivationPreview] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const q = new URLSearchParams();
      if (search.trim()) q.set('search', search.trim());
      if (department !== 'all') q.set('department', department);
      if (branch !== 'all') q.set('branch', branch);
      if (semester !== 'all') q.set('semester', semester);
      if (status !== 'all') q.set('status', status);

      const [acc, notif, logs] = await Promise.all([
        api<{ students: User[]; stats: any }>(`/api/admin/accounts?${q.toString()}`),
        api<{ notifications: SecurityNotification[]; unreadCount: number }>('/api/notifications'),
        api<{ logs: any[] }>('/api/admin/audit-logs'),
      ]);
      setStudents(acc.students);
      setStats(acc.stats);
      setNotifications(notif.notifications);
      setUnreadCount(notif.unreadCount);
      setAuditLogs(logs.logs);
    } catch (e: any) {
      toast('error', e.message || 'Failed to load student accounts.');
    }
  }, [search, department, branch, semester, status, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const isReauthValid = () =>
    Boolean(reauthToken && reauthExpiresAt && new Date(reauthExpiresAt).getTime() > Date.now() + 5000);

  const runWithReauth = async (action: (tok: string) => Promise<void>) => {
    if (isReauthValid() && reauthToken) {
      try {
        await action(reauthToken);
      } catch (err: any) {
        if (err.status === 428) {
          setReauthToken(null);
          setPendingAction(() => async () => {
            // retried after reauth
          });
          setReauthModalOpen(true);
        } else {
          toast('error', err.message || 'Action failed.');
        }
      }
      return;
    }
    setPendingAction(() => async () => {
      // handled in submitReauth
    });
    // Store closure keyed to latest token via callback wrapper
    pendingRef.current = action;
    setReauthError('');
    setReauthPassword('');
    setReauthModalOpen(true);
  };

  const pendingRef = React.useRef<((tok: string) => Promise<void>) | null>(null);

  const submitReauth = async (e: React.FormEvent) => {
    e.preventDefault();
    setReauthError('');
    try {
      const res = await api<{ reauth_token: string; expires_at: string }>('/api/admin/reauth', {
        method: 'POST',
        body: JSON.stringify({ password: reauthPassword }),
      });
      setReauthToken(res.reauth_token);
      setReauthExpiresAt(res.expires_at);
      setReauthModalOpen(false);
      setReauthPassword('');
      toast('success', 'Fresh HOD authentication verified for 10 minutes.');
      const fn = pendingRef.current;
      pendingRef.current = null;
      setPendingAction(null);
      if (fn) await fn(res.reauth_token);
    } catch (err: any) {
      setReauthError(err.message || 'Authentication failed.');
    }
  };

  const openProfile = async (st: User) => {
    setProfileStudent(st);
    setOtpRequest(null);
    setOtpCode('');
    setNewMobile(st.mobile);
    setActivationPreview(null);
    try {
      const data = await api<{ student: User; resetHistory: any[]; auditLogs: any[] }>(
        `/api/admin/accounts/${st.id}/history`
      );
      setProfileStudent(data.student);
      setProfileHistory({ resetHistory: data.resetHistory, auditLogs: data.auditLogs });
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const initiateReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetStudent) return;
    await runWithReauth(async (tok) => {
      setResetBusy(true);
      try {
        const res = await api(`/api/admin/accounts/${resetStudent.id}/reset-password`, {
          method: 'POST',
          headers: { 'X-HOD-Reauth-Token': tok },
          body: JSON.stringify({
            mode: resetMode,
            delivery_channel: deliveryChannel,
            reason: resetReason,
          }),
        });
        setResetResult(res);
        toast('success', res.message);
        await loadData();
      } finally {
        setResetBusy(false);
      }
    });
  };

  const forceChange = async (st: User) => {
    await runWithReauth(async (tok) => {
      await api(`/api/admin/accounts/${st.id}/force-password-change`, {
        method: 'POST',
        headers: { 'X-HOD-Reauth-Token': tok },
      });
      toast('success', `Forced password change enabled for ${st.full_name} on next login.`);
      await loadData();
    });
  };

  const revokeSessions = async (st: User) => {
    await runWithReauth(async (tok) => {
      await api(`/api/admin/accounts/${st.id}/revoke-sessions`, {
        method: 'POST',
        headers: { 'X-HOD-Reauth-Token': tok },
      });
      toast('success', `All active sessions revoked for ${st.full_name}.`);
      await loadData();
    });
  };

  const toggleStatus = async (st: User) => {
    const next = st.is_active && st.activation_status !== 'deactivated' ? 'deactivated' : 'active';
    await runWithReauth(async (tok) => {
      await api(`/api/admin/accounts/${st.id}/status`, {
        method: 'PATCH',
        headers: { 'X-HOD-Reauth-Token': tok },
        body: JSON.stringify({ activation_status: next }),
      });
      toast('success', `Account ${next === 'active' ? 'reactivated' : 'deactivated'} for ${st.full_name}.`);
      await loadData();
    });
  };

  const resetActivation = async (st: User) => {
    await runWithReauth(async (tok) => {
      const res = await api<{ activation_link_preview: string }>(
        `/api/admin/accounts/${st.id}/reset-activation`,
        {
          method: 'POST',
          headers: { 'X-HOD-Reauth-Token': tok },
        }
      );
      setActivationPreview(res.activation_link_preview);
      toast('success', `First-time account activation reset for ${st.full_name}.`);
      await loadData();
      await openProfile(st);
    });
  };

  const requestMobileOtp = async () => {
    if (!profileStudent) return;
    await runWithReauth(async (tok) => {
      const res = await api<{ verification_id: number; otp_preview?: string; message: string }>(
        `/api/admin/accounts/${profileStudent.id}/mobile-otp/request`,
        {
          method: 'POST',
          headers: { 'X-HOD-Reauth-Token': tok },
          body: JSON.stringify({ new_mobile: newMobile.trim() }),
        }
      );
      setOtpRequest({ verification_id: res.verification_id, otp_preview: res.otp_preview });
      toast('info', res.message);
    });
  };

  const verifyMobileOtp = async () => {
    if (!profileStudent || !otpRequest) return;
    await runWithReauth(async (tok) => {
      const res = await api<{ user: User }>(
        `/api/admin/accounts/${profileStudent.id}/mobile-otp/verify`,
        {
          method: 'POST',
          headers: { 'X-HOD-Reauth-Token': tok },
          body: JSON.stringify({ verification_id: otpRequest.verification_id, otp: otpCode.trim() }),
        }
      );
      toast('success', `Verified mobile number updated to +91-${res.user.mobile}.`);
      setOtpRequest(null);
      setOtpCode('');
      await loadData();
      await openProfile(res.user);
    });
  };

  const markNotificationsRead = async () => {
    await api('/api/notifications/read-all', { method: 'POST' });
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  const copyText = (val: string) => {
    navigator.clipboard.writeText(val).catch(() => {});
    toast('success', 'Copied to clipboard.');
  };

  return (
    <div className="space-y-6">
      {/* Authorized HOD Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#102442] to-[#1B365D] text-white p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3.5">
          <div className="rounded-xl bg-amber-400/20 border border-amber-300/40 p-2.5 shrink-0">
            <ShieldCheck className="w-6 h-6 text-amber-300" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
              Authorized HOD Super Admin • Password & Account Management
            </p>
            <h2 className="text-lg font-extrabold mt-0.5">Sachin Babulal Jadhav</h2>
            <p className="text-xs text-slate-200">
              Head of Department – Integrated Bachelor of Technology •{' '}
              <span className="font-mono text-amber-200">hodibtech@sanjivani.edu.in</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => {
              pendingRef.current = null;
              setReauthPassword('');
              setReauthError('');
              setReauthModalOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold border transition-colors ${
              isReauthValid()
                ? 'bg-emerald-500/20 border-emerald-300/50 text-emerald-100'
                : 'bg-amber-500 hover:bg-amber-600 border-amber-400 text-slate-950'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            {isReauthValid() ? 'Fresh Auth Active (10m)' : 'Authenticate HOD Action'}
          </button>
          <button
            onClick={() => setShowGlobalAudit((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 px-3.5 py-2 text-xs font-semibold"
          >
            <History className="w-3.5 h-3.5" />
            Audit Log ({auditLogs.length})
          </button>
        </div>
      </div>

      {/* HOD Notifications (Reset Completions) */}
      {notifications.length > 0 && (
        <div className="su-card p-4 border-l-4 border-l-[#D97706]">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#1B365D] flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-[#D97706]" />
              HOD Security Notifications {unreadCount > 0 && <span className="rounded-full bg-rose-600 text-white px-2 py-0.5 text-[10px]">{unreadCount} new</span>}
            </h3>
            {unreadCount > 0 && (
              <button onClick={markNotificationsRead} className="text-[11px] font-semibold text-[#1B365D] hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-32 overflow-y-auto">
            {notifications.slice(0, 4).map((n) => (
              <div key={n.id} className={`rounded-lg px-3 py-2 text-xs ${n.is_read ? 'bg-slate-50 text-slate-600' : 'bg-amber-50 text-amber-950 font-medium border border-amber-200'}`}>
                <span className="font-bold">{n.title}:</span> {n.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Students" value={stats.total} sublabel={`${stats.active} active accounts`} icon={<UserCheck className="w-5 h-5" />} accent="navy" />
          <StatCard label="Force Password Change" value={stats.forcePasswordChange} sublabel="Required on next login" icon={<KeyRound className="w-5 h-5" />} accent="gold" />
          <StatCard label="Deactivated / Pending" value={stats.deactivated + stats.pendingActivation} sublabel={`${stats.deactivated} deactivated • ${stats.pendingActivation} pending`} icon={<UserX className="w-5 h-5" />} accent="rose" />
          <StatCard label="Total Resets Initiated" value={stats.totalResets} sublabel="Zero plaintext passwords stored" icon={<ShieldCheck className="w-5 h-5" />} accent="emerald" />
        </div>
      )}

      {/* Global Audit Log Drawer */}
      {showGlobalAudit && (
        <div className="su-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1B365D]">Recent Password Reset & Security Audit History</h3>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Date & Time</th>
                  <th className="px-3 py-2">Student / PRN</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Initiated By</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-4 text-center text-slate-500">No security audit events recorded yet.</td></tr>
                ) : (
                  auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2 whitespace-nowrap">{fmtDate(l.created_at)}</td>
                      <td className="px-3 py-2"><strong>{l.student_name || '—'}</strong><span className="block font-mono text-[10px] text-slate-500">{l.student_prn}</span></td>
                      <td className="px-3 py-2"><StatusBadge status={l.action.includes('deactivate') ? 'rejected' : 'registered'} label={l.action.replace(/_/g, ' ')} /></td>
                      <td className="px-3 py-2">{l.initiated_by_name}<span className="block text-[10px] text-slate-500">{l.initiated_by_email}</span></td>
                      <td className="px-3 py-2 text-slate-600">{l.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="su-card p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-center">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by PRN or student full name…"
            className="su-input pl-9 text-xs h-10"
          />
        </div>
        <select value={department} onChange={(e) => setDepartment(e.target.value)} className="su-input text-xs h-10">
          <option value="all">All Departments</option>
          <option value="College of Engineering">College of Engineering</option>
        </select>
        <select value={branch} onChange={(e) => setBranch(e.target.value)} className="su-input text-xs h-10">
          <option value="all">All Branches</option>
          {branches.map((b) => <option key={b.id} value={b.code}>{b.code}</option>)}
        </select>
        <select value={semester} onChange={(e) => setSemester(e.target.value)} className="su-input text-xs h-10">
          <option value="all">All Semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => <option key={s} value={s}>Sem {s}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="su-input text-xs h-10">
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="pending_activation">Pending Activation</option>
          <option value="deactivated">Deactivated</option>
          <option value="force_change">Force Change</option>
        </select>
      </div>

      {/* Student Account Management Table */}
      <div className="su-card overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Student Name</th>
              <th className="px-3 py-3">PRN</th>
              <th className="px-3 py-3">Department</th>
              <th className="px-3 py-3">Branch</th>
              <th className="px-3 py-3">Mobile Number</th>
              <th className="px-3 py-3">Account Status</th>
              <th className="px-3 py-3">Last Login</th>
              <th className="px-3 py-3">Last Password Change</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((st) => {
              const isDeactivated = !st.is_active || st.activation_status === 'deactivated';
              return (
                <tr key={st.id} className="hover:bg-slate-50/80">
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900">{st.full_name}</p>
                    <p className="text-[11px] text-slate-500">{st.email}</p>
                  </td>
                  <td className="px-3 py-3 font-mono font-bold text-[#1B365D] whitespace-nowrap">{st.prn}</td>
                  <td className="px-3 py-3 text-slate-600">{st.department}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className="font-semibold text-slate-800">{st.branch_code}</span>
                    <span className="block text-[10px] text-slate-500">Sem {st.semester}</span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className="font-mono text-slate-800">+91-{st.mobile}</span>
                    {st.mobile_verified !== false && (
                      <span className="block text-[10px] text-emerald-700 font-semibold">✓ Verified</span>
                    )}
                  </td>
                  <td className="px-3 py-3 space-y-1">
                    <StatusBadge
                      status={isDeactivated ? 'rejected' : st.activation_status === 'pending_activation' ? 'pending' : 'approved'}
                      label={isDeactivated ? 'Deactivated' : st.activation_status === 'pending_activation' ? 'Pending Activation' : 'Active'}
                    />
                    {st.must_change_password && (
                      <span className="block text-[10px] font-bold text-amber-700">⚠ Force Change</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{fmtDate(st.last_login_at)}</td>
                  <td className="px-3 py-3 text-slate-600 whitespace-nowrap">{fmtDate(st.last_password_change_at)}</td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                    <button onClick={() => openProfile(st)} className="rounded-md p-1.5 text-slate-700 hover:bg-slate-200" title="View Profile & History">
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => {
                        setResetStudent(st);
                        setResetResult(null);
                        setResetReason('');
                        setResetMode('one_time_link');
                      }}
                      className="rounded-md p-1.5 text-[#1B365D] hover:bg-blue-50"
                      title="Reset Password"
                    >
                      <KeyRound className="w-4 h-4" />
                    </button>
                    <button onClick={() => forceChange(st)} className="rounded-md p-1.5 text-amber-700 hover:bg-amber-50" title="Force Password Change">
                      <Lock className="w-4 h-4" />
                    </button>
                    <button onClick={() => revokeSessions(st)} className="rounded-md p-1.5 text-indigo-700 hover:bg-indigo-50" title="Revoke Sessions">
                      <LogOut className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => toggleStatus(st)}
                      className={`rounded-md p-1.5 ${isDeactivated ? 'text-emerald-700 hover:bg-emerald-50' : 'text-rose-700 hover:bg-rose-50'}`}
                      title={isDeactivated ? 'Reactivate Account' : 'Deactivate Account'}
                    >
                      {isDeactivated ? <UserCheck className="w-4 h-4" /> : <UserX className="w-4 h-4" />}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Fresh HOD Authentication Modal */}
      <Modal
        open={reauthModalOpen}
        onClose={() => setReauthModalOpen(false)}
        title="Fresh HOD Authentication Required"
        subtitle="Confirm your password to authorize sensitive student account actions (valid for 10 minutes)"
        maxWidth="max-w-md"
      >
        <form onSubmit={submitReauth} className="space-y-4">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
            <p className="font-bold text-[#1B365D]">Sachin Babulal Jadhav</p>
            <p className="font-mono text-slate-500">hodibtech@sanjivani.edu.in</p>
          </div>
          {reauthError && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">{reauthError}</div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Enter HOD Password</label>
            <input
              type="password"
              required
              autoFocus
              value={reauthPassword}
              onChange={(e) => setReauthPassword(e.target.value)}
              placeholder="Current HOD password"
              className="su-input"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReauthModalOpen(false)} className="su-btn-secondary text-xs">Cancel</button>
            <button type="submit" className="su-btn-primary text-xs">
              <ShieldCheck className="w-4 h-4" /> Verify & Proceed
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Workflow Modal */}
      <Modal
        open={Boolean(resetStudent)}
        onClose={() => setResetStudent(null)}
        title="Reset Student Password"
        subtitle="Existing passwords are never stored in plain text or retrieved"
        maxWidth="max-w-lg"
      >
        {resetStudent && (
          resetResult ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2 text-sm">
                <p className="font-bold text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5" /> Password Reset Initiated
                </p>
                <p className="text-xs text-emerald-800">{resetResult.message}</p>
                <p className="text-xs text-emerald-700">Dispatched to: <strong>{resetResult.delivery_target}</strong></p>
              </div>
              {resetResult.reset_link_preview && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2 text-xs">
                  <p className="font-bold text-amber-900 flex items-center gap-1">
                    <AlertTriangle className="w-4 h-4" /> Simulated Email/SMS Dispatch Preview
                  </p>
                  <p className="text-amber-800">
                    Connect SMTP/SMS credentials in production to deliver automatically. One-time link (expires in 30 min, invalidated after use):
                  </p>
                  <div className="flex gap-2 items-center">
                    <input readOnly value={resetResult.reset_link_preview} className="su-input text-[11px] font-mono" />
                    <button onClick={() => copyText(resetResult.reset_link_preview)} className="su-btn-secondary text-xs py-2 px-2.5 shrink-0">
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
              {resetResult.temporary_password_once && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2 text-xs">
                  <p className="font-bold text-amber-900">One-Time Temporary Password (Shown Once Only)</p>
                  <p className="text-amber-800">
                    This value is scrypt-hashed in the database and cannot be viewed again. The student is forced to create a new password on next login.
                  </p>
                  <div className="flex gap-2 items-center">
                    <input readOnly value={resetResult.temporary_password_once} className="su-input font-mono font-bold text-sm" />
                    <button onClick={() => copyText(resetResult.temporary_password_once)} className="su-btn-secondary text-xs py-2 px-2.5 shrink-0">
                      <Copy className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
              <div className="flex justify-end">
                <button onClick={() => setResetStudent(null)} className="su-btn-primary text-xs">Done</button>
              </div>
            </div>
          ) : (
            <form onSubmit={initiateReset} className="space-y-4 text-sm">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs space-y-1">
                <p className="font-bold text-sm text-[#1B365D]">{resetStudent.full_name}</p>
                <p><strong>PRN:</strong> <span className="font-mono">{resetStudent.prn}</span> • <strong>Branch:</strong> {resetStudent.branch_code} (Sem {resetStudent.semester})</p>
                <p><strong>Department:</strong> {resetStudent.department}</p>
                <p><strong>Verified Email:</strong> {resetStudent.email}</p>
                <p><strong>Verified Mobile:</strong> +91-{resetStudent.mobile}</p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700">Reset Method</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setResetMode('one_time_link')}
                    className={`rounded-lg border p-3 text-left text-xs ${resetMode === 'one_time_link' ? 'border-[#1B365D] bg-[#1B365D]/5 font-bold text-[#1B365D]' : 'border-slate-200 text-slate-600'}`}
                  >
                    One-Time Reset Link
                    <span className="block font-normal text-[11px] text-slate-500 mt-0.5">Expires in 30m • Auto-invalidated</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetMode('temporary_password')}
                    className={`rounded-lg border p-3 text-left text-xs ${resetMode === 'temporary_password' ? 'border-[#1B365D] bg-[#1B365D]/5 font-bold text-[#1B365D]' : 'border-slate-200 text-slate-600'}`}
                  >
                    Temporary Password
                    <span className="block font-normal text-[11px] text-slate-500 mt-0.5">Forces new password on login</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Delivery Channel</label>
                <select value={deliveryChannel} onChange={(e) => setDeliveryChannel(e.target.value as any)} className="su-input text-xs">
                  <option value="both">Both Verified Email & Mobile</option>
                  <option value="email">Verified University Email ({resetStudent.email})</option>
                  <option value="mobile">Verified Mobile SMS (+91-{resetStudent.mobile})</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Reason / Audit Remark (Optional)</label>
                <input value={resetReason} onChange={(e) => setResetReason(e.target.value)} placeholder="e.g. Student verified ID in HOD office" className="su-input text-xs" />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setResetStudent(null)} className="su-btn-secondary text-xs">Cancel</button>
                <button type="submit" disabled={resetBusy} className="su-btn-primary text-xs">
                  <KeyRound className="w-4 h-4" />
                  {resetBusy ? 'Processing…' : 'Confirm & Initiate Reset'}
                </button>
              </div>
            </form>
          )
        )}
      </Modal>

      {/* View Profile, Mobile OTP Update, Reset Activation & History Modal */}
      <Modal
        open={Boolean(profileStudent)}
        onClose={() => setProfileStudent(null)}
        title={profileStudent?.full_name || 'Student Profile'}
        subtitle={profileStudent ? `${profileStudent.prn} • ${profileStudent.branch_name || profileStudent.branch_code}` : ''}
        maxWidth="max-w-2xl"
      >
        {profileStudent && (
          <div className="space-y-5 text-xs">
            <div className="grid sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4">
              <div><span className="text-slate-500">University Email:</span> <strong className="block text-slate-900">{profileStudent.email}</strong></div>
              <div><span className="text-slate-500">Verified Mobile:</span> <strong className="block font-mono text-slate-900">+91-{profileStudent.mobile}</strong></div>
              <div><span className="text-slate-500">Last Login:</span> <strong className="block text-slate-900">{fmtDate(profileStudent.last_login_at)}</strong></div>
              <div><span className="text-slate-500">Last Password Change:</span> <strong className="block text-slate-900">{fmtDate(profileStudent.last_password_change_at)}</strong></div>
            </div>

            {/* Reset First-Time Activation */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-[#1B365D]">First-Time Account Activation</p>
                  <p className="text-slate-500">Revokes sessions and issues a fresh 24-hour activation/password setup link.</p>
                </div>
                <button onClick={() => resetActivation(profileStudent)} className="su-btn-secondary text-xs py-1.5">
                  <RefreshCw className="w-3.5 h-3.5" /> Reset Activation
                </button>
              </div>
              {activationPreview && (
                <div className="flex gap-2 items-center pt-1">
                  <input readOnly value={activationPreview} className="su-input font-mono text-[11px]" />
                  <button onClick={() => copyText(activationPreview)} className="su-btn-secondary py-1.5 px-2.5"><Copy className="w-3.5 h-3.5" /></button>
                </div>
              )}
            </div>

            {/* Update Verified Mobile via Fresh OTP */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-3">
              <p className="font-bold text-[#1B365D] flex items-center gap-1.5">
                <Smartphone className="w-4 h-4 text-[#D97706]" /> Update Verified Mobile Number (Fresh OTP Verification)
              </p>
              <div className="flex gap-2">
                <input
                  value={newMobile}
                  onChange={(e) => setNewMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="New 10-digit mobile number"
                  className="su-input font-mono flex-1 text-xs"
                />
                <button onClick={requestMobileOtp} className="su-btn-primary text-xs py-2 shrink-0">Send OTP</button>
              </div>
              {otpRequest && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-2">
                  {otpRequest.otp_preview && (
                    <p className="text-amber-900">Simulated SMS OTP preview: <strong className="font-mono text-sm">{otpRequest.otp_preview}</strong></p>
                  )}
                  <div className="flex gap-2">
                    <input
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Enter 6-digit OTP"
                      className="su-input font-mono flex-1 text-xs"
                    />
                    <button onClick={verifyMobileOtp} className="su-btn-accent text-xs py-2 shrink-0">Verify & Update</button>
                  </div>
                </div>
              )}
            </div>

            {/* Password Reset & Audit History */}
            <div className="space-y-2">
              <p className="font-bold text-[#1B365D]">Password Reset & Account Audit History</p>
              <div className="border border-slate-200 rounded-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                {(profileHistory?.auditLogs || []).length === 0 ? (
                  <p className="p-3 text-slate-500">No password resets or security actions recorded for this student yet.</p>
                ) : (
                  profileHistory!.auditLogs.map((l) => (
                    <div key={l.id} className="p-3 space-y-0.5">
                      <div className="flex justify-between gap-2">
                        <strong className="text-slate-900 uppercase text-[11px]">{l.action.replace(/_/g, ' ')}</strong>
                        <span className="text-[10px] text-slate-500">{fmtDate(l.created_at)}</span>
                      </div>
                      <p className="text-slate-600">{l.details}</p>
                      <p className="text-[10px] text-slate-400">Initiated by: {l.initiated_by_name} ({l.initiated_by_email})</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
