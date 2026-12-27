import React, { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  CheckCircle2,
  Download,
  MessageCircle,
  ExternalLink,
  Search,
  Check,
  FileBadge,
  AlertCircle,
} from 'lucide-react';
import { api } from '../../api';
import type { EventItem } from '../../types';
import { StatusBadge, EmptyState } from '../../components/Ui';

export const ManualCertificatesPanel: React.FC<{
  events: EventItem[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ events, toast }) => {
  const [selectedEventId, setSelectedEventId] = useState<string>(events[0]?.id ? String(events[0].id) : '');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploadingId, setUploadingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!selectedEventId) return;
    setLoading(true);
    try {
      const q = new URLSearchParams({ event_id: selectedEventId });
      if (search.trim()) q.set('search', search.trim());
      const res = await api<{ students: any[] }>(`/api/admin/manual-certs?${q.toString()}`);
      setRows(res.students);
    } catch (e: any) {
      toast('error', e.message || 'Could not load certificate records.');
    } finally {
      setLoading(false);
    }
  }, [selectedEventId, search, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const uploadPdf = async (reg: any, file: File) => {
    if (file.type !== 'application/pdf') {
      toast('error', 'Only original PDF (.pdf) files are allowed.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast('error', 'Certificate PDF must be 10 MB or smaller.');
      return;
    }
    setUploadingId(reg.registration_id);
    const fd = new FormData();
    fd.append('event_id', String(reg.event_id));
    fd.append('registration_id', String(reg.registration_id));
    fd.append('certificate', file);
    try {
      await api('/api/admin/manual-certs/upload', { method: 'POST', body: fd });
      toast('success', `Original certificate PDF uploaded for ${reg.full_name} (${reg.prn_number}).`);
      await load();
    } catch (e: any) {
      toast('error', e.message || 'Upload failed.');
    } finally {
      setUploadingId(null);
    }
  };

  const approveCert = async (certId: number) => {
    await api(`/api/admin/manual-certs/${certId}/approve`, { method: 'POST' });
    toast('success', 'Certificate approved and marked WhatsApp Ready.');
    await load();
  };

  const rejectCert = async (certId: number) => {
    const reason = window.prompt('Reason for rejecting this certificate PDF:');
    if (reason === null) return;
    await api(`/api/admin/manual-certs/${certId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || 'Incorrect PDF uploaded.' }),
    });
    toast('info', 'Certificate PDF rejected. Please replace with the correct file.');
    await load();
  };

  const markWaStatus = async (certId: number, status: 'MANUALLY_SENT' | 'DELIVERY_NOT_CONFIRMED') => {
    await api(`/api/admin/manual-certs/${certId}/whatsapp-status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    toast('success', `Certificate delivery status updated to ${status.replace(/_/g, ' ')}.`);
    await load();
  };

  if (events.length === 0) {
    return <EmptyState icon={<FileBadge className="w-8 h-8" />} title="No events yet" description="Create and complete an event first." />;
  }

  return (
    <div className="space-y-5">
      <div className="su-card p-5 border-l-4 border-l-[#1B365D] space-y-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#D97706]">
            Manual Original Certificate PDF Management • event-certificates Bucket
          </p>
          <p className="text-xs text-slate-600 mt-0.5">
            Upload the original personalized PDF exactly as issued (never modified or regenerated). Only students with <strong>PRESENT</strong> attendance and <strong>APPROVED</strong> feedback are eligible.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <select value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)} className="su-input text-xs">
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                [{ev.status.toUpperCase()}] {ev.title} ({ev.event_date})
              </option>
            ))}
          </select>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student name or PRN…" className="su-input pl-9 text-xs" />
          </div>
        </div>
      </div>

      <div className="su-card overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Student & PRN</th>
              <th className="px-3 py-3">Eligibility</th>
              <th className="px-3 py-3">Original PDF</th>
              <th className="px-3 py-3">Delivery Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">Loading students…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No students found for this event.</td></tr>
            ) : rows.map((r) => (
              <tr key={r.registration_id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{r.full_name}</p>
                  <p className="font-mono text-[11px] text-[#1B365D]">{r.prn_number}</p>
                  <p className="text-[10px] font-mono text-emerald-700">WA: +91 {r.contact_number}</p>
                </td>
                <td className="px-3 py-3 space-y-1">
                  <span className="block text-[10px]">Attendance: <strong>{r.attendance_status.toUpperCase()}</strong></span>
                  <span className="block text-[10px]">Feedback: <strong>{(r.feedback_status || 'NOT_SUBMITTED').toUpperCase()}</strong></span>
                  <span className="block text-[10px] font-bold text-[#1B365D]">{r.participation_status || 'REGISTERED'}</span>
                </td>
                <td className="px-3 py-3">
                  {r.cert_id ? (
                    <div className="space-y-1">
                      <p className="font-medium text-slate-800 truncate max-w-[180px]">{r.original_filename}</p>
                      <a href={r.signed_cert_pdf_url} target="_blank" rel="noreferrer" className="rounded px-2 py-0.5 text-[10px] font-bold bg-slate-100 text-[#1B365D] hover:bg-slate-200 inline-flex items-center gap-1">
                        <Download className="w-3 h-3" /> Preview / Download
                      </a>
                    </div>
                  ) : (
                    <span className="text-slate-400">NOT_UPLOADED</span>
                  )}
                </td>
                <td className="px-3 py-3">
                  <StatusBadge
                    status={r.cert_whatsapp_status === 'MANUALLY_SENT' ? 'approved' : r.cert_whatsapp_status === 'DELIVERY_NOT_CONFIRMED' ? 'rejected' : r.cert_id ? 'pending' : 'draft'}
                    label={(r.cert_whatsapp_status || 'NOT_UPLOADED').replace(/_/g, ' ')}
                  />
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-1 space-y-1">
                  {r.eligible ? (
                    <label className="rounded px-2 py-1 text-[10px] font-bold bg-[#1B365D] text-white hover:bg-[#132847] inline-flex items-center gap-1 cursor-pointer">
                      <Upload className="w-3 h-3" />
                      {uploadingId === r.registration_id ? 'Uploading…' : r.cert_id ? 'Replace PDF' : 'Upload PDF'}
                      <input type="file" accept="application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && uploadPdf(r, e.target.files[0])} />
                    </label>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 font-semibold">
                      <AlertCircle className="w-3 h-3" /> Needs Present + Approved FB
                    </span>
                  )}
                  {r.cert_id && r.cert_approval_status !== 'approved' && (
                    <>
                      <button onClick={() => approveCert(r.cert_id)} className="rounded px-2 py-1 text-[10px] font-bold bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" /> Approve
                      </button>
                      <button onClick={() => rejectCert(r.cert_id)} className="rounded px-2 py-1 text-[10px] font-bold bg-rose-50 text-rose-700 hover:bg-rose-100">
                        Reject
                      </button>
                    </>
                  )}
                  {r.cert_id && r.cert_approval_status === 'approved' && (
                    <div className="flex flex-wrap justify-end gap-1 pt-1">
                      <a href={r.whatsapp_cert_url} target="_blank" rel="noreferrer" className="rounded px-2 py-1 text-[10px] font-bold bg-[#25D366] text-white hover:bg-[#1fb85a] inline-flex items-center gap-1">
                        <MessageCircle className="w-3 h-3" /> Send Certificate on WhatsApp <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      {r.cert_whatsapp_status !== 'MANUALLY_SENT' && (
                        <button onClick={() => markWaStatus(r.cert_id, 'MANUALLY_SENT')} className="rounded px-2 py-1 text-[10px] font-bold bg-blue-50 text-[#1B365D] hover:bg-blue-100 inline-flex items-center gap-0.5">
                          <Check className="w-3 h-3" /> Mark Sent
                        </button>
                      )}
                      <button onClick={() => markWaStatus(r.cert_id, 'DELIVERY_NOT_CONFIRMED')} className="rounded px-2 py-1 text-[10px] font-bold bg-amber-50 text-amber-800 hover:bg-amber-100">
                        Not Confirmed
                      </button>
                    </div>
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
