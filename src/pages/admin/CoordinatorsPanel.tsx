import React, { useCallback, useEffect, useState } from 'react';
import { UserPlus, Trash2, ToggleLeft, ToggleRight, CheckSquare, Square } from 'lucide-react';
import { api } from '../../api';
import type { EventItem } from '../../types';
import { StatusBadge } from '../../components/Ui';

interface Props {
  events: EventItem[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}

export const CoordinatorsPanel: React.FC<Props> = ({ events, toast }) => {
  const [coordinators, setCoordinators] = useState<any[]>([]);
  const [form, setForm] = useState({ full_name: '', email: '', mobile: '', designation: 'Event Coordinator', password: '' });
  const [assignEvent, setAssignEvent] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await api<{ coordinators: any[] }>('/api/admin/coordinators');
      setCoordinators(res.coordinators);
    } catch (e: any) {
      toast('error', e.message);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const createCoordinator = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/admin/coordinators/create', { method: 'POST', body: JSON.stringify(form) });
      toast('success', `Coordinator account created for ${form.full_name}.`);
      setForm({ full_name: '', email: '', mobile: '', designation: 'Event Coordinator', password: '' });
      await load();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const toggleActive = async (c: any) => {
    await api(`/api/admin/users/${c.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: !c.is_active }),
    });
    toast('success', `${c.full_name} ${c.is_active ? 'deactivated' : 'activated'}.`);
    await load();
  };

  const assignToEvent = async (userId: number) => {
    const evId = assignEvent[userId];
    if (!evId) return;
    await api('/api/admin/coordinators', {
      method: 'POST',
      body: JSON.stringify({ event_id: Number(evId), user_id: userId, assigned_role: 'Event Coordinator' }),
    });
    toast('success', 'Event assigned.');
    await load();
  };

  const removeAssignment = async (assignId: number) => {
    await api(`/api/admin/coordinators/${assignId}`, { method: 'DELETE' });
    toast('success', 'Assignment removed.');
    await load();
  };

  const togglePerm = async (a: any, key: 'can_scan_attendance' | 'can_manage_certs' | 'can_view_reports') => {
    await api(`/api/admin/coordinators/${a.id}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify({
        can_scan_attendance: key === 'can_scan_attendance' ? !a.can_scan_attendance : Boolean(a.can_scan_attendance),
        can_manage_certs: key === 'can_manage_certs' ? !a.can_manage_certs : Boolean(a.can_manage_certs),
        can_view_reports: key === 'can_view_reports' ? !a.can_view_reports : Boolean(a.can_view_reports),
      }),
    });
    toast('success', 'Permissions updated.');
    await load();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={createCoordinator} className="su-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-[#1B365D] flex items-center gap-1.5">
          <UserPlus className="w-4 h-4 text-[#D97706]" /> Create New Event Coordinator Account
        </h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
          <input required placeholder="Full Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="su-input text-xs" />
          <input required type="email" placeholder="Official Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="su-input text-xs" />
          <input placeholder="Mobile (10 digits)" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/\D/g, '').slice(0, 10) })} className="su-input text-xs" />
          <input required type="password" minLength={6} placeholder="Initial Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="su-input text-xs" />
          <button type="submit" className="su-btn-primary text-xs">Create Coordinator</button>
        </div>
      </form>

      <div className="space-y-4">
        {coordinators.map((c) => (
          <div key={c.id} className="su-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h4 className="font-bold text-slate-900">{c.full_name}</h4>
                  <StatusBadge status={c.is_active ? 'approved' : 'rejected'} label={c.is_active ? 'Active' : 'Deactivated'} />
                </div>
                <p className="text-xs text-slate-500">{c.email} • {c.designation}</p>
              </div>
              <button onClick={() => toggleActive(c)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                {c.is_active ? <ToggleRight className="w-7 h-7 text-emerald-600" /> : <ToggleLeft className="w-7 h-7 text-slate-400" />}
                {c.is_active ? 'Active' : 'Disabled'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={assignEvent[c.id] || ''}
                onChange={(e) => setAssignEvent({ ...assignEvent, [c.id]: e.target.value })}
                className="su-input text-xs max-w-sm"
              >
                <option value="">Assign an event…</option>
                {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
              </select>
              <button onClick={() => assignToEvent(c.id)} className="su-btn-secondary text-xs py-2">Assign Event</button>
            </div>

            {c.assignments?.length > 0 && (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                {c.assignments.map((a: any) => (
                  <div key={a.id} className="p-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-[#1B365D]">{a.event_title}</p>
                      <p className="text-[11px] text-slate-500">{a.event_date}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      {([
                        ['can_scan_attendance', 'Scan QR'],
                        ['can_manage_certs', 'Certs'],
                        ['can_view_reports', 'Reports'],
                      ] as const).map(([key, label]) => (
                        <button key={key} onClick={() => togglePerm(a, key)} className="inline-flex items-center gap-1 font-semibold text-slate-700">
                          {a[key] ? <CheckSquare className="w-4 h-4 text-emerald-600" /> : <Square className="w-4 h-4 text-slate-400" />}
                          {label}
                        </button>
                      ))}
                      <button onClick={() => removeAssignment(a.id)} className="text-rose-700 hover:bg-rose-50 p-1 rounded">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
