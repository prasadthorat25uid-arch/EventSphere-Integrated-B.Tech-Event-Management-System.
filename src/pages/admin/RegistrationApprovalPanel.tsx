import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  Search,
  Award,
  MessageCircle,
  Download,
  QrCode,
  ShieldAlert,
  ExternalLink,
  Check,
} from 'lucide-react';
import { api } from '../../api';
import type { EventItem } from '../../types';
import { StatusBadge, StatCard, Modal } from '../../components/Ui';

export const RegistrationApprovalPanel: React.FC<{
  events: EventItem[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ events, toast }) => {
  const [rows, setRows] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [eventId, setEventId] = useState('all');
  const [department, setDepartment] = useState('all');
  const [status, setStatus] = useState('all');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [qrPreview, setQrPreview] = useState<any>(null);

  const load = useCallback(async () => {
    const q = new URLSearchParams();
    if (search.trim()) q.set('search', search.trim());
    if (eventId !== 'all') q.set('event_id', eventId);
    if (department !== 'all') q.set('department', department);
    if (status !== 'all') q.set('approval_status', status);
    try {
      const res = await api<{ registrations: any[]; summary: any }>(`/api/admin/event-registrations?${q.toString()}`);
      setRows(res.registrations);
      setSummary(res.summary);
    } catch (e: any) {
      toast('error', e.message);
    }
  }, [search, eventId, department, status, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const approve = async (id: number) => {
    setBusyId(id);
    try {
      const res = await api<{ pass_id: string }>(`/api/admin/event-registrations/${id}/approve`, { method: 'POST' });
      toast('success', `Approved! Event Pass PDF & QR (${res.pass_id}) generated. Ready to share on WhatsApp.`);
      await load();
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (id: number) => {
    const note = window.prompt('Reason for rejection:');
    if (note === null) return;
    await api(`/api/admin/event-registrations/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ note: note || 'Did not meet eligibility criteria.' }),
    });
    toast('info', 'Registration rejected.');
    await load();
  };

  const markWaStatus = async (passId: string, waStatus: 'MANUALLY_SENT' | 'DELIVERY_NOT_CONFIRMED') => {
    try {
      await api(`/api/admin/event-passes/${encodeURIComponent(passId)}/whatsapp-status`, {
        method: 'POST',
        body: JSON.stringify({ status: waStatus }),
      });
      toast('success', `WhatsApp pass status marked as ${waStatus.replace(/_/g, ' ')}.`);
      await load();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const revokePass = async (passId: string) => {
    const reason = window.prompt('Reason for revoking this event pass:');
    if (reason === null) return;
    await api(`/api/admin/event-passes/${encodeURIComponent(passId)}/revoke`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    toast('info', `Event Pass ${passId} revoked.`);
    await load();
  };

  const regeneratePass = async (passId: string) => {
    if (!window.confirm(`Regenerate QR token and PDF for ${passId}?`)) return;
    await api(`/api/admin/event-passes/${encodeURIComponent(passId)}/regenerate`, { method: 'POST' });
    toast('success', `Event Pass ${passId} regenerated with fresh QR code.`);
    await load();
  };

  const departments = Array.from(new Set(rows.map((r) => r.department).filter(Boolean)));

  return (
    <div className="space-y-5">
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total Registrations" value={summary.total} icon={<Award className="w-5 h-5" />} accent="navy" />
          <StatCard label="Pending Approval" value={summary.pendingApproval} icon={<RefreshCw className="w-5 h-5" />} accent="gold" />
          <StatCard label="Approved Passes" value={summary.approved} icon={<CheckCircle2 className="w-5 h-5" />} accent="emerald" />
          <StatCard label="Rejected" value={summary.rejected} icon={<XCircle className="w-5 h-5" />} accent="rose" />
        </div>
      )}

      <div className="su-card p-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or PRN…" className="su-input pl-9 text-xs" />
        </div>
        <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="su-input text-xs">
          <option value="all">All Events</option>
          {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
        </select>
        <select value={department} onChange={(e) => setDepartment(e.target.value)} className="su-input text-xs">
          <option value="all">All Departments</option>
          {departments.map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="su-input text-xs">
          <option value="all">All Statuses</option>
          <option value="pending_approval">PENDING_APPROVAL</option>
          <option value="approved">APPROVED</option>
          <option value="rejected">REJECTED</option>
          <option value="cancelled">CANCELLED</option>
        </select>
      </div>

      <div className="su-card overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Student & WhatsApp</th>
              <th className="px-3 py-3">PRN & Branch</th>
              <th className="px-3 py-3">Event</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Event Pass & WhatsApp Delivery</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No registrations match your filter.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{r.full_name}</p>
                  <p className="text-[11px] text-slate-500">{r.email}</p>
                  <p className="text-[11px] font-mono text-emerald-700">WA: +91 {r.contact_number}</p>
                </td>
                <td className="px-3 py-3">
                  <p className="font-mono font-bold text-[#1B365D]">{r.prn_number}</p>
                  <p className="text-[11px] text-slate-500">{r.branch} • {r.department}</p>
                </td>
                <td className="px-3 py-3">
                  <p className="font-medium text-slate-800">{r.event_title}</p>
                  <p className="text-[10px] text-slate-400">{r.event_date}</p>
                </td>
                <td className="px-3 py-3">
                  <StatusBadge
                    status={r.registration_status === 'cancelled' && r.approval_status !== 'rejected' ? 'cancelled' : r.approval_status === 'approved' ? 'approved' : r.approval_status === 'rejected' ? 'rejected' : 'pending'}
                    label={r.registration_status === 'cancelled' && r.approval_status !== 'rejected' ? 'CANCELLED' : r.approval_status === 'pending_approval' ? 'PENDING_APPROVAL' : r.approval_status.toUpperCase()}
                  />
                  {r.participation_status && (
                    <span className="block mt-1 text-[10px] font-bold text-[#1B365D]">{r.participation_status}</span>
                  )}
                </td>
                <td className="px-3 py-3 space-y-1">
                  {r.pass_id ? (
                    <>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-emerald-700">{r.pass_id}</span>
                        {r.pass_status === 'REVOKED' && (
                          <span className="rounded bg-rose-100 text-rose-700 px-1.5 py-0.5 text-[9px] font-bold">REVOKED</span>
                        )}
                      </div>
                      <span className="block text-[10px] font-semibold text-slate-600">
                        WA: {(r.pass_whatsapp_status || r.whatsapp_pass_status || 'WHATSAPP_READY').replace(/_/g, ' ')}
                      </span>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {r.signed_pass_pdf_url && (
                          <a href={r.signed_pass_pdf_url} target="_blank" rel="noreferrer" className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 text-[#1B365D] hover:bg-slate-200 inline-flex items-center gap-0.5">
                            <Download className="w-3 h-3" /> PDF
                          </a>
                        )}
                        {r.signed_pass_qr_url && (
                          <button onClick={() => setQrPreview(r)} className="rounded px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 text-[#1B365D] hover:bg-slate-200 inline-flex items-center gap-0.5">
                            <QrCode className="w-3 h-3" /> QR
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <span className="text-slate-400">Not generated</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-1 space-y-1">
                  {r.approval_status !== 'approved' && (
                    <button
                      onClick={() => approve(r.id)}
                      disabled={busyId === r.id}
                      className="rounded px-2.5 py-1 text-[10px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> {busyId === r.id ? 'Generating…' : 'Approve & Generate Pass'}
                    </button>
                  )}
                  {r.approval_status === 'pending_approval' && (
                    <button onClick={() => reject(r.id)} className="rounded px-2 py-1 text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100">
                      Reject
                    </button>
                  )}
                  {r.approval_status === 'approved' && r.pass_id && (
                    <div className="flex flex-wrap justify-end gap-1">
                      {r.whatsapp_pass_url && r.pass_status !== 'REVOKED' && (
                        <a
                          href={r.whatsapp_pass_url}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded px-2 py-1 text-[10px] font-bold bg-[#25D366] text-white hover:bg-[#1fb85a] inline-flex items-center gap-1"
                        >
                          <MessageCircle className="w-3 h-3" /> Send Event Pass on WhatsApp <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                      {r.pass_whatsapp_status !== 'MANUALLY_SENT' && (
                        <button
                          onClick={() => markWaStatus(r.pass_id, 'MANUALLY_SENT')}
                          className="rounded px-2 py-1 text-[10px] font-bold bg-blue-50 text-[#1B365D] hover:bg-blue-100 inline-flex items-center gap-0.5"
                        >
                          <Check className="w-3 h-3" /> Mark Sent
                        </button>
                      )}
                      <button
                        onClick={() => markWaStatus(r.pass_id, 'DELIVERY_NOT_CONFIRMED')}
                        className="rounded px-2 py-1 text-[10px] font-bold bg-amber-50 text-amber-800 hover:bg-amber-100"
                      >
                        Not Confirmed
                      </button>
                      {r.pass_status === 'REVOKED' ? (
                        <button onClick={() => regeneratePass(r.pass_id)} className="rounded px-2 py-1 text-[10px] font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100">
                          Regenerate
                        </button>
                      ) : (
                        <button onClick={() => revokePass(r.pass_id)} className="rounded p-1 text-rose-600 hover:bg-rose-50" title="Revoke Pass">
                          <ShieldAlert className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(qrPreview)}
        onClose={() => setQrPreview(null)}
        title={`Event Pass: ${qrPreview?.pass_id || ''}`}
        subtitle={`${qrPreview?.full_name || ''} (${qrPreview?.prn_number || ''}) • ${qrPreview?.event_title || ''}`}
        maxWidth="max-w-sm"
      >
        {qrPreview && (
          <div className="space-y-4 text-center">
            <img src={qrPreview.signed_pass_qr_url} alt="QR Code" className="w-56 h-56 mx-auto border border-slate-200 rounded-xl p-2 bg-white" />
            <p className="text-xs font-mono text-slate-600 break-all">{qrPreview.qr_token}</p>
            <div className="flex gap-2">
              <a href={qrPreview.signed_pass_pdf_url} target="_blank" rel="noreferrer" className="su-btn-primary flex-1 text-xs">
                <Download className="w-4 h-4" /> Download PDF
              </a>
              <a href={qrPreview.whatsapp_pass_url} target="_blank" rel="noreferrer" className="su-btn-secondary flex-1 text-xs text-emerald-700 border-emerald-200">
                <MessageCircle className="w-4 h-4" /> WhatsApp
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
