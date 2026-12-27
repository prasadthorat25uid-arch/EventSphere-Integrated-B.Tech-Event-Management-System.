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

  const emptyForm = {
    title: '',
    category: categories[0] || 'Technical Events',
    description: '',
    venue: '',
    event_date: '2027-03-10',
    start_time: '10:00',
    end_time: '13:00',
    registration_deadline: '2027-03-08',
    max_participants: 100,
    club_id: '',
    eligible_branches: branches.map((b) => b.code),
    eligible_semesters: [1, 2, 3, 4, 5, 6, 7, 8],
    accent_color: '#1B365D',
    certificate_signatory_name: 'Sachin Babulal Jadhav',
    certificate_signatory_title: 'Head of Department of Integrated Bachelor of Technology',
    status: 'published',
  };
  const [form, setForm] = useState<any>(emptyForm);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setModalOpen(true);
  };

  const openEdit = (ev: EventItem) => {
    setEditing(ev);
    setForm({
      title: ev.title,
      category: ev.category,
      description: ev.description,
      venue: ev.venue,
      event_date: ev.event_date,
      start_time: ev.start_time,
      end_time: ev.end_time,
      registration_deadline: ev.registration_deadline,
      max_participants: ev.max_participants,
      club_id: ev.club_id ? String(ev.club_id) : '',
      eligible_branches: ev.eligible_branches || [],
      eligible_semesters: ev.eligible_semesters || [],
      accent_color: ev.accent_color || '#1B365D',
      certificate_signatory_name: ev.certificate_signatory_name || 'Sachin Babulal Jadhav',
      certificate_signatory_title: ev.certificate_signatory_title || 'Head of Department of Integrated Bachelor of Technology',
      status: ev.status,
    });
    setModalOpen(true);
  };

  const saveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await api(`/api/admin/events/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        toast('success', 'Event updated successfully.');
      } else {
        await api('/api/admin/events', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        toast('success', 'Department event published!');
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err: any) {
      toast('error', err.message || 'Could not save event.');
    }
  };

  const quickStatus = async (ev: EventItem, nextStatus: 'published' | 'draft' | 'completed') => {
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
    if (!window.confirm('Delete this event and all associated records?')) return;
    try {
      await api(`/api/admin/events/${id}`, { method: 'DELETE' });
      toast('success', 'Event deleted.');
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
      const updated = (await api<{ events: EventItem[] }>('/api/events')).events.find(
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#1B365D]">Department Events ({events.length})</h2>
          <p className="text-xs text-slate-500">Publish events, assign coordinators, and upload event-specific certificate templates.</p>
        </div>
        <button onClick={openCreate} className="su-btn-primary text-xs">
          <Plus className="w-4 h-4" /> Publish New Event
        </button>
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
            {events.map((ev) => (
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
                  {ev.status === 'draft' && (
                    <button onClick={() => quickStatus(ev, 'published')} className="rounded px-2 py-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100">Publish</button>
                  )}
                  {ev.status === 'published' && (
                    <>
                      <button onClick={() => quickStatus(ev, 'draft')} className="rounded px-2 py-1 text-[10px] font-bold bg-slate-100 text-slate-700 hover:bg-slate-200">Unpublish</button>
                      <button onClick={() => quickStatus(ev, 'completed')} className="rounded px-2 py-1 text-[10px] font-bold bg-blue-50 text-[#1B365D] hover:bg-blue-100">Complete</button>
                    </>
                  )}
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
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Event Title *</label>
            <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="su-input" />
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
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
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
          <div className="sm:col-span-2 flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="su-btn-secondary">Cancel</button>
            <button type="submit" className="su-btn-primary">{editing ? 'Save Changes' : 'Publish Event'}</button>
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
