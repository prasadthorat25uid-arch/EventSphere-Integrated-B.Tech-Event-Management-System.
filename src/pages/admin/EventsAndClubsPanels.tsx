import React, { useState } from 'react';
import {
  Plus,
  Trash2,
  UserPlus,
  Upload,
  Edit3,
  Building2,
  ToggleLeft,
  ToggleRight,
} from 'lucide-react';
import { api } from '../../api';
import type { Branch, Club, EventItem, User } from '../../types';
import { Modal, StatusBadge } from '../../components/Ui';

interface EventsPanelProps {
  events: EventItem[];
  categories: string[];
  branches: Branch[];
  clubs: Club[];
  users: User[];
  onRefresh: () => Promise<void>;
  toast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const EventsPanel: React.FC<EventsPanelProps> = ({
  events,
  categories,
  branches,
  clubs,
  users,
  onRefresh,
  toast,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [coordEvent, setCoordEvent] = useState<EventItem | null>(null);
  const [coordUserId, setCoordUserId] = useState('');
  const [coordRole, setCoordRole] = useState('Event Coordinator');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [posterPreview, setPosterPreview] = useState<string | null>(null);
  const [removePosterFlag, setRemovePosterFlag] = useState(false);
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [sortBy, setSortBy] = useState<'date_asc' | 'date_desc' | 'title' | 'popular'>('date_asc');

  const emptyForm = {
    title: '',
    category: categories[0] || 'Technical Events',
    description: '',
    venue: '',
    department: 'College of Engineering',
    event_date: '2027-03-10',
    start_time: '10:00',
    end_time: '13:00',
    registration_start_date: '',
    registration_deadline: '2027-03-08',
    max_participants: 100,
    club_id: '',
    coordinator_id: '',
    rules: '',
    eligible_branches: branches.map((b) => b.code),
    eligible_semesters: [1, 2, 3, 4, 5, 6, 7, 8],
    accent_color: '#1B365D',
    banner_url: '',
    poster_url: '',
    certificate_signatory_name: 'Sachin Babulal Jadhav',
    certificate_signatory_title: 'Head of Department of Integrated Bachelor of Technology',
    status: 'published',
  };
  const [form, setForm] = useState<any>(emptyForm);

  const openCreate = () => {
    setEditing(null);
    setFormError('');
    setPosterFile(null);
    setPosterPreview(null);
    setRemovePosterFlag(false);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (ev: EventItem) => {
    setEditing(ev);
    setFormError('');
    setPosterFile(null);
    setPosterPreview(ev.poster_url || ev.banner_url || null);
    setRemovePosterFlag(false);
    setForm({
      title: ev.title,
      category: ev.category,
      description: ev.description,
      venue: ev.venue,
      department: ev.department || 'College of Engineering',
      event_date: ev.event_date,
      start_time: ev.start_time,
      end_time: ev.end_time,
      registration_start_date: ev.registration_start_date || '',
      registration_deadline: ev.registration_deadline,
      max_participants: ev.max_participants,
      club_id: ev.club_id ? String(ev.club_id) : '',
      coordinator_id: ev.coordinator_id ? String(ev.coordinator_id) : '',
      rules: ev.rules || '',
      eligible_branches: ev.eligible_branches || [],
      eligible_semesters: ev.eligible_semesters || [],
      accent_color: ev.accent_color || '#1B365D',
      banner_url: ev.banner_url || '',
      poster_url: ev.poster_url || '',
      certificate_signatory_name: ev.certificate_signatory_name || 'Sachin Babulal Jadhav',
      certificate_signatory_title: ev.certificate_signatory_title || 'Head of Department of Integrated Bachelor of Technology',
      status: ev.status,
    });
    setModalOpen(true);
  };

  const saveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setFormError('');
    if (form.registration_start_date && form.registration_deadline && form.registration_start_date > form.registration_deadline) {
      setFormError('Registration start date cannot be after the registration deadline.');
      return;
    }
    if (form.registration_deadline && form.event_date && form.registration_deadline > form.event_date) {
      setFormError('Registration deadline cannot be after the event date.');
      return;
    }
    if (form.end_time <= form.start_time) {
      setFormError('End time must be after start time.');
      return;
    }
    if (Number(form.max_participants) < 1) {
      setFormError('Maximum participants must be at least 1.');
      return;
    }
    setSaving(true);
    try {
      let targetEventId: number | null = editing?.id || null;
      if (editing) {
        await api(`/api/admin/events/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
      } else {
        const created = await api<{ event: EventItem }>('/api/admin/events', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        targetEventId = created.event?.id || null;
      }
      if (targetEventId && posterFile) {
        const fd = new FormData();
        fd.append('poster', posterFile);
        await api(`/api/admin/events/${targetEventId}/poster`, { method: 'POST', body: fd });
      } else if (targetEventId && removePosterFlag && editing) {
        await api(`/api/admin/events/${targetEventId}/poster`, { method: 'DELETE' });
      }
      toast('success', editing ? 'Event updated successfully.' : 'Department event created!');
      setModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      const msg = err.message || 'Could not save event.';
      setFormError(msg);
      toast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (ev: EventItem, nextStatus: EventItem['status']) => {
    try {
      await api(`/api/admin/events/${ev.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      toast('success', `Event "${ev.title}" marked ${nextStatus}.`);
      await onRefresh();
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const deleteEvent = async (id: number) => {
    if (!window.confirm('Delete this event? If registrations or certificates exist, it will be safely cancelled/archived instead of deleting history.')) return;
    try {
      const res = await api<{ message?: string; archived?: boolean }>(`/api/admin/events/${id}`, { method: 'DELETE' });
      toast(res.archived ? 'info' : 'success', res.message || 'Event deleted.');
      await onRefresh();
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const uploadBanner = async (eventId: number, file: File) => {
    const fd = new FormData();
    fd.append('banner', file);
    try {
      const res = await api<{ banner_url: string }>(`/api/admin/events/${eventId}/banner`, { method: 'POST', body: fd });
      setForm((prev: any) => ({ ...prev, banner_url: res.banner_url }));
      toast('success', 'Event banner uploaded.');
      await onRefresh();
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const uploadTemplate = async (eventId: number, file: File) => {
    const fd = new FormData();
    fd.append('template', file);
    try {
      await api(`/api/admin/events/${eventId}/certificate-template`, {
        method: 'POST',
        body: fd,
      });
      toast('success', 'Event-specific certificate template uploaded.');
      await onRefresh();
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const assignCoordinator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coordEvent || !coordUserId) return;
    try {
      await api('/api/admin/coordinators', {
        method: 'POST',
        body: JSON.stringify({
          event_id: coordEvent.id,
          user_id: Number(coordUserId),
          assigned_role: coordRole,
        }),
      });
      toast('success', 'Coordinator assigned.');
      setCoordUserId('');
      await onRefresh();
      const updated = (await api<{ events: EventItem[] }>('/api/events?status=all')).events.find(
        (x) => x.id === coordEvent.id
      );
      if (updated) setCoordEvent(updated);
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const removeCoordinator = async (coordId: number) => {
    try {
      await api(`/api/admin/coordinators/${coordId}`, { method: 'DELETE' });
      toast('success', 'Coordinator removed.');
      await onRefresh();
      if (coordEvent) {
        setCoordEvent({
          ...coordEvent,
          coordinators: (coordEvent.coordinators || []).filter((c) => c.id !== coordId),
        });
      }
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const toggleArr = (key: 'eligible_branches' | 'eligible_semesters', val: string | number) => {
    setForm((prev: any) => {
      const arr = prev[key] as any[];
      return { ...prev, [key]: arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val] };
    });
  };

  const filteredEvents = [...events]
    .filter((ev) => {
      if (filterCategory !== 'all' && ev.category !== filterCategory) return false;
      if (filterStatus !== 'all' && ev.status !== filterStatus) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.venue.toLowerCase().includes(q) ||
          ev.category.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'date_desc') return b.event_date.localeCompare(a.event_date);
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'popular') return (b.registered_count || 0) - (a.registered_count || 0);
      return a.event_date.localeCompare(b.event_date);
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1B365D]">Department Events ({filteredEvents.length} / {events.length})</h2>
          <p className="text-xs text-slate-500">Create, edit, filter, manage all 7 statuses, assign coordinators, and safely archive events.</p>
        </div>
        <button onClick={openCreate} className="su-btn-primary text-xs">
          <Plus className="w-4 h-4" /> Create New Event
        </button>
      </div>

      {/* Search, Filter & Sort Toolbar */}
      <div className="su-card p-3.5 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search event name, venue, category…"
          className="su-input text-xs"
        />
        <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} className="su-input text-xs">
          <option value="all">All 12 Categories</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="su-input text-xs">
          <option value="all">All 7 Statuses</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="registration_open">Registration Open</option>
          <option value="registration_closed">Registration Closed</option>
          <option value="ongoing">Ongoing</option>
          <option value="completed">Completed</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="su-input text-xs">
          <option value="date_asc">Sort: Date (Oldest → Newest)</option>
          <option value="date_desc">Sort: Date (Newest First)</option>
          <option value="title">Sort: Event Name (A–Z)</option>
          <option value="popular">Sort: Most Registered</option>
        </select>
      </div>

      <div className="su-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Event & Category</th>
              <th className="px-4 py-3">Date & Venue</th>
              <th className="px-4 py-3">Regs / Attended</th>
              <th className="px-4 py-3">Coordinators</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredEvents.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-xs text-slate-500">No events match your current search or filter.</td></tr>
            ) : filteredEvents.map((ev) => (
              <tr key={ev.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{ev.title}</p>
                  <p className="text-[11px] font-semibold text-[#D97706]">{ev.category}</p>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">
                  <p className="font-medium text-slate-800">{ev.event_date}</p>
                  <p className="truncate max-w-[180px]">{ev.venue}</p>
                </td>
                <td className="px-4 py-3 text-xs font-semibold tabular-nums text-slate-700">
                  {ev.registered_count || 0}/{ev.max_participants}
                  <span className="block text-[11px] text-emerald-700 font-normal">
                    {ev.attended_count || 0} present
                  </span>
                </td>
                <td className="px-4 py-3 text-xs">
                  <button
                    onClick={() => setCoordEvent(ev)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-semibold text-[#1B365D] hover:bg-slate-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {ev.coordinators?.length || 0} Assigned
                  </button>
                </td>
                <td className="px-4 py-3"><StatusBadge status={ev.status} /></td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  <select
                    aria-label={`Change status for ${ev.title}`}
                    value={ev.status}
                    onChange={(e) => quickStatus(ev, e.target.value as EventItem['status'])}
                    className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[10px] font-bold text-[#1B365D] hover:bg-slate-50"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="registration_open">Reg. Open</option>
                    <option value="registration_closed">Reg. Closed</option>
                    <option value="ongoing">Ongoing</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                  <label
                    className="inline-flex rounded-lg p-1.5 text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                    title="Upload Certificate Template"
                  >
                    <Upload className="w-4 h-4" />
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,application/pdf"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && uploadTemplate(ev.id, e.target.files[0])}
                    />
                  </label>
                  <button
                    onClick={() => openEdit(ev)}
                    className="rounded-lg p-1.5 text-[#1B365D] hover:bg-slate-100"
                    title="Edit Event"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => deleteEvent(ev.id)}
                    className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50"
                    title="Delete Event"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Event Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Department Event' : 'Publish New Integrated B.Tech Event'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={saveEvent} className="grid sm:grid-cols-2 gap-4 text-sm">
          {formError && (
            <div className="sm:col-span-2 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800">{formError}</div>
          )}
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Event Title *</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="su-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
            <input value={form.department || 'College of Engineering'} onChange={(e) => setForm({ ...form, department: e.target.value })} className="su-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category *</label>
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="su-input">
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Organizing Club / Committee</label>
            <select value={form.club_id} onChange={(e) => setForm({ ...form, club_id: e.target.value })} className="su-input">
              <option value="">Department Level (No specific club)</option>
              {clubs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Description *</label>
            <textarea required rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="su-input" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Venue *</label>
            <input required value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })} className="su-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Event Date *</label>
            <input type="date" required value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} className="su-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Registration Start Date</label>
            <input type="date" value={form.registration_start_date || ''} onChange={(e) => setForm({ ...form, registration_start_date: e.target.value })} className="su-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Registration Deadline</label>
            <input type="date" value={form.registration_deadline} onChange={(e) => setForm({ ...form, registration_deadline: e.target.value })} className="su-input" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Start / End Time</label>
            <div className="flex gap-2">
              <input type="time" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="su-input" />
              <input type="time" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="su-input" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Max Capacity & Status</label>
            <div className="flex gap-2">
              <input type="number" min={1} value={form.max_participants} onChange={(e) => setForm({ ...form, max_participants: Number(e.target.value) })} className="su-input w-28" />
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="su-input">
                <option value="draft">Draft</option>
                <option value="published">Published</option>
                <option value="registration_open">Registration Open</option>
                <option value="registration_closed">Registration Closed</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Primary Event Coordinator</label>
            <select value={form.coordinator_id || ''} onChange={(e) => setForm({ ...form, coordinator_id: e.target.value })} className="su-input">
              <option value="">None selected</option>
              {users.filter((u) => u.role === 'coordinator' || u.role === 'admin').map((u) => (
                <option key={u.id} value={u.id}>{u.full_name} ({u.role})</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Event Rules & Guidelines</label>
            <textarea rows={2} value={form.rules || ''} onChange={(e) => setForm({ ...form, rules: e.target.value })} placeholder="ID card mandatory, reporting time, team size rules…" className="su-input text-xs" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Eligible Branches</label>
            <div className="flex flex-wrap gap-2">
              {branches.map((b) => (
                <button
                  type="button"
                  key={b.id}
                  onClick={() => toggleArr('eligible_branches', b.code)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border ${
                    form.eligible_branches.includes(b.code)
                      ? 'bg-[#1B365D] text-white border-[#1B365D]'
                      : 'bg-white text-slate-600 border-slate-300'
                  }`}
                >
                  {b.code}
                </button>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-slate-800">Event Poster / Banner (Optional)</p>
                <p className="text-[11px] text-slate-500">PNG, JPG, or JPEG • Max 5 MB • Stored in <code>event-posters</code> bucket.</p>
              </div>
              <div className="flex gap-2">
                <label className="su-btn-secondary text-xs py-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" /> {posterPreview ? 'Change Image' : 'Upload Poster'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      if (!['image/png', 'image/jpeg', 'image/jpg'].includes(f.type)) {
                        setFormError('Only PNG, JPG, and JPEG poster images are supported.');
                        return;
                      }
                      if (f.size > 5 * 1024 * 1024) {
                        setFormError('Poster image must be 5 MB or smaller.');
                        return;
                      }
                      setFormError('');
                      setPosterFile(f);
                      setRemovePosterFlag(false);
                      setPosterPreview(URL.createObjectURL(f));
                    }}
                  />
                </label>
                {posterPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setPosterFile(null);
                      setPosterPreview(null);
                      setRemovePosterFlag(true);
                    }}
                    className="su-btn-secondary text-xs py-1.5 text-rose-700 border-rose-200"
                  >
                    Remove Image
                  </button>
                )}
              </div>
            </div>
            {posterPreview && (
              <img src={posterPreview} alt="Event Poster Preview" className="h-40 w-full object-cover rounded-lg border border-slate-200 bg-white" />
            )}
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="su-btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="su-btn-primary">{saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Event'}</button>
          </div>
        </form>
      </Modal>

      {/* Assign Coordinators Modal */}
      <Modal
        open={Boolean(coordEvent)}
        onClose={() => setCoordEvent(null)}
        title="Assign Event Coordinators"
        subtitle={coordEvent?.title}
      >
        {coordEvent && (
          <div className="space-y-4">
            <form onSubmit={assignCoordinator} className="grid sm:grid-cols-3 gap-2">
              <select required value={coordUserId} onChange={(e) => setCoordUserId(e.target.value)} className="su-input sm:col-span-2 text-xs">
                <option value="">Select faculty or student…</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.role.toUpperCase()} • {u.prn})
                  </option>
                ))}
              </select>
              <button type="submit" className="su-btn-primary text-xs">Assign</button>
              <input
                value={coordRole}
                onChange={(e) => setCoordRole(e.target.value)}
                placeholder="Role label (e.g. Student Lead)"
                className="su-input sm:col-span-3 text-xs"
              />
            </form>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {(coordEvent.coordinators || []).length === 0 ? (
                <p className="p-4 text-xs text-slate-500">No coordinators assigned yet.</p>
              ) : (
                (coordEvent.coordinators || []).map((c) => (
                  <div key={c.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-bold text-slate-900">{c.full_name}</p>
                      <p className="text-slate-500">{c.assigned_role} • {c.email}</p>
                    </div>
                    <button onClick={() => removeCoordinator(c.id)} className="text-rose-700 hover:bg-rose-50 p-1.5 rounded">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

interface ClubsBranchesProps {
  clubs: Club[];
  branches: Branch[];
  onRefresh: () => Promise<void>;
  toast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export const ClubsAndBranchesPanel: React.FC<ClubsBranchesProps> = ({ clubs, branches, onRefresh, toast }) => {
  const [clubForm, setClubForm] = useState({ code: '', name: '', category: 'Technical & Coding', faculty_advisor: '', student_lead: '', member_count: 30, description: '' });
  const [branchForm, setBranchForm] = useState({ code: '', name: '' });

  const addClub = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/admin/clubs', { method: 'POST', body: JSON.stringify(clubForm) });
      toast('success', 'Club added successfully.');
      setClubForm({ code: '', name: '', category: 'Technical & Coding', faculty_advisor: '', student_lead: '', member_count: 30, description: '' });
      await onRefresh();
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const deleteClub = async (id: number) => {
    if (!window.confirm('Delete this club?')) return;
    await api(`/api/admin/clubs/${id}`, { method: 'DELETE' });
    toast('success', 'Club deleted.');
    await onRefresh();
  };

  const addBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/admin/branches', { method: 'POST', body: JSON.stringify(branchForm) });
      toast('success', 'New branch added! It is now available in Student Registration.');
      setBranchForm({ code: '', name: '' });
      await onRefresh();
    } catch (err: any) {
      toast('error', err.message);
    }
  };

  const toggleBranch = async (b: Branch) => {
    await api(`/api/admin/branches/${b.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !b.is_active }),
    });
    toast('success', `${b.code} ${b.is_active ? 'deactivated' : 'activated'}.`);
    await onRefresh();
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      {/* Clubs */}
      <div className="lg:col-span-7 space-y-4">
        <h2 className="text-lg font-bold text-[#1B365D]">Clubs & Committees ({clubs.length})</h2>
        <form onSubmit={addClub} className="su-card p-4 grid sm:grid-cols-2 gap-3 text-xs">
          <input required placeholder="Club Code (e.g. SU-ROB)" value={clubForm.code} onChange={(e) => setClubForm({ ...clubForm, code: e.target.value.toUpperCase() })} className="su-input text-xs" />
          <input required placeholder="Club Name" value={clubForm.name} onChange={(e) => setClubForm({ ...clubForm, name: e.target.value })} className="su-input text-xs" />
          <input placeholder="Faculty Advisor" value={clubForm.faculty_advisor} onChange={(e) => setClubForm({ ...clubForm, faculty_advisor: e.target.value })} className="su-input text-xs" />
          <input placeholder="Student Lead" value={clubForm.student_lead} onChange={(e) => setClubForm({ ...clubForm, student_lead: e.target.value })} className="su-input text-xs" />
          <input placeholder="Description" value={clubForm.description} onChange={(e) => setClubForm({ ...clubForm, description: e.target.value })} className="su-input sm:col-span-2 text-xs" />
          <div className="sm:col-span-2 flex justify-end">
            <button type="submit" className="su-btn-primary text-xs py-2"><Plus className="w-3.5 h-3.5" /> Add Club</button>
          </div>
        </form>
        <div className="space-y-2.5">
          {clubs.map((c) => (
            <div key={c.id} className="su-card p-4 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#1B365D]/10 px-2 py-0.5 text-[11px] font-bold text-[#1B365D]">{c.code}</span>
                  <h3 className="text-sm font-bold text-slate-900">{c.name}</h3>
                </div>
                <p className="text-xs text-slate-600 mt-1">{c.description}</p>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Advisor: <strong>{c.faculty_advisor}</strong> • Lead: <strong>{c.student_lead}</strong> • {c.member_count} members
                </p>
              </div>
              <button onClick={() => deleteClub(c.id)} className="text-rose-700 hover:bg-rose-50 p-1.5 rounded">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Configurable Branches */}
      <div className="lg:col-span-5 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#1B365D]">Integrated B.Tech Branches</h2>
          <p className="text-xs text-slate-500">CSE and AIML are core branches; add or toggle additional branches shown during registration.</p>
        </div>
        <form onSubmit={addBranch} className="su-card p-4 space-y-3">
          <div className="flex gap-2">
            <input required placeholder="Code (e.g. ROB)" value={branchForm.code} onChange={(e) => setBranchForm({ ...branchForm, code: e.target.value.toUpperCase() })} className="su-input w-28 text-xs font-mono" />
            <input required placeholder="Full Branch Name" value={branchForm.name} onChange={(e) => setBranchForm({ ...branchForm, name: e.target.value })} className="su-input flex-1 text-xs" />
          </div>
          <button type="submit" className="su-btn-primary w-full text-xs py-2"><Building2 className="w-3.5 h-3.5" /> Add Configurable Branch</button>
        </form>
        <div className="su-card divide-y divide-slate-100">
          {branches.map((b) => (
            <div key={b.id} className="p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {b.code}{' '}
                  {b.is_core ? <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">CORE</span> : null}
                </p>
                <p className="text-xs text-slate-600">{b.name}</p>
              </div>
              <button
                onClick={() => toggleBranch(b)}
                className="text-[#1B365D] hover:opacity-80"
                title={b.is_active ? 'Disable branch' : 'Enable branch'}
              >
                {b.is_active ? <ToggleRight className="w-7 h-7 text-emerald-600" /> : <ToggleLeft className="w-7 h-7 text-slate-400" />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
