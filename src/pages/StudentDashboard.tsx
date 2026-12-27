import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Camera,
  QrCode,
  CalendarDays,
  CheckCircle2,
  Clock,
  Award,
  Image as ImageIcon,
  Upload,
  MapPin,
  ArrowRight,
  UserCheck,
  Hourglass,
  ExternalLink,
  Bell,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { Certificate, EventItem, ParticipationPhoto, Registration, SecurityNotification, User } from '../types';
import { StatCard, StatusBadge, EmptyState, Modal, ToastContainer, type ToastMessage } from '../components/Ui';
import { QrPassModal } from '../components/QrPassModal';
import { CertificateModal } from '../components/CertificateModal';

interface StudentDashboardData {
  student: User;
  summary: {
    registeredCount: number;
    upcomingRegisteredCount: number;
    attendedCount: number;
    photosCount: number;
    approvedCertCount: number;
    pendingCertCount: number;
  };
  registrations: Registration[];
  upcomingEvents: EventItem[];
  attendanceHistory: Registration[];
  photos: ParticipationPhoto[];
  approvedCertificates: Certificate[];
  pendingCertificates: Certificate[];
  coordinatedEvents: { id: number; title: string; event_date: string; venue: string; status: string; assigned_role: string }[];
}

type TabKey = 'overview' | 'registered' | 'upcoming' | 'attendance' | 'photos' | 'certificates';

export const StudentDashboard: React.FC = () => {
  const { refreshUser } = useAuth();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabKey>('overview');
  const [qrReg, setQrReg] = useState<Registration | null>(null);
  const [selectedCert, setSelectedCert] = useState<Certificate | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [photoEventId, setPhotoEventId] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busyEventId, setBusyEventId] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<SecurityNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const profileInputRef = useRef<HTMLInputElement>(null);

  const toast = (type: ToastMessage['type'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const load = useCallback(async () => {
    try {
      const [res, notif] = await Promise.all([
        api<StudentDashboardData>('/api/student/dashboard'),
        api<{ notifications: SecurityNotification[]; unreadCount: number }>('/api/notifications'),
      ]);
      setData(res);
      setNotifications(notif.notifications);
      setUnreadCount(notif.unreadCount);
      if (res.registrations.length > 0 && !photoEventId) {
        setPhotoEventId(String(res.registrations[0].event_id));
      }
    } catch (e: any) {
      toast('error', e.message || 'Failed to load student dashboard.');
    } finally {
      setLoading(false);
    }
  }, [photoEventId]);

  const markNotificationsRead = async () => {
    await api('/api/notifications/read-all', { method: 'POST' });
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  };

  useEffect(() => {
    load();
  }, [load]);

  const handleProfilePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('photo', file);
    try {
      await api('/api/auth/profile-photo', { method: 'POST', body: formData });
      await Promise.all([load(), refreshUser()]);
      toast('success', 'Profile photograph updated successfully.');
    } catch (err: any) {
      toast('error', err.message || 'Could not upload profile photo.');
    }
  };

  const handleQuickRegister = async (ev: EventItem) => {
    setBusyEventId(ev.id);
    try {
      const res = await api<{ registration: Registration }>(`/api/events/${ev.id}/register`, {
        method: 'POST',
      });
      toast('success', `Registered for "${ev.title}"! Opening your QR entry pass.`);
      await load();
      setQrReg({
        ...res.registration,
        event_title: ev.title,
        category: ev.category,
        venue: ev.venue,
        event_date: ev.event_date,
        start_time: ev.start_time,
        end_time: ev.end_time,
      });
    } catch (err: any) {
      toast('error', err.message || 'Registration failed.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleRequestCert = async (eventId: number) => {
    try {
      await api('/api/student/certificates/request', {
        method: 'POST',
        body: JSON.stringify({ event_id: eventId }),
      });
      toast('success', 'Certificate approval request submitted to Integrated B.Tech faculty.');
      await load();
    } catch (err: any) {
      toast('error', err.message || 'Could not request certificate.');
    }
  };

  const handleUploadPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoFile || !photoEventId) {
      toast('error', 'Select an event and photograph file.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('event_id', photoEventId);
      fd.append('caption', photoCaption);
      fd.append('photo', photoFile);
      await api('/api/student/photos', { method: 'POST', body: fd });
      toast('success', 'Participation photograph uploaded and submitted for faculty approval.');
      setUploadOpen(false);
      setPhotoCaption('');
      setPhotoFile(null);
      await load();
      setTab('photos');
    } catch (err: any) {
      toast('error', err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-4">
        <div className="su-card h-40 animate-pulse bg-slate-200/70" />
        <div className="grid sm:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="su-card h-28 animate-pulse bg-slate-200/70" />
          ))}
        </div>
      </div>
    );
  }

  if (!data) return null;
  const { student, summary } = data;
  const existingCertEventIds = new Set([
    ...data.approvedCertificates.map((c) => c.event_id),
    ...data.pendingCertificates.map((c) => c.event_id),
  ]);

  const tabs: { key: TabKey; label: string; count?: number }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'registered', label: 'Registered & QR Passes', count: data.registrations.length },
    { key: 'upcoming', label: 'Upcoming Events', count: data.upcomingEvents.length },
    { key: 'attendance', label: 'Attendance History', count: data.attendanceHistory.length },
    { key: 'photos', label: 'Participation Photos', count: data.photos.length },
    {
      key: 'certificates',
      label: 'Certificates',
      count: data.approvedCertificates.length + data.pendingCertificates.length,
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      {/* Student Identity Profile Card */}
      <section className="su-card overflow-hidden">
        <div className="h-2 bg-gradient-to-r from-[#1B365D] via-[#2B4C7E] to-[#D97706]" />
        <div className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="relative group shrink-0">
              {student.photo_url ? (
                <img
                  src={student.photo_url}
                  alt={student.full_name}
                  className="w-24 h-24 rounded-2xl object-cover border-2 border-[#1B365D]/20 shadow-xs"
                />
              ) : (
                <div className="w-24 h-24 rounded-2xl bg-[#1B365D] text-white flex items-center justify-center text-3xl font-extrabold shadow-xs">
                  {student.full_name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()}
                </div>
              )}
              <button
                onClick={() => profileInputRef.current?.click()}
                className="absolute -bottom-2 -right-2 rounded-full bg-[#D97706] hover:bg-[#B45309] text-white p-2 shadow-md transition-colors"
                title="Upload profile photograph"
                aria-label="Upload profile photograph"
              >
                <Camera className="w-4 h-4" />
              </button>
              <input
                ref={profileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleProfilePhotoChange}
                className="hidden"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-extrabold text-[#1B365D]">{student.full_name}</h1>
                <span className="rounded-md bg-[#1B365D]/10 px-2.5 py-0.5 font-mono text-xs font-bold text-[#1B365D]">
                  PRN: {student.prn}
                </span>
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {student.programme} • {student.branch_name || student.branch_code}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span><strong>Department:</strong> {student.department}</span>
                <span><strong>Semester:</strong> {student.semester > 0 ? `Semester ${student.semester}` : 'Faculty'}</span>
                <span><strong>Academic Year:</strong> {student.academic_year}</span>
              </div>
              <p className="text-xs text-slate-500">{student.email} • {student.mobile}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {data.coordinatedEvents.length > 0 && (
              <Link to="/coordinator" className="su-btn-accent text-xs py-2.5">
                <UserCheck className="w-4 h-4" />
                Coordinator Desk ({data.coordinatedEvents.length})
              </Link>
            )}
            <button
              onClick={() => setUploadOpen(true)}
              disabled={data.registrations.length === 0}
              className="su-btn-secondary text-xs py-2.5"
            >
              <Upload className="w-4 h-4" />
              Upload Event Photo
            </button>
            <Link to="/events" className="su-btn-primary text-xs py-2.5">
              Browse Events
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* Security Notifications Banner */}
      {notifications.length > 0 && (
        <div className="su-card p-4 border-l-4 border-l-[#D97706]">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#1B365D] flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-[#D97706]" />
              Account Security Alerts {unreadCount > 0 && <span className="rounded-full bg-rose-600 text-white px-2 py-0.5 text-[10px]">{unreadCount} new</span>}
            </p>
            {unreadCount > 0 && (
              <button onClick={markNotificationsRead} className="text-[11px] font-semibold text-[#1B365D] hover:underline">
                Mark all read
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-28 overflow-y-auto">
            {notifications.slice(0, 3).map((n) => (
              <div key={n.id} className={`rounded-lg px-3 py-2 text-xs ${n.is_read ? 'bg-slate-50 text-slate-600' : 'bg-amber-50 text-amber-950 font-medium border border-amber-200'}`}>
                <span className="font-bold">{n.title}:</span> {n.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Registered Events"
          value={summary.registeredCount}
          sublabel={`${summary.upcomingRegisteredCount} upcoming passes ready`}
          icon={<CalendarDays className="w-5 h-5" />}
          accent="navy"
        />
        <StatCard
          label="Verified Attendance"
          value={summary.attendedCount}
          sublabel="Marked Present via QR / Faculty"
          icon={<CheckCircle2 className="w-5 h-5" />}
          accent="emerald"
        />
        <StatCard
          label="Approved Certificates"
          value={summary.approvedCertCount}
          sublabel="Verified & downloadable"
          icon={<Award className="w-5 h-5" />}
          accent="gold"
        />
        <StatCard
          label="Pending Approvals"
          value={summary.pendingCertCount}
          sublabel={`${summary.photosCount} participation photo(s)`}
          icon={<Hourglass className="w-5 h-5" />}
          accent="indigo"
        />
      </div>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="flex flex-wrap gap-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-3 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap ${
                tab === t.key
                  ? 'border-[#1B365D] text-[#1B365D]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
              {t.count !== undefined && (
                <span className="ml-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {t.count}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="su-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1B365D]">Upcoming QR Entry Passes</h2>
              <button onClick={() => setTab('registered')} className="text-xs font-semibold text-[#D97706] hover:underline">
                View All →
              </button>
            </div>
            {data.registrations.filter((r) => r.event_status === 'published').length === 0 ? (
              <p className="text-sm text-slate-500 py-4">No upcoming registrations yet. Explore upcoming department events!</p>
            ) : (
              <div className="space-y-3">
                {data.registrations
                  .filter((r) => r.event_status === 'published')
                  .slice(0, 4)
                  .map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase text-[#D97706]">{r.category}</p>
                        <p className="text-sm font-bold text-slate-900 truncate">{r.event_title}</p>
                        <p className="text-xs text-slate-500">{r.event_date} • {r.start_time} • {r.venue}</p>
                      </div>
                      <button onClick={() => setQrReg(r)} className="su-btn-primary text-xs py-2 px-3 shrink-0">
                        <QrCode className="w-4 h-4" />
                        QR Pass
                      </button>
                    </div>
                  ))}
              </div>
            )}
          </div>

          <div className="su-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1B365D]">Certificates Summary</h2>
              <button onClick={() => setTab('certificates')} className="text-xs font-semibold text-[#D97706] hover:underline">
                Manage →
              </button>
            </div>
            <div className="space-y-2.5">
              {data.approvedCertificates.slice(0, 2).map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusBadge status="approved" />
                      <span className="font-mono text-[11px] text-slate-500 truncate">{c.certificate_code}</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 truncate mt-1">{c.event_title}</p>
                  </div>
                  <button
                    onClick={() => setSelectedCert({ ...c, student_name: student.full_name, prn: student.prn, branch_name: student.branch_name || undefined, semester: student.semester, academic_year: student.academic_year })}
                    className="su-btn-secondary text-xs py-1.5 px-3 shrink-0"
                  >
                    View
                  </button>
                </div>
              ))}
              {data.pendingCertificates.slice(0, 2).map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                  <div className="min-w-0">
                    <StatusBadge status="pending" label="Pending Approval" />
                    <p className="text-sm font-bold text-slate-900 truncate mt-1">{c.event_title}</p>
                  </div>
                  <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                </div>
              ))}
              {data.approvedCertificates.length === 0 && data.pendingCertificates.length === 0 && (
                <p className="text-sm text-slate-500 py-4">Attend events to unlock verified Integrated B.Tech certificates.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REGISTERED EVENTS & QR PASSES */}
      {tab === 'registered' && (
        data.registrations.length === 0 ? (
          <EmptyState
            icon={<QrCode className="w-8 h-8" />}
            title="No registered events yet"
            description="Browse the EventSphere catalog and register for upcoming events to receive instant QR entry passes."
            action={<button onClick={() => setTab('upcoming')} className="su-btn-primary text-xs">Explore Upcoming Events</button>}
          />
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {data.registrations.map((r) => (
              <div key={r.id} className="su-card p-5 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#D97706]">{r.category}</p>
                    <h3 className="text-base font-bold text-slate-900 mt-0.5">{r.event_title}</h3>
                  </div>
                  <StatusBadge status={r.attendance_status} label={`Attendance: ${r.attendance_status}`} />
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  <p className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-[#1B365D]" /> {r.event_date} • {r.start_time} – {r.end_time}</p>
                  <p className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-[#1B365D]" /> {r.venue}</p>
                </div>
                <div className="mt-auto pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="font-mono text-[11px] text-slate-500">{r.qr_token}</span>
                  <button onClick={() => setQrReg(r)} className="su-btn-primary text-xs py-2">
                    <QrCode className="w-4 h-4" /> Open QR Pass
                  </button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* UPCOMING EVENTS */}
      {tab === 'upcoming' && (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.upcomingEvents.map((ev) => (
            <div key={ev.id} className="su-card p-5 flex flex-col">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#D97706]">{ev.category}</p>
              <h3 className="mt-1 text-base font-bold text-slate-900">{ev.title}</h3>
              <p className="mt-2 text-xs text-slate-600 line-clamp-2 flex-1">{ev.description}</p>
              <div className="mt-3 text-xs text-slate-600 space-y-1">
                <p><Clock className="w-3.5 h-3.5 inline mr-1 text-[#1B365D]" />{ev.event_date} • {ev.start_time}</p>
                <p className="truncate"><MapPin className="w-3.5 h-3.5 inline mr-1 text-[#1B365D]" />{ev.venue}</p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">{ev.registered_count || 0}/{ev.max_participants} seats</span>
                {ev.my_qr_token ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" /> Registered
                  </span>
                ) : (
                  <button
                    onClick={() => handleQuickRegister(ev)}
                    disabled={busyEventId === ev.id}
                    className="su-btn-primary text-xs py-1.5 px-3"
                  >
                    {busyEventId === ev.id ? 'Registering…' : 'Register'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ATTENDANCE HISTORY */}
      {tab === 'attendance' && (
        data.attendanceHistory.length === 0 ? (
          <EmptyState
            icon={<CheckCircle2 className="w-8 h-8" />}
            title="No verified attendance records yet"
            description="Once your QR entry pass is scanned at an event, your verified attendance history will appear here."
          />
        ) : (
          <div className="su-card overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-5 py-3">Event</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Verified By</th>
                  <th className="px-5 py-3 text-right">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.attendanceHistory.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5 font-semibold text-slate-900">{r.event_title}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{r.category}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{r.event_date}</td>
                    <td className="px-5 py-3.5"><StatusBadge status={r.attendance_status} /></td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{r.verified_by_name || 'Faculty'}</td>
                    <td className="px-5 py-3.5 text-right">
                      {r.attendance_status === 'present' && !existingCertEventIds.has(r.event_id) ? (
                        <button
                          onClick={() => handleRequestCert(r.event_id)}
                          className="text-xs font-bold text-[#1B365D] hover:text-[#D97706] hover:underline"
                        >
                          Request Certificate
                        </button>
                      ) : existingCertEventIds.has(r.event_id) ? (
                        <button onClick={() => setTab('certificates')} className="text-xs font-semibold text-emerald-700 hover:underline">
                          View Status
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">N/A</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {/* PARTICIPATION PHOTOS */}
      {tab === 'photos' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-sm text-slate-600">Upload participation proof photos for faculty review and approval.</p>
            <button onClick={() => setUploadOpen(true)} disabled={data.registrations.length === 0} className="su-btn-primary text-xs">
              <Upload className="w-4 h-4" /> Upload Photograph
            </button>
          </div>
          {data.photos.length === 0 ? (
            <EmptyState
              icon={<ImageIcon className="w-8 h-8" />}
              title="No event participation photographs yet"
              description="Upload photos taken during Integrated B.Tech events to build your verified participation gallery."
            />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.photos.map((p) => (
                <div key={p.id} className="su-card overflow-hidden flex flex-col">
                  <img src={p.image_url} alt={p.caption || p.event_title} className="h-48 w-full object-cover bg-slate-100" />
                  <div className="p-4 space-y-2 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-[#1B365D] leading-snug">{p.event_title}</p>
                      <StatusBadge status={p.status} />
                    </div>
                    {p.caption && <p className="text-xs text-slate-600">{p.caption}</p>}
                    {p.review_note && (
                      <p className="text-[11px] text-slate-500 bg-slate-50 rounded p-2 border border-slate-100">
                        <strong>Faculty Note:</strong> {p.review_note}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* CERTIFICATES */}
      {tab === 'certificates' && (
        <div className="space-y-8">
          <div>
            <h2 className="text-base font-bold text-[#1B365D] mb-3">Approved Certificates ({data.approvedCertificates.length})</h2>
            {data.approvedCertificates.length === 0 ? (
              <p className="text-sm text-slate-500 su-card p-6">No approved certificates yet.</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {data.approvedCertificates.map((c) => (
                  <div key={c.id} className="su-card p-5 border-l-4 border-l-emerald-600 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <StatusBadge status="approved" />
                        <h3 className="mt-2 text-base font-bold text-slate-900">{c.event_title}</h3>
                        <p className="text-xs font-mono text-[#1B365D] mt-0.5">{c.certificate_code}</p>
                      </div>
                      <Award className="w-7 h-7 text-[#D97706] shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500">Issued: {c.issued_at?.slice(0, 10) || 'Verified'} • {c.category}</p>
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      <button
                        onClick={() =>
                          setSelectedCert({
                            ...c,
                            student_name: student.full_name,
                            prn: student.prn,
                            branch_name: student.branch_name || undefined,
                            semester: student.semester,
                            academic_year: student.academic_year,
                          })
                        }
                        className="su-btn-primary text-xs py-2"
                      >
                        View / Print PDF
                      </button>
                      {c.generated_pdf_url && (
                        <a
                          href={c.generated_pdf_url}
                          download={c.generated_filename || undefined}
                          className="su-btn-accent text-xs py-2"
                        >
                          Download PDF <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {c.file_url && (
                        <a href={c.file_url} target="_blank" rel="noreferrer" className="su-btn-secondary text-xs py-2">
                          Original File <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 className="text-base font-bold text-[#1B365D] mb-3">Pending Certificate Approvals ({data.pendingCertificates.length})</h2>
            {data.pendingCertificates.length === 0 ? (
              <p className="text-sm text-slate-500 su-card p-6">No certificates currently pending approval.</p>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {data.pendingCertificates.map((c) => (
                  <div key={c.id} className="su-card p-5 border-l-4 border-l-amber-500 space-y-2">
                    <div className="flex items-center justify-between">
                      <StatusBadge status="pending" label="Pending Faculty Approval" />
                      <Clock className="w-5 h-5 text-amber-600" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{c.event_title}</h3>
                    <p className="text-xs font-mono text-slate-500">{c.certificate_code}</p>
                    <p className="text-xs text-slate-600">{c.issue_note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Photo Upload Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Event Participation Photograph"
        subtitle="Faculty admins will review and approve submitted event photographs"
      >
        <form onSubmit={handleUploadPhoto} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Registered Event</label>
            <select
              required
              value={photoEventId}
              onChange={(e) => setPhotoEventId(e.target.value)}
              className="su-input"
            >
              {data.registrations.map((r) => (
                <option key={r.id} value={r.event_id}>
                  {r.event_title} ({r.event_date})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Photograph (JPG / PNG / WebP, max 5 MB)</label>
            <input
              type="file"
              required
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              className="su-input"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Caption (Optional)</label>
            <input
              type="text"
              value={photoCaption}
              onChange={(e) => setPhotoCaption(e.target.value)}
              placeholder="e.g. Presenting our SmartCampus prototype with team"
              className="su-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUploadOpen(false)} className="su-btn-secondary">Cancel</button>
            <button type="submit" disabled={uploading} className="su-btn-primary">
              <Upload className="w-4 h-4" />
              {uploading ? 'Uploading…' : 'Submit Photo'}
            </button>
          </div>
        </form>
      </Modal>

      <QrPassModal open={Boolean(qrReg)} onClose={() => setQrReg(null)} registration={qrReg} student={student} />
      <CertificateModal open={Boolean(selectedCert)} onClose={() => setSelectedCert(null)} certificate={selectedCert} />
    </div>
  );
};
