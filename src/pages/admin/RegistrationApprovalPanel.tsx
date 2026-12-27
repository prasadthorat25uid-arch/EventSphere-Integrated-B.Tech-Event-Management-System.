import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle, RefreshCw, Search, Mail, Award } from 'lucide-react';
import { api } from '../../api';
import type { EventItem } from '../../types';
import { StatusBadge, StatCard } from '../../components/Ui';

export const RegistrationApprovalPanel: React.FC<{
  events: EventItem[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ events, toast }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [eventId, setEventId] = useState('all');
  const [status, setStatus] = useState('all');

  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (search.trim()) q.set('search', search.trim());
    if (eventId !== 'all') q.set('event_id', eventId);
    if (status !== 'all') q.set('approval_status', status);
    try {
      const res = await api<{ registrations: any[]; summary: any }>(`/api/admin/event-registrations?${q.toString()}`);
      setRows(res.registrations);
      setSummary(res.summary);
    } catch (e: any) {
      toast('error', e.message);
    }
  }, [search, eventId, status, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (id: number) => {
    try {
      const res = await api<{ pass_id: string; pass_sms_status?: string; pass_sms_error?: string }>(`/api/admin/event-registrations/${id}/approve`, { method: 'POST' });
      const smsMsg = res.pass_sms_status === 'sent' ? 'SMS sent!' : `SMS status: ${res.pass_sms_status || 'failed'} (${res.pass_sms_error || 'gateway not configured'}).`;
      toast(res.pass_sms_status === 'sent' ? 'success' : 'info', `Approved! Pass ${res.pass_id} generated. ${smsMsg}`);
      await load();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const reject = async (id: number) => {
    const note = window.prompt('Reason for rejection:') || 'Did not meet eligibility criteria.';
    await api(`/api/admin/event-registrations/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    });
    toast('info', 'Registration rejected.');
    await load();
  };

  const retrySms = async (id: number) => {
    try {
      const res = await api<{ success: boolean; pass_sms_status: string; error?: string }>(`/api/admin/event-registrations/${id}/retry-sms`, { method: 'POST' });
      toast(res.success ? 'success' : 'error', res.success ? 'Event pass SMS re-sent.' : (res.error || 'SMS retry failed.'));
      await load();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  return (
    <div className="space-y-5">
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Registrations" value={summary.total} icon={<Mail className="w-5 h-5" />} accent="navy" />
          <StatCard label="Pending Approval" value={summary.pendingApproval} icon={<RefreshCw className="w-5 h-5" />} accent="gold" />
          <StatCard label="Approved Passes" value={summary.approved} icon={<Award className="w-5 h-5" />} accent="emerald" />
          <StatCard label="Rejected" value={summary.rejected} icon={<XCircle className="w-5 h-5" />} accent="rose" />
        </div>
      )}

      <div className="su-card p-4 grid sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, PRN, event, dept…" className="su-input pl-9 text-xs" />
        </div>
        <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="su-input text-xs">
          <option value="all">All Events</option>
          {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="su-input text-xs">
          <option value="all">All Approval Statuses</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
      </div>

      <div className="su-card overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Student & Contact</th>
              <th className="px-3 py-3">PRN & Branch</th>
              <th className="px-3 py-3">Event</th>
              <th className="px-3 py-3">Approval</th>
              <th className="px-3 py-3">Pass & Email</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{r.full_name}</p>
                  <p className="text-[11px] text-slate-500">{r.email} • {r.contact_number}</p>
                </td>
                <td className="px-3 py-3">
                  <p className="font-mono font-bold text-[#1B365D]">{r.prn_number}</p>
                  <p className="text-[11px] text-slate-500">{r.branch} • {r.department}</p>
                </td>
                <td className="px-3 py-3 font-medium text-slate-800">{r.event_title}</td>
                <td className="px-3 py-3">
                  <StatusBadge
                    status={r.approval_status === 'approved' ? 'approved' : r.approval_status === 'rejected' ? 'rejected' : 'pending'}
                    label={r.approval_status.replace(/_/g, ' ')}
                  />
                </td>
                <td className="px-3 py-3">
                  {r.pass_id ? (
                    <div>
                      <span className="font-mono text-[11px] font-bold text-emerald-700">{r.pass_id}</span>
                      <span className={`block text-[10px] ${r.pass_sms_status === 'failed' ? 'text-rose-600' : 'text-slate-500'}`}>SMS: {r.pass_sms_status || 'pending'}</span>
                    </div>
                  ) : (
                    <span className="text-slate-400">Not generated</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  {r.approval_status !== 'approved' && (
                    <button onClick={() => approve(r.id)} className="rounded px-2 py-1 text-[10px] font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100">
                      <CheckCircle2 className="w-3.5 h-3.5 inline mr-0.5" /> Approve & Issue Pass
                    </button>
                  )}
                  {r.approval_status === 'pending_approval' && (
                    <button onClick={() => reject(r.id)} className="rounded px-2 py-1 text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100">
                      Reject
                    </button>
                  )}
                  {r.approval_status === 'approved' && r.pass_sms_status === 'failed' && (
                    <button onClick={() => retrySms(r.id)} className="rounded p-1.5 text-amber-700 hover:bg-amber-50" title="Retry Pass SMS">
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
