import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  Users,
  Award,
  Building2,
  FileSpreadsheet,
  QrCode,
  KeyRound,
  UserCog,
  MessageSquare,
  Bell,
  Menu,
  X,
  FileBadge,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { Branch, Club, EventItem, User } from '../types';
import { ToastContainer, type ToastMessage } from '../components/Ui';
import { AnalyticsPanel } from './admin/AnalyticsPanel';
import { EventsPanel, ClubsAndBranchesPanel } from './admin/EventsAndClubsPanels';
import { ReportsPanel } from './admin/CertificatesPhotosReports';
import { AccountManagementPanel } from './admin/AccountManagementPanel';
import { PostEventPanel } from './admin/PostEventPanel';
import { CoordinatorsPanel } from './admin/CoordinatorsPanel';
import { ExperiencesPanel } from './admin/ExperiencesPanel';
import { RegistrationApprovalPanel } from './admin/RegistrationApprovalPanel';
import { SmsSettingsPanel } from './admin/SmsSettingsPanel';
import { CertificateDesignStudio } from './admin/CertificateDesignStudio';
import { ManualCertificatesPanel } from './admin/ManualCertificatesPanel';
import { HomeScreenCmsPanel } from './admin/HomeScreenCmsPanel';
import { CoordinatorPortal } from './CoordinatorPortal';

export type AdminTab =
  | 'analytics'
  | 'home'
  | 'events'
  | 'registrations'
  | 'attendance'
  | 'post_event'
  | 'certificates'
  | 'experiences'
  | 'coordinators'
  | 'notifications'
  | 'accounts'
  | 'clubs'
  | 'reports';

const TAB_ROUTES: Partial<Record<AdminTab, string>> = {
  analytics: '/admin',
  home: '/admin/home',
  events: '/admin/events',
  registrations: '/admin/registrations',
  attendance: '/admin/attendance',
  post_event: '/admin/feedback',
  certificates: '/admin/certificates',
  notifications: '/admin/notifications',
  accounts: '/admin/settings',
};

export const AdminDashboard: React.FC<{ initialTab?: AdminTab }> = ({ initialTab = 'analytics' }) => {
  const { meta, user, refreshMeta } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [analytics, setAnalytics] = useState<any>(null);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [loading, setLoading] = useState(true);
  const [certMode, setCertMode] = useState<'manual' | 'studio'>('manual');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const toast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const isAdmin = user?.role === 'admin';
  const isHodSuperAdmin = isAdmin && user?.email?.toLowerCase() === 'hodibtech@sanjivani.edu.in';

  const loadAll = useCallback(async () => {
    try {
      const ev = await api<{ events: EventItem[] }>('/api/events?status=all');
      setEvents(ev.events);
      if (isAdmin) {
        const [anRes, usRes, clRes, brRes] = await Promise.allSettled([
          api('/api/admin/analytics'),
          api<{ users: User[] }>('/api/admin/users'),
          api<{ clubs: Club[] }>('/api/admin/clubs'),
          api<{ branches: Branch[] }>('/api/admin/branches'),
        ]);
        if (anRes.status === 'fulfilled') setAnalytics(anRes.value);
        if (usRes.status === 'fulfilled') setUsers(usRes.value.users);
        if (clRes.status === 'fulfilled') setClubs(clRes.value.clubs);
        if (brRes.status === 'fulfilled') setBranches(brRes.value.branches);
      }
      await refreshMeta();
    } catch (e: any) {
      toast('error', e.message || 'Failed to load portal data.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, refreshMeta, toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const allNavItems: { key: AdminTab; label: string; icon: React.ReactNode; badge?: number; adminOnly?: boolean; hodOnly?: boolean }[] = [
    { key: 'analytics', label: 'Dashboard', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'home', label: 'Home & Posters', icon: <Building2 className="w-4 h-4" />, adminOnly: true },
    { key: 'events', label: 'Events', icon: <CalendarDays className="w-4 h-4" />, badge: events.length },
    { key: 'registrations', label: 'Registrations', icon: <Users className="w-4 h-4" /> },
    { key: 'attendance', label: 'Attendance (QR)', icon: <QrCode className="w-4 h-4" /> },
    { key: 'post_event', label: 'Feedback Review', icon: <Award className="w-4 h-4" />, badge: analytics?.kpis?.pendingFeedback || undefined },
    { key: 'certificates', label: 'Certificates Studio', icon: <FileBadge className="w-4 h-4" />, adminOnly: true },
    { key: 'experiences', label: 'Photos & Legacy FB', icon: <MessageSquare className="w-4 h-4" />, adminOnly: true },
    { key: 'coordinators', label: 'Coordinators', icon: <UserCog className="w-4 h-4" />, adminOnly: true },
    { key: 'notifications', label: 'SMS Settings & Logs', icon: <Bell className="w-4 h-4" />, hodOnly: true },
    { key: 'accounts', label: 'Admin Security', icon: <KeyRound className="w-4 h-4" />, hodOnly: true },
    { key: 'clubs', label: 'Clubs & Branches', icon: <Building2 className="w-4 h-4" />, adminOnly: true },
    { key: 'reports', label: 'Reports & CSV', icon: <FileSpreadsheet className="w-4 h-4" />, adminOnly: true },
  ];
  const navItems = allNavItems.filter((item) => (!item.adminOnly || isAdmin) && (!item.hodOnly || isHodSuperAdmin));

  const selectTab = (k: AdminTab) => {
    setSidebarOpen(false);
    const route = TAB_ROUTES[k];
    if (route) navigate(route);
    else setTab(k);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <div className="lg:hidden w-full flex items-center justify-between su-card p-3.5 no-print">
          <span className="font-bold text-sm text-[#1B365D]">
            {navItems.find((n) => n.key === tab)?.label || 'Console'}
          </span>
          <button onClick={() => setSidebarOpen((v) => !v)} className="su-btn-secondary text-xs py-1.5 px-3">
            {sidebarOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />} Menu
          </button>
        </div>

        <aside className={`${sidebarOpen ? 'block' : 'hidden'} lg:block w-full lg:w-60 shrink-0 su-card p-3 space-y-1 no-print lg:sticky lg:top-24`}>
          <p className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            {isAdmin ? 'HOD Admin Console' : 'Coordinator Console'}
          </p>
          {navItems.map((item) => {
            const cls = `w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors ${
              tab === item.key ? 'bg-[#1B365D] text-white shadow-xs' : 'text-slate-700 hover:bg-slate-100'
            }`;
            const inner = (
              <>
                <span className="flex items-center gap-2.5">{item.icon}{item.label}</span>
                {item.badge ? (
                  <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${tab === item.key ? 'bg-amber-400 text-[#102442]' : 'bg-amber-100 text-amber-800'}`}>
                    {item.badge}
                  </span>
                ) : null}
              </>
            );
            const route = TAB_ROUTES[item.key];
            return route ? (
              <Link key={item.key} to={route} onClick={() => setSidebarOpen(false)} className={cls}>
                {inner}
              </Link>
            ) : (
              <button key={item.key} onClick={() => selectTab(item.key)} className={cls}>
                {inner}
              </button>
            );
          })}
        </aside>

        <div className="flex-1 min-w-0 w-full space-y-6">
          <div className="su-card p-5 border-t-4 border-t-[#1B365D] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-[#D97706]">
                Sanjivani University • Integrated B.Tech • SIBSA
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#1B365D]">
                {navItems.find((n) => n.key === tab)?.label || 'Dashboard'}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Signed in as <strong>{user?.full_name}</strong> ({user?.email}) • Role: <strong className="uppercase">{user?.role}</strong>
              </p>
            </div>
            <Link to="/admin/attendance" className="su-btn-accent text-xs py-2 shrink-0 no-print">
              <QrCode className="w-4 h-4" /> Camera QR Attendance
            </Link>
          </div>

          {loading ? (
            <div className="su-card h-80 animate-pulse bg-slate-200/70" />
          ) : (
            <>
              {tab === 'analytics' && isAdmin && <AnalyticsPanel analytics={analytics} onJump={(k) => selectTab(k as AdminTab)} />}
              {tab === 'home' && isAdmin && <HomeScreenCmsPanel events={events} toast={toast} />}
              {tab === 'analytics' && !isAdmin && (
                <div className="su-card p-6 text-sm text-slate-700">
                  Welcome, <strong>{user?.full_name}</strong>. Use the sidebar to manage registrations, attendance, and feedback for your assigned events.
                </div>
              )}
              {tab === 'events' && (
                <EventsPanel events={events} categories={meta?.categories || []} branches={branches} clubs={clubs} users={users} onRefresh={loadAll} toast={toast} />
              )}
              {tab === 'registrations' && <RegistrationApprovalPanel events={events} toast={toast} />}
              {tab === 'attendance' && <CoordinatorPortal />}
              {tab === 'post_event' && <PostEventPanel events={events} onRefreshEvents={loadAll} toast={toast} />}
              {tab === 'certificates' && isAdmin && (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => setCertMode('manual')} className={certMode === 'manual' ? 'su-btn-primary text-xs' : 'su-btn-secondary text-xs'}>
                      Manual Certificate Management (PDF + WhatsApp)
                    </button>
                    <button onClick={() => setCertMode('studio')} className={certMode === 'studio' ? 'su-btn-primary text-xs' : 'su-btn-secondary text-xs'}>
                      Certificate Design Studio
                    </button>
                  </div>
                  {certMode === 'manual' ? (
                    <ManualCertificatesPanel events={events} toast={toast} />
                  ) : (
                    <CertificateDesignStudio events={events} onRefreshEvents={loadAll} toast={toast} />
                  )}
                </div>
              )}
              {tab === 'experiences' && isAdmin && <ExperiencesPanel toast={toast} />}
              {tab === 'coordinators' && isAdmin && <CoordinatorsPanel events={events} toast={toast} />}
              {tab === 'notifications' && isHodSuperAdmin && <SmsSettingsPanel toast={toast} />}
              {tab === 'accounts' && isHodSuperAdmin && <AccountManagementPanel branches={branches} toast={toast} />}
              {tab === 'clubs' && isAdmin && <ClubsAndBranchesPanel clubs={clubs} branches={branches} onRefresh={loadAll} toast={toast} />}
              {tab === 'reports' && isAdmin && (
                <ReportsPanel branches={branches} categories={meta?.categories || []} academicYears={meta?.academicYears || ['2025-26', '2026-27']} events={events} toast={toast} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
