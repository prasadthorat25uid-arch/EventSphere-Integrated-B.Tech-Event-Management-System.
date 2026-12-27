import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  Users,
  Award,
  Building2,
  FileSpreadsheet,
  QrCode,
  Trash2,
  KeyRound,
  UserCog,
  MessageSquare,
  Menu,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { Branch, Club, EventItem, Registration, User } from '../types';
import { StatusBadge, ToastContainer, type ToastMessage } from '../components/Ui';
import { AnalyticsPanel } from './admin/AnalyticsPanel';
import { EventsPanel, ClubsAndBranchesPanel } from './admin/EventsAndClubsPanels';
import { ReportsPanel } from './admin/CertificatesPhotosReports';
import { AccountManagementPanel } from './admin/AccountManagementPanel';
import { PostEventPanel } from './admin/PostEventPanel';
import { CoordinatorsPanel } from './admin/CoordinatorsPanel';
import { ExperiencesPanel } from './admin/ExperiencesPanel';

type AdminTab =
  | 'analytics'
  | 'events'
  | 'post_event'
  | 'registrations'
  | 'experiences'
  | 'coordinators'
  | 'accounts'
  | 'clubs'
  | 'reports';

export const AdminDashboard: React.FC = () => {
  const { meta, user, refreshMeta } = useAuth();
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [analytics, setAnalytics] = useState<any>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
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
      const [an, ev, us, rg, cl, br] = await Promise.all([
        api('/api/admin/analytics'),
        api<{ events: EventItem[] }>('/api/events?status=all'),
        api<{ users: User[] }>('/api/admin/users'),
        api<{ registrations: Registration[] }>('/api/admin/registrations'),
        api<{ clubs: Club[] }>('/api/admin/clubs'),
        api<{ branches: Branch[] }>('/api/admin/branches'),
      ]);
      setAnalytics(an);
      setEvents(ev.events);
      setUsers(us.users);
      setRegistrations(rg.registrations);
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

  const isHodSuperAdmin = user?.email?.toLowerCase() === 'hodibtech@sanjivani.edu.in';

  const navItems: { key: AdminTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { key: 'analytics', label: 'Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'events', label: 'Events', icon: <CalendarDays className="w-4 h-4" />, badge: events.length },
    { key: 'post_event', label: 'Post-Event & Certs', icon: <Award className="w-4 h-4" />, badge: analytics?.kpis?.pendingCertificateUploads || undefined },
    { key: 'registrations', label: 'Registrations', icon: <Users className="w-4 h-4" /> },
    { key: 'experiences', label: 'Feedback & Photos', icon: <MessageSquare className="w-4 h-4" /> },
    { key: 'coordinators', label: 'Coordinators', icon: <UserCog className="w-4 h-4" /> },
    ...(isHodSuperAdmin
      ? [{ key: 'accounts' as AdminTab, label: 'HOD Security', icon: <KeyRound className="w-4 h-4" /> }]
      : []),
    { key: 'clubs', label: 'Clubs & Branches', icon: <Building2 className="w-4 h-4" /> },
    { key: 'reports', label: 'Reports & CSV', icon: <FileSpreadsheet className="w-4 h-4" /> },
  ];

  const selectTab = (k: AdminTab) => {
    setTab(k);
    setSidebarOpen(false);
  };

  const filteredRegs = registrations.filter(
    (r) =>
      !regSearch.trim() ||
      (r.student_name || '').toLowerCase().includes(regSearch.toLowerCase()) ||
      (r.prn || '').toLowerCase().includes(regSearch.toLowerCase()) ||
      (r.event_title || '').toLowerCase().includes(regSearch.toLowerCase())
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Mobile Sidebar Toggle */}
        <div className="lg:hidden w-full flex items-center justify-between su-card p-3.5 no-print">
          <span className="font-bold text-sm text-[#1B365D]">
            {navItems.find((n) => n.key === tab)?.label}
          </span>
          <button onClick={() => setSidebarOpen((v) => !v)} className="su-btn-secondary text-xs py-1.5 px-3">
            {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />} Menu
          </button>
        </div>

        {/* Responsive Sidebar */}
        <aside className={`${sidebarOpen ? 'block' : 'hidden'} lg:block w-full lg:w-60 shrink-0 su-card p-3 space-y-1 no-print lg:sticky lg:top-24`}>
          <p className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            HOD Admin Console
          </p>
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={() => selectTab(item.key)}
              className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors ${
                tab === item.key
                  ? 'bg-[#1B365D] text-white shadow-xs'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                {item.icon}
                {item.label}
              </span>
              {item.badge ? (
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === item.key ? 'bg-amber-400 text-[#102442]' : 'bg-amber-100 text-amber-800'}`}>
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
          <div className="pt-2 mt-2 border-t border-slate-100">
            <Link to="/coordinator" className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-bold text-[#D97706] hover:bg-amber-50">
              <QrCode className="w-4 h-4" /> Open Camera QR Desk
            </Link>
          </div>
        </aside>

        {/* Main Content */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          <div className="su-card p-5 border-t-4 border-t-[#1B365D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#D97706]">
                Sanjivani University • Integrated B.Tech • SIBSA
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#1B365D]">
                {navItems.find((n) => n.key === tab)?.label}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Signed in as <strong>{user?.full_name}</strong> ({user?.email})
              </p>
            </div>
            <Link to="/coordinator" className="su-btn-accent text-xs py-2 shrink-0 no-print">
              <QrCode className="w-4 h-4" /> Camera QR Attendance
            </Link>
          </div>

          {loading ? (
            <div className="su-card h-80 animate-pulse bg-slate-200/70" />
          ) : (
            <>
              {tab === 'analytics' && <AnalyticsPanel analytics={analytics} onJump={(k) => setTab(k as AdminTab)} />}
              {tab === 'events' && (
                <EventsPanel events={events} categories={meta?.categories || []} branches={branches} clubs={clubs} users={users} onRefresh={loadAll} toast={toast} />
              )}
              {tab === 'post_event' && (
                <PostEventPanel events={events} onRefreshEvents={loadAll} toast={toast} />
              )}
              {tab === 'experiences' && <ExperiencesPanel toast={toast} />}
              {tab === 'coordinators' && <CoordinatorsPanel events={events} toast={toast} />}
              {tab === 'accounts' && isHodSuperAdmin && <AccountManagementPanel branches={branches} toast={toast} />}
              {tab === 'clubs' && <ClubsAndBranchesPanel clubs={clubs} branches={branches} onRefresh={loadAll} toast={toast} />}
              {tab === 'reports' && (
                <ReportsPanel branches={branches} categories={meta?.categories || []} academicYears={meta?.academicYears || ['2025-26', '2026-27']} events={events} toast={toast} />
              )}
              {tab === 'registrations' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-base font-bold text-[#1B365D]">Event Registrations ({filteredRegs.length})</h2>
                    <input value={regSearch} onChange={(e) => setRegSearch(e.target.value)} placeholder="Search student, PRN, or event…" className="su-input w-full sm:w-72 text-xs" />
                  </div>
                  <div className="su-card overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 font-bold uppercase text-slate-500 border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Student / PRN</th>
                          <th className="px-4 py-3">Branch / Sem</th>
                          <th className="px-4 py-3">Event</th>
                          <th className="px-4 py-3">Attendance</th>
                          <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredRegs.slice(0, 80).map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5"><strong>{r.student_name}</strong><span className="block font-mono text-slate-500">{r.prn}</span></td>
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
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
