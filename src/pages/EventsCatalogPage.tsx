import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  Calendar,
  MapPin,
  Users,
  QrCode,
  CheckCircle2,
  Filter,
  Building2,
  UserCheck,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { EventItem, Registration } from '../types';
import { StatusBadge, Modal, EmptyState, ToastContainer, type ToastMessage } from '../components/Ui';
import { QrPassModal } from '../components/QrPassModal';
import { EventRegistrationOtpModal } from '../components/EventRegistrationOtpModal';

export const EventsCatalogPage: React.FC = () => {
  const { meta, user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [category, setCategory] = useState(searchParams.get('category') || 'all');
  const [status, setStatus] = useState('all');
  const [branch, setBranch] = useState('all');
  const [search, setSearch] = useState('');
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<EventItem | null>(null);
  const [otpEvent, setOtpEvent] = useState<EventItem | null>(null);
  const [qrReg, setQrReg] = useState<Registration | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = (type: ToastMessage['type'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  };

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (category !== 'all') q.set('category', category);
      if (status !== 'all') q.set('status', status);
      if (branch !== 'all') q.set('branch', branch);
      if (search.trim()) q.set('search', search.trim());
      const data = await api<{ events: EventItem[] }>(`/api/events?${q.toString()}`);
      setEvents(data.events);
    } catch (e: any) {
      toast('error', e.message || 'Failed to load events.');
    } finally {
      setLoading(false);
    }
  }, [category, status, branch, search]);

  useEffect(() => {
    loadEvents();
    const onFocus = () => loadEvents();
    const timer = window.setInterval(() => loadEvents(), 30000);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadEvents]);

  const handleCategoryChange = (val: string) => {
    setCategory(val);
    if (val === 'all') searchParams.delete('category');
    else searchParams.set('category', val);
    setSearchParams(searchParams, { replace: true });
  };

  const handleRegister = async (ev: EventItem) => {
    // Section 14: Students register per event with Email OTP (no permanent student account or login!)
    setSelectedEvent(null);
    setOtpEvent(ev);
  };

  const openExistingPass = (ev: EventItem) => {
    if (!ev.my_registration) return;
    setQrReg({
      ...ev.my_registration,
      event_title: ev.title,
      category: ev.category,
      venue: ev.venue,
      event_date: ev.event_date,
      start_time: ev.start_time,
      end_time: ev.end_time,
    });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#D97706]">
            Sanjivani University • Integrated B.Tech
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
            Department Event Catalog
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Live database feed across all 12 official Integrated B.Tech event categories.
          </p>
        </div>
        <button onClick={() => loadEvents()} disabled={loading} className="su-btn-secondary text-xs py-2">
          {loading ? 'Refreshing…' : 'Refresh Live Events'}
        </button>
      </div>

      {/* Filters */}
      <div className="su-card p-4 space-y-4">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search events, venues, workshops, hackathons…"
              className="su-input pl-9"
            />
          </div>
          <select value={branch} onChange={(e) => setBranch(e.target.value)} className="su-input">
            <option value="all">All Eligible Branches</option>
            {(meta?.branches || []).map((b) => (
              <option key={b.id} value={b.code}>
                {b.code} – {b.name}
              </option>
            ))}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="su-input">
            <option value="all">Upcoming & Completed</option>
            <option value="published">Open for Registration</option>
            <option value="completed">Completed Events</option>
          </select>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Filter className="w-4 h-4 text-slate-400 shrink-0" />
          <button
            onClick={() => handleCategoryChange('all')}
            className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              category === 'all'
                ? 'bg-[#1B365D] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            All Categories
          </button>
          {(meta?.categories || []).map((cat) => (
            <button
              key={cat}
              onClick={() => handleCategoryChange(cat)}
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                category === cat
                  ? 'bg-[#1B365D] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Event Grid */}
      {loading ? (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="su-card h-64 animate-pulse bg-slate-200/60" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <EmptyState
          icon={<Calendar className="w-8 h-8" />}
          title="No matching events found"
          description="Try clearing your search or selecting a different category or branch filter."
          action={
            <button
              onClick={() => {
                setCategory('all');
                setBranch('all');
                setStatus('all');
                setSearch('');
              }}
              className="su-btn-secondary text-xs"
            >
              Reset Filters
            </button>
          }
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {events.map((ev) => {
            const isRegistered = Boolean(ev.my_registration);
            const isFull = (ev.registered_count || 0) >= ev.max_participants;
            const nowTs = Date.now();
            const notStarted = ev.registration_start_date ? new Date(`${ev.registration_start_date}T00:00:00`).getTime() > nowTs : false;
            const deadlinePassed = ev.registration_deadline ? new Date(`${ev.registration_deadline}T23:59:59`).getTime() < nowTs : false;
            const isOpenForReg = ['published', 'registration_open'].includes(ev.status) && !isFull && !notStarted && !deadlinePassed;
            const posterSrc = ev.poster_url || ev.banner_url;
            const disabledLabel = isFull
              ? 'Capacity Full'
              : notStarted
                ? `Opens ${ev.registration_start_date}`
                : deadlinePassed
                  ? 'Deadline Passed'
                  : ev.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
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
                    <StatusBadge
                      status={ev.status}
                      label={ev.status === 'published' ? 'Open' : undefined}
                    />
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-slate-900 leading-snug">{ev.title}</h2>
                  {ev.club_name && (
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B365D]">
                      <Building2 className="w-3.5 h-3.5" />
                      {ev.club_name}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-slate-600 line-clamp-2 flex-1">{ev.description}</p>

                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-[#1B365D] shrink-0" />
                      <span>{ev.event_date} • {ev.start_time} – {ev.end_time}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#1B365D] shrink-0" />
                      <span className="truncate">{ev.venue}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-[#1B365D] shrink-0" />
                      <span>
                        <strong className={isFull ? 'text-rose-700' : 'text-emerald-700'}>
                          {Math.max(0, ev.max_participants - (ev.registered_count || 0))} seats left
                        </strong>
                        {' '}({ev.registered_count || 0}/{ev.max_participants})
                        {ev.registration_deadline ? ` • Ends ${ev.registration_deadline}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center gap-2">
                    <button
                      onClick={() => setSelectedEvent(ev)}
                      className="su-btn-secondary flex-1 text-xs py-2"
                    >
                      Details
                    </button>
                    {isRegistered ? (
                      <button
                        onClick={() => openExistingPass(ev)}
                        className="su-btn-primary flex-1 text-xs py-2 bg-emerald-700 hover:bg-emerald-800"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        QR Pass
                      </button>
                    ) : isOpenForReg ? (
                      <button
                        onClick={() => handleRegister(ev)}
                        className="su-btn-primary flex-1 text-xs py-2"
                      >
                        Register Now
                      </button>
                    ) : (
                      <button disabled className="su-btn-secondary flex-1 text-xs py-2 opacity-60">
                        {disabledLabel}
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Event Details Modal */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={() => setSelectedEvent(null)}
        title={selectedEvent?.title || ''}
        subtitle={selectedEvent?.category}
        maxWidth="max-w-2xl"
      >
        {selectedEvent && (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={selectedEvent.status} label={selectedEvent.status === 'published' ? 'Open for Registration' : undefined} />
              {selectedEvent.club_name && (
                <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-[#1B365D]">
                  Club: {selectedEvent.club_name}
                </span>
              )}
              {selectedEvent.my_registration && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-0.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Registered
                </span>
              )}
            </div>

            <p className="text-slate-700 leading-relaxed">{selectedEvent.description}</p>

            <div className="grid sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs">
              <div>
                <p className="text-slate-500">Event Date & Time</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedEvent.event_date} • {selectedEvent.start_time} – {selectedEvent.end_time}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Registration Deadline</p>
                <p className="font-semibold text-slate-900 mt-0.5">{selectedEvent.registration_deadline}</p>
              </div>
              <div>
                <p className="text-slate-500">Venue</p>
                <p className="font-semibold text-slate-900 mt-0.5">{selectedEvent.venue}</p>
              </div>
              <div>
                <p className="text-slate-500">Capacity</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedEvent.registered_count || 0} / {selectedEvent.max_participants} seats filled
                </p>
              </div>
              <div>
                <p className="text-slate-500">Eligible Branches</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedEvent.eligible_branches?.length ? selectedEvent.eligible_branches.join(', ') : 'All Branches'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Eligible Semesters</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedEvent.eligible_semesters?.length
                    ? selectedEvent.eligible_semesters.map((s) => `Sem ${s}`).join(', ')
                    : 'All Semesters'}
                </p>
              </div>
            </div>

            {selectedEvent.coordinators && selectedEvent.coordinators.length > 0 && (
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Assigned Coordinators
                </h3>
                <div className="flex flex-wrap gap-2">
                  {selectedEvent.coordinators.map((c) => (
                    <span
                      key={c.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-[#D97706]" />
                      <strong>{c.full_name}</strong>
                      <span className="text-slate-500">({c.assigned_role})</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-200">
              <button onClick={() => setSelectedEvent(null)} className="su-btn-secondary">
                Close
              </button>
              {selectedEvent.my_registration ? (
                <button
                  onClick={() => {
                    const ev = selectedEvent;
                    setSelectedEvent(null);
                    openExistingPass(ev);
                  }}
                  className="su-btn-primary bg-emerald-700 hover:bg-emerald-800"
                >
                  <QrCode className="w-4 h-4" />
                  View QR Entry Pass
                </button>
              ) : selectedEvent.status === 'published' ? (
                <button
                  onClick={() => handleRegister(selectedEvent)}
                  disabled={busyId === selectedEvent.id}
                  className="su-btn-primary"
                >
                  {busyId === selectedEvent.id ? 'Registering…' : 'Confirm Registration'}
                </button>
              ) : null}
            </div>
          </div>
        )}
      </Modal>

      <QrPassModal
        open={Boolean(qrReg)}
        onClose={() => setQrReg(null)}
        registration={qrReg}
        student={user}
      />

      <EventRegistrationOtpModal
        open={Boolean(otpEvent)}
        onClose={() => setOtpEvent(null)}
        event={otpEvent}
      />
    </div>
  );
};
