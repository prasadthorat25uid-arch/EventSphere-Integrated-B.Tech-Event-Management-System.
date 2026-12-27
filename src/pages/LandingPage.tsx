import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  QrCode,
  Award,
  Users,
  ArrowRight,
  MapPin,
  Clock,
  ShieldCheck,
  Code2,
  Cpu,
  Trophy,
  Sparkles,
  Lock,
  FlaskConical,
  Mic2,
  Music,
  Dumbbell,
  Network,
  Building2,
  Bus,
  Edit3,
  Trash2,
  Plus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import type { EventItem } from '../types';
import { INSTITUTION, UniversityLogo, SibsaLogo } from '../components/UniversityBrand';
import { StatusBadge } from '../components/Ui';
import { EventRegistrationOtpModal } from '../components/EventRegistrationOtpModal';

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  'Technical Events': <Cpu className="w-5 h-5" />,
  'Coding Competitions': <Code2 className="w-5 h-5" />,
  Hackathons: <Trophy className="w-5 h-5" />,
  'AI & ML Workshops': <Sparkles className="w-5 h-5" />,
  'Cybersecurity Events': <Lock className="w-5 h-5" />,
  'Research & Innovation': <FlaskConical className="w-5 h-5" />,
  'Seminars and Guest Lectures': <Mic2 className="w-5 h-5" />,
  'Cultural Events': <Music className="w-5 h-5" />,
  'Sports Events': <Dumbbell className="w-5 h-5" />,
  'Club Activities': <Network className="w-5 h-5" />,
  'Department Activities': <Building2 className="w-5 h-5" />,
  'Industrial Visits': <Bus className="w-5 h-5" />,
};

export const LandingPage: React.FC = () => {
  const { meta, user } = useAuth();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [homePosters, setHomePosters] = useState<any[]>([]);
  const [siteSettings, setSiteSettings] = useState<any>(null);
  const [registerEvent, setRegisterEvent] = useState<EventItem | null>(null);
  const isAdmin = user?.role === 'admin';

  const loadHome = () => {
    api<{ events: EventItem[] }>('/api/events')
      .then((d) => setEvents(d.events || []))
      .catch(() => {});
    api<{ posters: any[]; settings: any }>('/api/home-content')
      .then((d) => {
        setHomePosters(d.posters || []);
        setSiteSettings(d.settings || null);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadHome();
    const timer = window.setInterval(loadHome, 30000);
    const onFocus = () => loadHome();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const handleAdminDeleteEvent = async (ev: EventItem) => {
    if (!window.confirm(`Delete or archive "${ev.title}"?`)) return;
    await api(`/api/admin/events/${ev.id}`, { method: 'DELETE' });
    loadHome();
  };

  const handleAdminDeletePoster = async (id: number) => {
    if (!window.confirm('Delete this poster from the Home Screen?')) return;
    await api(`/api/admin/home-posters/${id}`, { method: 'DELETE' });
    loadHome();
  };

  const portalLink = user ? (user.role === 'admin' ? '/admin' : '/coordinator') : '/admin/login';

  return (
    <div>
      {/* Admin Live Edit Toolbar */}
      {isAdmin && (
        <div className="bg-amber-50 border-b border-amber-200 py-2 px-4">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-amber-950">Admin Live Edit Mode Active — you can edit/delete events &amp; posters directly.</span>
            <div className="flex flex-wrap gap-2">
              <Link to="/admin/home" className="rounded-lg bg-[#1B365D] text-white px-3 py-1.5 font-bold inline-flex items-center gap-1 hover:bg-[#132847]">
                <Plus className="w-3.5 h-3.5" /> Add Home Poster / Edit Text
              </Link>
              <Link to="/admin/events" className="rounded-lg bg-amber-600 text-white px-3 py-1.5 font-bold inline-flex items-center gap-1 hover:bg-amber-700">
                <Edit3 className="w-3.5 h-3.5" /> Manage All Events
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Optional Announcement Ribbon */}
      {siteSettings?.announcement_text && (
        <div className="bg-[#D97706] text-white text-xs font-bold text-center py-2 px-4">
          {siteSettings.announcement_text}
        </div>
      )}
      {/* Institutional Hero */}
      <section className="relative bg-gradient-to-br from-[#102442] via-[#1B365D] to-[#264B7C] text-white overflow-hidden">
        <div
          className="absolute inset-0 opacity-10"
          style={{
            backgroundImage:
              'radial-gradient(circle at 20% 25%, #F59E0B 0%, transparent 45%), radial-gradient(circle at 80% 80%, #60A5FA 0%, transparent 45%)',
          }}
        />
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              {/* Prominent Official University + SIBSA Community Logos */}
              <div className="inline-flex flex-wrap items-center gap-4 sm:gap-5 rounded-2xl bg-white px-5 sm:px-6 py-3.5 shadow-lg">
                <UniversityLogo className="h-12 sm:h-16" />
                <div className="hidden sm:block h-12 w-px bg-slate-200" />
                <SibsaLogo className="h-14 w-14 sm:h-16 sm:w-16" />
              </div>

              <div className="inline-flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 rounded-xl bg-white/10 border border-white/20 px-4 py-2 text-xs font-semibold tracking-wider">
                <span className="text-amber-300">{INSTITUTION.university}</span>
                <span className="hidden sm:inline text-white/40">•</span>
                <span>{INSTITUTION.college}</span>
                <span className="hidden sm:inline text-white/40">•</span>
                <span className="text-blue-200">{INSTITUTION.department}</span>
              </div>

              <div>
                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight leading-[1.1]">
                  {siteSettings?.hero_title || 'EventSphere'}
                </h1>
                <p className="mt-3 text-lg sm:text-xl font-medium text-amber-200">
                  {siteSettings?.hero_subtitle || 'Integrated B.Tech Event Management System'}
                </p>
                <p className="mt-4 text-sm sm:text-base text-slate-200 max-w-2xl leading-relaxed">
                  {siteSettings?.hero_description || `${INSTITUTION.tagline} Seamlessly register for department hackathons, AI/ML workshops, coding contests, and seminars with instant QR entry passes, verified attendance, and digitally verifiable Sanjivani University certificates.`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  to="/events"
                  className="su-btn-accent px-6 py-3 text-sm shadow-lg shadow-amber-900/20"
                >
                  Browse & Register for Events
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/my-pass"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-white text-[#1B365D] hover:bg-slate-100 px-6 py-3 text-sm font-bold transition-colors"
                >
                  Event Pass & Post-Event
                </Link>
                <Link
                  to={portalLink}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/5 hover:bg-white/15 px-5 py-3 text-sm font-semibold text-white transition-colors"
                >
                  {user ? 'Go to Staff Portal' : 'Staff Login'}
                </Link>
              </div>
            </div>

            {/* Right Key Portal Capabilities Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 p-6 space-y-4">
                <h2 className="text-sm font-bold uppercase tracking-widest text-amber-300">
                  Live Department Metrics
                </h2>
                <div className="grid grid-cols-2 gap-4">
                  <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                    <p className="text-3xl font-extrabold tabular-nums">
                      {meta?.stats.totalStudents ?? '—'}
                    </p>
                    <p className="text-xs text-slate-200 mt-1">Integrated B.Tech Students</p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                    <p className="text-3xl font-extrabold tabular-nums">
                      {meta?.stats.upcomingEvents ?? '—'}
                    </p>
                    <p className="text-xs text-slate-200 mt-1">Open Upcoming Events</p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                    <p className="text-3xl font-extrabold tabular-nums">
                      {meta?.stats.certificatesIssued ?? '—'}
                    </p>
                    <p className="text-xs text-slate-200 mt-1">Certificates Issued</p>
                  </div>
                  <div className="rounded-xl bg-white/10 p-4 border border-white/10">
                    <p className="text-3xl font-extrabold tabular-nums">
                      {meta?.stats.totalClubs ?? '—'}
                    </p>
                    <p className="text-xs text-slate-200 mt-1">Active Clubs & Cells</p>
                  </div>
                </div>
                <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs text-slate-200">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-300" />
                    Unique PRN & QR Verified
                  </span>
                  <Link to="/verify-certificate" className="text-amber-300 font-semibold hover:underline">
                    Verify Certificate →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Workflow Strip */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-6 relative z-10">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { icon: <Users className="w-5 h-5" />, title: 'PRN-Based Registration', desc: 'Unique PRN & Sanjivani email onboarding across CSE, AIML & configured branches.' },
            { icon: <QrCode className="w-5 h-5" />, title: 'Smart QR Entry Passes', desc: 'Instant digital passes scanned by faculty & event coordinators at check-in.' },
            { icon: <CalendarDays className="w-5 h-5" />, title: 'Verified Attendance', desc: 'Real-time roster verification tied directly to photo & certificate eligibility.' },
            { icon: <Award className="w-5 h-5" />, title: 'Digital Certificates', desc: 'Faculty-approved certificates with QR verification & event-specific templates.' },
          ].map((item) => (
            <div key={item.title} className="su-card p-5 flex items-start gap-3.5">
              <div className="rounded-lg bg-[#1B365D]/10 text-[#1B365D] p-2.5 shrink-0">
                {item.icon}
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Admin-Managed Home Screen Posters Gallery */}
      {homePosters.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12">
          <div className="flex items-end justify-between gap-4 mb-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#D97706]">Featured Spotlight</p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1B365D]">Event Posters &amp; Highlights</h2>
            </div>
            {isAdmin && (
              <Link to="/admin/home" className="su-btn-primary text-xs py-2">
                <Plus className="w-4 h-4" /> Add / Edit Posters
              </Link>
            )}
          </div>
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {homePosters.map((p) => {
              const linkedEvent = p.event_id ? events.find((e) => e.id === Number(p.event_id)) : null;
              return (
                <div key={p.id} className="su-card overflow-hidden flex flex-col">
                  <img src={p.image_url} alt={p.title} className="h-56 w-full object-cover bg-slate-100" />
                  <div className="p-4 flex-1 flex flex-col gap-2">
                    <h3 className="font-bold text-base text-[#1B365D]">{p.title}</h3>
                    {p.subtitle && <p className="text-xs text-slate-600 line-clamp-2">{p.subtitle}</p>}
                    <div className="mt-auto pt-2 flex flex-wrap gap-2">
                      {linkedEvent ? (
                        <button onClick={() => setRegisterEvent(linkedEvent)} className="su-btn-primary text-xs py-1.5 flex-1">
                          {p.cta_label || 'Register Now'} <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <Link to={p.cta_link || '/events'} className="su-btn-primary text-xs py-1.5 flex-1">
                          {p.cta_label || 'Register Now'} <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                      {isAdmin && (
                        <button onClick={() => handleAdminDeletePoster(p.id)} className="su-btn-secondary text-xs py-1.5 text-rose-700 border-rose-200" title="Delete Poster">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Upcoming Events Preview (ALL live published events with Posters + Direct Register!) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-7">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-[#D97706]">
              Live Department Events ({events.length})
            </p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
              Upcoming Integrated B.Tech Events
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {isAdmin && (
              <Link to="/admin/events" className="su-btn-primary text-xs">
                <Plus className="w-4 h-4" /> Post New Event
              </Link>
            )}
            <Link to="/events" className="su-btn-secondary text-xs">
              View All &amp; Filter
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {events.map((ev) => {
            const posterSrc = ev.poster_url || ev.banner_url;
            const isFull = (ev.registered_count || 0) >= ev.max_participants;
            const seatsLeft = Math.max(0, ev.max_participants - (ev.registered_count || 0));
            const isOpen = ['published', 'registration_open'].includes(ev.status) && !isFull;
            return (
              <article key={ev.id} className="su-card overflow-hidden flex flex-col hover:shadow-md transition-shadow">
                {posterSrc ? (
                  <img src={posterSrc} alt={ev.title} className="h-44 w-full object-cover bg-slate-100" />
                ) : (
                  <div className="h-2.5" style={{ backgroundColor: ev.accent_color || '#1B365D' }} />
                )}
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#D97706]">
                      {ev.category}
                    </span>
                    <StatusBadge status={ev.status} label={ev.status === 'published' ? 'Open' : undefined} />
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-slate-900 leading-snug">{ev.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 line-clamp-2 flex-1">{ev.description}</p>

                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-[#1B365D] shrink-0" />
                      <span>{ev.event_date} • {ev.start_time} – {ev.end_time}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#1B365D] shrink-0" />
                      <span className="truncate">{ev.venue}</span>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <span className={`text-xs font-bold ${isFull ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {seatsLeft} seats left
                    </span>
                    <div className="flex items-center gap-1.5">
                      {isOpen ? (
                        <button onClick={() => setRegisterEvent(ev)} className="su-btn-primary text-xs py-1.5 px-3">
                          Register Now <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <Link to="/events" className="su-btn-secondary text-xs py-1.5 px-3">
                          {isFull ? 'Full' : ev.status.replace(/_/g, ' ')}
                        </Link>
                      )}
                      {isAdmin && (
                        <>
                          <Link to="/admin/events" className="rounded-lg p-1.5 text-[#1B365D] hover:bg-slate-100" title="Edit Event">
                            <Edit3 className="w-3.5 h-3.5" />
                          </Link>
                          <button onClick={() => handleAdminDeleteEvent(ev)} className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50" title="Delete/Archive Event">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <EventRegistrationOtpModal open={Boolean(registerEvent)} onClose={() => setRegisterEvent(null)} event={registerEvent} />

      {/* 12 Official Event Categories */}
      <section className="bg-white border-y border-slate-200 py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-9">
            <p className="text-xs font-bold uppercase tracking-widest text-[#D97706]">
              Comprehensive Coverage
            </p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
              Integrated B.Tech Event Categories
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Explore academic, technical, research, cultural, sports, and industry initiatives across the department.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
            {(meta?.categories || Object.keys(CATEGORY_ICONS)).map((cat) => (
              <Link
                key={cat}
                to={`/events?category=${encodeURIComponent(cat)}`}
                className="group flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-[#1B365D] hover:border-[#1B365D] p-4 transition-all"
              >
                <span className="rounded-lg bg-white text-[#1B365D] group-hover:bg-amber-400 group-hover:text-[#102442] p-2 shadow-2xs transition-colors shrink-0">
                  {CATEGORY_ICONS[cat] || <CalendarDays className="w-5 h-5" />}
                </span>
                <span className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-white leading-tight">
                  {cat}
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Clubs & Committees */}
      {meta && meta.clubs.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="mb-7">
            <p className="text-xs font-bold uppercase tracking-widest text-[#D97706]">
              Student Ecosystem
            </p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
              Department Clubs & Committees
            </h2>
          </div>

          {/* Featured Official Department-Level Committee: SIBSA */}
          <div className="su-card mb-6 p-6 border-l-4 border-l-[#1B365D] flex flex-col sm:flex-row items-center gap-5 bg-gradient-to-r from-white to-slate-50">
            <SibsaLogo className="h-28 w-28 sm:h-32 sm:w-32 shrink-0 shadow-md border border-slate-200 bg-white p-1" />
            <div className="text-center sm:text-left space-y-1.5 flex-1">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="rounded-md bg-[#1B365D] px-2.5 py-0.5 text-[11px] font-bold text-white">
                  SIBSA
                </span>
                <span className="rounded-md bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                  Official Department-Level Committee
                </span>
              </div>
              <h3 className="text-lg sm:text-xl font-extrabold text-[#1B365D]">
                Sanjivani Integrated B.Tech Students&apos; Association (SIBSA)
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 max-w-3xl">
                The apex student-led department committee under the Department of Integrated B.Tech, School of Engineering and Technology, Sanjivani University — coordinating flagship technical, coding, AI/ML, research, cultural, and sports initiatives across all Integrated B.Tech branches.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {meta.clubs.map((club) => (
              <div key={club.id} className="su-card p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {club.code === 'SIBSA' && <SibsaLogo className="h-7 w-7 border border-slate-200 bg-white" />}
                    <span className="rounded-md bg-[#1B365D]/10 px-2 py-0.5 text-[11px] font-bold text-[#1B365D]">
                      {club.code}
                    </span>
                  </div>
                  <span className="text-xs font-medium text-slate-500">{club.member_count} members</span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{club.name}</h3>
                <p className="text-xs text-slate-600 leading-relaxed">{club.description}</p>
                <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between gap-2">
                  <span>Advisor: <strong className="text-slate-700">{club.faculty_advisor}</strong></span>
                  <span>Lead: <strong className="text-slate-700">{club.student_lead}</strong></span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
