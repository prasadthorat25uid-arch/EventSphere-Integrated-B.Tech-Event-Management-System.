import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  Users,
  Image as ImageIcon,
  Award,
  Building2,
  FileSpreadsheet,
  QrCode,
  Trash2,
  KeyRound,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { Branch, Certificate, Club, EventItem, ParticipationPhoto, Registration, User } from '../types';
import { StatusBadge, ToastContainer, type ToastMessage } from '../components/Ui';
import { AnalyticsPanel } from './admin/AnalyticsPanel';
import { EventsPanel, ClubsAndBranchesPanel } from './admin/EventsAndClubsPanels';
import { PhotosApprovalPanel, CertificatesPanel, ReportsPanel } from './admin/CertificatesPhotosReports';
import { AccountManagementPanel } from './admin/AccountManagementPanel';
import { CertificateDesignStudio } from './admin/CertificateDesignStudio';

type AdminTab = 'analytics' | 'accounts' | 'studio' | 'events' | 'registrations' | 'photos' | 'certificates' | 'clubs' | 'reports';

export const AdminDashboard: React.FC = () => {
  const { meta, user, refreshMeta } = useAuth();
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [analytics, setAnalytics] = useState<any>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [photos, setPhotos] = useState<ParticipationPhoto[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [regSearch, setRegSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [an, ev, us, rg, ph, ct, cl, br] = await Promise.all([
        api('/api/admin/analytics'),
        api<{ events: EventItem[] }>('/api/events?status=all'),
        api<{ users: User[] }>('/api/admin/users'),
        api<{ registrations: Registration[] }>('/api/admin/registrations'),
        api<{ photos: ParticipationPhoto[] }>('/api/admin/photos'),
        api<{ certificates: Certificate[] }>('/api/admin/certificates'),
        api<{ clubs: Club[] }>('/api/admin/clubs'),
        api<{ branches: Branch[] }>('/api/admin/branches'),
      ]);
      setAnalytics(an);
      setEvents(ev.events);
      setUsers(us.users);
      setRegistrations(rg.registrations);
      setPhotos(ph.photos);
      setCertificates(ct.certificates);
      setClubs(cl.clubs);
      setBranches(br.branches);
      await refreshMeta();
    } catch (e: any) {
      toast('error', e.message || 'Failed to load admin portal data.');
    } finally {
      setLoading(false);
    }
  }, [refreshMeta, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const cancelRegistration = async (id: number) => {
    if (!window.confirm('Cancel this student registration?')) return;
    await api(`/api/admin/registrations/${id}`, { method: 'DELETE' });
    toast('success', 'Registration cancelled.');
    await loadAll();
  };

  const updateUserRole = async (id: number, role: string) => {
    await api(`/api/admin/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
    toast('success', 'User role updated.');
    await loadAll();
  };

  const isHodSuperAdmin = user?.email?.toLowerCase() === 'hodibtech@sanjivani.edu.in';

  const navTabs: { key: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'analytics', label: 'Analytics', icon: <BarChart3 className="w-4 h-4" /> },
    ...(isHodSuperAdmin
      ? [{ key: 'accounts' as AdminTab, label: 'Accounts', icon: <KeyRound className="w-4 h-4" /> }]
      : []),
    { key: 'studio', label: 'Cert Studio', icon: <Sparkles className="w-4 h-4" /> },
    { key: 'events', label: 'Events', icon: <CalendarDays className="w-4 h-4" />, badge: events.length },
    { key: 'registrations', label: 'Registrations', icon: <Users className="w-4 h-4" /> },
    { key: 'photos', label: 'Photos', icon: <ImageIcon className="w-4 h-4" />, badge: analytics?.kpis?.pendingPhotos || undefined },
    { key: 'certificates', label: 'Certificates', icon: <Award className="w-4 h-4" />, badge: analytics?.kpis?.pendingCertificates || undefined },
    { key: 'clubs', label: 'Clubs & Branches', icon: <Building2 className="w-4 h-4" /> },
    { key: 'reports', label: 'Reports', icon: <FileSpreadsheet className="w-4 h-4" /> },
  ];

  const filteredRegs = registrations.filter(
    (r) =>
      !regSearch.trim() ||
      (r.student_name || '').toLowerCase().includes(regSearch.toLowerCase()) ||
      (r.prn || '').toLowerCase().includes(regSearch.toLowerCase()) ||
      (r.event_title || '').toLowerCase().includes(regSearch.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      {/* Admin Header */}
      <div className="su-card p-6 border-t-4 border-t-[#1B365D] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#D97706]">
            Faculty & Department Administration • Sanjivani University
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-[#1B365D]">
            Integrated B.Tech EventSphere Admin Console
          </h1>
          <p className="text-xs text-slate-600 mt-1">
            Signed in as <strong>{user?.full_name}</strong> ({user?.designation || 'Faculty Admin'})
          </p>
        </div>
        <Link to="/coordinator" className="su-btn-accent text-xs py-2.5 shrink-0">
          <QrCode className="w-4 h-4" />
          Open QR Attendance Desk
        </Link>
      </div>

      {/* Navigation Tabs */}
      <div className="border-b border-slate-200 overflow-x-auto no-print">
        <nav className="flex flex-wrap gap-1">
          {navTabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-2.5 text-xs lg:text-[13px] font-semibold border-b-2 transition-colors whitespace-nowrap ${
                tab === t.key
                  ? 'border-[#1B365D] text-[#1B365D]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.icon}
              {t.label}
              {t.badge ? (
                <span className="ml-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[11px] font-bold">
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
        </nav>
      </div>

      {loading ? (
        <div className="su-card h-80 animate-pulse bg-slate-200/70" />
      ) : (
        <>
          {tab === 'analytics' && <AnalyticsPanel analytics={analytics} onJump={(k) => setTab(k as AdminTab)} />}

          {tab === 'accounts' && isHodSuperAdmin && (
            <AccountManagementPanel branches={branches} toast={toast} />
          )}

          {tab === 'studio' && (
            <CertificateDesignStudio events={events} onRefreshEvents={loadAll} toast={toast} />
          )}

          {tab === 'events' && (
            <EventsPanel
              events={events}
              categories={meta?.categories || []}
              branches={branches}
              clubs={clubs}
              users={users}
              onRefresh={loadAll}
              toast={toast}
            />
          )}

          {tab === 'registrations' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold text-[#1B365D]">Event Registrations ({filteredRegs.length})</h2>
                  <input
                    value={regSearch}
                    onChange={(e) => setRegSearch(e.target.value)}
                    placeholder="Filter by student, PRN, or event…"
                    className="su-input w-full sm:w-72 text-xs"
                  />
                </div>
                <div className="su-card overflow-x-auto max-h-96">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 font-bold uppercase text-slate-500 border-b border-slate-200 sticky top-0">
                      <tr>
                        <th className="px-4 py-3">Student / PRN</th>
                        <th className="px-4 py-3">Branch / Sem</th>
                        <th className="px-4 py-3">Event</th>
                        <th className="px-4 py-3">Attendance</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredRegs.slice(0, 60).map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5"><strong>{r.student_name}</strong> <span className="block font-mono text-slate-500">{r.prn}</span></td>
                          <td className="px-4 py-2.5">{r.branch_code} • Sem {r.semester}</td>
                          <td className="px-4 py-2.5 font-medium text-slate-800">{r.event_title}</td>
                          <td className="px-4 py-2.5"><StatusBadge status={r.attendance_status} /></td>
                          <td className="px-4 py-2.5 text-right">
                            <button onClick={() => cancelRegistration(r.id)} className="text-rose-700 hover:bg-rose-50 p-1 rounded" title="Remove registration">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-3">
                <h2 className="text-lg font-bold text-[#1B365D]">Registered Users & Role Management ({users.length})</h2>
                <div className="su-card overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 font-bold uppercase text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="px-4 py-3">Name & Email</th>
                        <th className="px-4 py-3">PRN</th>
                        <th className="px-4 py-3">Branch / Sem</th>
                        <th className="px-4 py-3">Regs / Certs</th>
                        <th className="px-4 py-3 text-right">Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-2.5"><strong>{u.full_name}</strong><span className="block text-slate-500">{u.email}</span></td>
                          <td className="px-4 py-2.5 font-mono">{u.prn}</td>
                          <td className="px-4 py-2.5">{u.branch_code || '—'} {u.semester > 0 ? `• Sem ${u.semester}` : ''}</td>
                          <td className="px-4 py-2.5">{u.registrations_count || 0} / {u.certificates_count || 0}</td>
                          <td className="px-4 py-2.5 text-right">
                            <select
                              value={u.role}
                              onChange={(e) => updateUserRole(u.id, e.target.value)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold"
                            >
                              <option value="student">Student</option>
                              <option value="coordinator">Coordinator</option>
                              <option value="admin">Faculty Admin</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'photos' && <PhotosApprovalPanel photos={photos} onRefresh={loadAll} toast={toast} />}

          {tab === 'certificates' && (
            <CertificatesPanel
              certificates={certificates}
              events={events}
              registrations={registrations}
              onRefresh={loadAll}
              toast={toast}
            />
          )}

          {tab === 'clubs' && <ClubsAndBranchesPanel clubs={clubs} branches={branches} onRefresh={loadAll} toast={toast} />}

          {tab === 'reports' && (
            <ReportsPanel
              branches={branches}
              categories={meta?.categories || []}
              academicYears={meta?.academicYears || ['2025-26', '2026-27']}
              toast={toast}
            />
          )}
        </>
      )}
    </div>
  );
};
