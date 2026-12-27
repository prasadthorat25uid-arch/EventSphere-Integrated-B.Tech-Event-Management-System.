import React, { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  Send,
  RefreshCw,
  Eye,
  FileUp,
  CheckCircle2,
  AlertCircle,
  Clock,
  Mail,
} from 'lucide-react';
import { api } from '../../api';
import type { EventItem } from '../../types';
import { StatusBadge, StatCard, EmptyState } from '../../components/Ui';

interface Props {
  events: EventItem[];
  onRefreshEvents: () => Promise<void>;
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}

export const PostEventPanel: React.FC<Props> = ({ events, onRefreshEvents, toast }) => {
  const completedFirst = [...events].sort((a, b) =>
    a.status === 'completed' && b.status !== 'completed' ? -1 : b.status === 'completed' && a.status !== 'completed' ? 1 : 0
  );
  const [selectedEventId, setSelectedEventId] = useState<string>(completedFirst[0]?.id ? String(completedFirst[0].id) : '');
  const [data, setData] = useState<{ event: any; summary: any; students: any[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [bulkReport, setBulkReport] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const loadPostEvent = useCallback(async (evId: string) => {
    if (!evId) return;
    setLoading(true);
    try {
      const res = await api(`/api/admin/post-event/${evId}`);
      setData(res);
    } catch (e: any) {
      toast('error', e.message || 'Failed to load post-event records.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (selectedEventId) loadPostEvent(selectedEventId);
  }, [selectedEventId, loadPostEvent]);

  const markCompleted = async () => {
    if (!selectedEventId) return;
    try {
      await api(`/api/admin/events/${selectedEventId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'completed' }),
      });
      toast('success', 'Event marked as Completed. Post-Event Management is active.');
      await onRefreshEvents();
      await loadPostEvent(selectedEventId);
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const uploadSingle = async (prn: string, file: File) => {
    const fd = new FormData();
    fd.append('prn_number', prn);
    fd.append('file', file);
    try {
      const res = await api(`/api/admin/post-event/${selectedEventId}/certificates/upload`, {
        method: 'POST',
        body: fd,
      });
      toast('success', `${res.replaced ? 'Replaced' : 'Uploaded'} original PDF for ${prn}.`);
      await loadPostEvent(selectedEventId);
    } catch (e: any) {
      toast('error', e.message || 'Upload failed.');
    }
  };

  const uploadBulk = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy(true);
    setBulkReport(null);
    const fd = new FormData();
    Array.from(files).forEach((f) => fd.append('files', f));
    try {
      const res = await api(`/api/admin/post-event/${selectedEventId}/certificates/bulk-upload`, {
        method: 'POST',
        body: fd,
      });
      setBulkReport(res);
      toast('success', `Matched ${res.matchedCount} PDF(s); ${res.unmatchedCount} unmatched.`);
      await loadPostEvent(selectedEventId);
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const deliverSingle = async (certId: number) => {
    try {
      await api(`/api/admin/post-event/certificates/${certId}/deliver`, { method: 'POST' });
      toast('success', 'Original certificate PDF delivered to registered student email.');
      await loadPostEvent(selectedEventId);
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const retryFailed = async (certId: number) => {
    try {
      await api(`/api/admin/post-event/certificates/${certId}/retry`, { method: 'POST' });
      toast('success', 'Retry succeeded — certificate delivered.');
      await loadPostEvent(selectedEventId);
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const deliverBulk = async () => {
    setBusy(true);
    try {
      const res = await api<{ deliveredCount: number }>(`/api/admin/post-event/${selectedEventId}/certificates/deliver-bulk`, {
        method: 'POST',
      });
      toast('success', `Delivered ${res.deliveredCount} pending/failed certificate(s).`);
      await loadPostEvent(selectedEventId);
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setBusy(false);
    }
  };

  if (events.length === 0) {
    return <EmptyState icon={<Mail className="w-8 h-8" />} title="No events available" description="Create and complete an event to manage manual certificate uploads and delivery." />;
  }

  return (
    <div className="space-y-6">
      <div className="su-card p-5 border-l-4 border-l-[#1B365D] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#D97706]">
            Post-Event Management • Original Manual PDF Upload & Email Delivery
          </p>
          <p className="text-xs text-slate-600">
            Uploaded certificate PDFs are preserved <strong>exactly as provided</strong> (never redesigned or regenerated). Only <strong>Present</strong> students are eligible.
          </p>
          <select value={selectedEventId} onChange={(e) => { setSelectedEventId(e.target.value); setBulkReport(null); }} className="su-input text-xs max-w-xl mt-2">
            {completedFirst.map((ev) => (
              <option key={ev.id} value={ev.id}>
                [{ev.status.toUpperCase()}] {ev.title} ({ev.event_date})
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          {data?.event?.status !== 'completed' && (
            <button onClick={markCompleted} className="su-btn-secondary text-xs py-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" /> Mark Event Completed
            </button>
          )}
          <label className="su-btn-primary text-xs py-2 cursor-pointer">
            <FileUp className="w-4 h-4" /> Bulk Upload PDFs (Match by PRN)
            <input type="file" multiple accept="application/pdf" className="hidden" onChange={(e) => uploadBulk(e.target.files)} />
          </label>
          <button onClick={deliverBulk} disabled={busy} className="su-btn-accent text-xs py-2">
            <Send className="w-4 h-4" /> Send All Pending Emails
          </button>
        </div>
      </div>

      {bulkReport && (
        <div className="su-card p-4 text-xs space-y-2 border-l-4 border-l-[#D97706]">
          <p className="font-bold text-[#1B365D]">
            Bulk Match Report: {bulkReport.matchedCount} matched, {bulkReport.unmatchedCount} unmatched
          </p>
          {bulkReport.unmatched?.length > 0 && (
            <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 text-rose-800 space-y-1">
              {bulkReport.unmatched.map((u: any, i: number) => (
                <p key={i}>• <strong>{u.filename}</strong>: {u.reason}</p>
              ))}
            </div>
          )}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Present / Registered" value={`${data.summary.presentCount} / ${data.summary.totalRegistered}`} sublabel={`${data.summary.absentCount} absent • ${data.summary.pendingAttendance} pending`} icon={<CheckCircle2 className="w-5 h-5" />} accent="emerald" />
            <StatCard label="Feedback Submitted" value={data.summary.feedbackSubmitted} sublabel="Event feedback entries" icon={<Clock className="w-5 h-5" />} accent="indigo" />
            <StatCard label="Pending Cert Uploads" value={data.summary.certsPendingUpload} sublabel={`${data.summary.certsUploaded} PDFs uploaded`} icon={<Upload className="w-5 h-5" />} accent="gold" />
            <StatCard label="Certificates Delivered" value={data.summary.certsSent} sublabel={`${data.summary.certsFailed} failed`} icon={<Mail className="w-5 h-5" />} accent="navy" />
          </div>

          <div className="su-card overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Student & Email</th>
                  <th className="px-3 py-3">PRN</th>
                  <th className="px-3 py-3">Attendance</th>
                  <th className="px-3 py-3">Feedback</th>
                  <th className="px-3 py-3">Certificate PDF</th>
                  <th className="px-3 py-3">Delivery</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={7} className="p-6 text-center text-slate-500">Loading post-event roster…</td></tr>
                ) : data.students.length === 0 ? (
                  <tr><td colSpan={7} className="p-6 text-center text-slate-500">No students registered for this event yet.</td></tr>
                ) : (
                  data.students.map((st) => {
                    const isEligible = st.attendance_status === 'present';
                    const isSent = st.manual_cert_delivery === 'sent';
                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{st.full_name}</p>
                          <p className="text-[11px] text-slate-500">{st.email}</p>
                        </td>
                        <td className="px-3 py-3 font-mono font-bold text-[#1B365D]">{st.prn_number}</td>
                        <td className="px-3 py-3"><StatusBadge status={st.attendance_status} /></td>
                        <td className="px-3 py-3">
                          {st.feedback_rating ? (
                            <span className="font-semibold text-amber-700">{st.feedback_rating}/5 ★</span>
                          ) : (
                            <span className="text-slate-400">Pending</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {st.manual_cert_id ? (
                            <span className="font-mono text-[11px] text-emerald-700">{st.manual_cert_filename}</span>
                          ) : (
                            <span className="text-slate-400">{isEligible ? 'Awaiting upload' : 'Ineligible'}</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {st.manual_cert_delivery ? (
                            <div>
                              <StatusBadge status={st.manual_cert_delivery === 'sent' ? 'approved' : st.manual_cert_delivery === 'failed' ? 'rejected' : 'pending'} label={st.manual_cert_delivery} />
                              {st.manual_cert_delivered_at && (
                                <span className="block text-[10px] text-slate-400 mt-0.5">{st.manual_cert_delivered_at}</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          {isEligible && !isSent && (
                            <label className="inline-flex rounded p-1.5 text-[#1B365D] hover:bg-blue-50 cursor-pointer" title={st.manual_cert_id ? 'Replace PDF (before delivery)' : 'Upload Original PDF'}>
                              <Upload className="w-4 h-4" />
                              <input type="file" accept="application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && uploadSingle(st.prn_number, e.target.files[0])} />
                            </label>
                          )}
                          {st.manual_cert_url && (
                            <button onClick={() => { setPreviewUrl(st.manual_cert_url); setPreviewTitle(`${st.full_name} (${st.prn_number})`); }} className="rounded p-1.5 text-slate-700 hover:bg-slate-100" title="Preview Original PDF">
                              <Eye className="w-4 h-4" />
                            </button>
                          )}
                          {st.manual_cert_id && st.manual_cert_delivery === 'pending' && (
                            <button onClick={() => deliverSingle(st.manual_cert_id)} className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50" title="Send Certificate Email">
                              <Send className="w-4 h-4" />
                            </button>
                          )}
                          {st.manual_cert_id && st.manual_cert_delivery === 'failed' && (
                            <button onClick={() => retryFailed(st.manual_cert_id)} className="rounded p-1.5 text-amber-700 hover:bg-amber-50" title="Retry Failed Email">
                              <RefreshCw className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          {data.summary.certsFailed > 0 && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2 text-xs text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Some email deliveries failed. Click the Retry icon on each row or use "Send All Pending Emails".</span>
            </div>
          )}
        </>
      )}

      {previewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[86vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
              <h3 className="font-bold text-[#1B365D] text-sm">Original Uploaded Certificate PDF — {previewTitle}</h3>
              <button onClick={() => setPreviewUrl(null)} className="su-btn-secondary text-xs py-1.5">Close</button>
            </div>
            <iframe src={previewUrl} title="Original Certificate Preview" className="flex-1 w-full bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
};
