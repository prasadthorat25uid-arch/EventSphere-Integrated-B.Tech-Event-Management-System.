import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  RefreshCw,
  Eye,
  Award,
  Mail,
  MessageSquare,
  ExternalLink,
  Bell,
} from 'lucide-react';
import { api } from '../../api';
import type { EventItem } from '../../types';
import { StatusBadge, StatCard, EmptyState, Modal } from '../../components/Ui';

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
  const [reviewTarget, setReviewTarget] = useState<any>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [emailHistory, setEmailHistory] = useState<any[]>([]);
  const [showEmails, setShowEmails] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (evId: string) => {
    if (!evId) return;
    setLoading(true);
    try {
      const [pe, em] = await Promise.all([
        api(`/api/admin/post-event-v2/${evId}`),
        api<{ notifications: any[] }>('/api/admin/email-notifications'),
      ]);
      setData(pe);
      setEmailHistory(em.notifications);
    } catch (e: any) {
      toast('error', e.message || 'Failed to load post-event records.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (selectedEventId) load(selectedEventId);
  }, [selectedEventId, load]);

  const markCompleted = async () => {
    await api(`/api/admin/events/${selectedEventId}`, { method: 'PATCH', body: JSON.stringify({ status: 'completed' }) });
    toast('success', 'Event marked Completed.');
    await onRefreshEvents();
    await load(selectedEventId);
  };

  const handleReview = async (fbId: number, action: 'approved' | 'rejected' | 'resubmission_requested' | 'reopen') => {
    setBusy(true);
    try {
      const res = await api(`/api/admin/feedback/${fbId}/review`, {
        method: 'POST',
        body: JSON.stringify({ action, review_note: reviewNote }),
      });
      if (action === 'approved') {
        const smsNote = res.sms_status === 'sent' ? 'Student & admin notified by SMS!' : `SMS status: ${res.sms_status || 'failed'} (${res.sms_error || 'gateway not configured'}).`;
        toast(res.sms_status === 'sent' ? 'success' : 'info', `Feedback approved! Certificate ${res.certificate?.certificate_code || ''} generated. ${smsNote}`);
      } else {
        toast('info', `Feedback updated to ${action.replace(/_/g, ' ')}.`);
      }
      setReviewTarget(null);
      setReviewNote('');
      await load(selectedEventId);
    } catch (e: any) {
      toast('error', e.message || 'Review failed.');
    } finally {
      setBusy(false);
    }
  };

  const retryCertEmail = async (issuedId: number) => {
    await api(`/api/admin/issued-certificates/${issuedId}/retry-email`, { method: 'POST' });
    toast('success', 'Certificate email re-sent.');
    await load(selectedEventId);
  };

  if (events.length === 0) {
    return <EmptyState icon={<Award className="w-8 h-8" />} title="No events available" description="Create and complete an event to review feedback and issue personalized certificates." />;
  }

  return (
    <div className="space-y-6">
      <div className="su-card p-5 border-l-4 border-l-[#1B365D] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#D97706]">
            Post-Event Management • Feedback Review & Automatic Personalized Certificate PDF
          </p>
          <p className="text-xs text-slate-600">
            Approving a student&apos;s feedback automatically generates their personalized PDF certificate (using their real registered name & PRN + QR verification code) and emails it. Optional photos never block approval.
          </p>
          <select value={selectedEventId} onChange={(e) => setSelectedEventId(e.target.value)} className="su-input text-xs max-w-xl mt-2">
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
              <CheckCircle2 className="w-4 h-4 text-emerald-700" /> Mark Completed
            </button>
          )}
          <button onClick={() => setShowEmails((v) => !v)} className="su-btn-primary text-xs py-2">
            <Bell className="w-4 h-4" /> Email History ({emailHistory.length})
          </button>
        </div>
      </div>

      {showEmails && (
        <div className="su-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1B365D]">Notification & Certificate Email Delivery History</h3>
          <div className="max-h-56 overflow-y-auto overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Time</th>
                  <th className="px-3 py-2">Recipient</th>
                  <th className="px-3 py-2">Subject</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {emailHistory.map((n) => (
                  <tr key={n.id}>
                    <td className="px-3 py-2 whitespace-nowrap">{n.sent_at || n.created_at}</td>
                    <td className="px-3 py-2">{n.recipient_email} <span className="font-mono text-[10px] text-slate-400">({n.prn_number})</span></td>
                    <td className="px-3 py-2 font-medium text-slate-800">{n.subject}</td>
                    <td className="px-3 py-2"><StatusBadge status={n.status === 'sent' ? 'approved' : n.status === 'failed' ? 'rejected' : 'pending'} label={n.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Present / Absent" value={`${data.summary.present} / ${data.summary.absent}`} sublabel={`${data.summary.totalRegistered} total registered`} icon={<CheckCircle2 className="w-5 h-5" />} accent="emerald" />
            <StatCard label="Feedback Submitted" value={data.summary.feedbackSubmitted} sublabel={`${data.summary.feedbackPending} pending review`} icon={<MessageSquare className="w-5 h-5" />} accent="indigo" />
            <StatCard label="Approved / Photos" value={`${data.summary.feedbackApproved} / ${data.summary.photosUploaded}`} sublabel={`${data.summary.feedbackRejected} rejected`} icon={<Eye className="w-5 h-5" />} accent="gold" />
            <StatCard label="Certificates Sent" value={data.summary.certsSent} sublabel={`${data.summary.certsGenerated} generated • ${data.summary.certsFailed} failed`} icon={<Mail className="w-5 h-5" />} accent="navy" />
          </div>

          <div className="su-card overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Student & PRN</th>
                  <th className="px-3 py-3">Attendance</th>
                  <th className="px-3 py-3">Feedback</th>
                  <th className="px-3 py-3">Optional Photo</th>
                  <th className="px-3 py-3">Certificate Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">Loading post-event records…</td></tr>
                ) : (
                  data.students.map((st) => {
                    const certLabel = st.cert_pdf_url
                      ? st.cert_email_status === 'sent'
                        ? 'Email Sent'
                        : st.cert_email_status === 'failed'
                          ? 'Email Failed'
                          : 'Generated'
                      : st.feedback_status === 'approved'
                        ? 'Pending Generation'
                        : 'Not Eligible';
                    return (
                      <tr key={st.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{st.full_name}</p>
                          <p className="text-[11px] font-mono text-[#1B365D]">{st.prn_number}</p>
                        </td>
                        <td className="px-3 py-3"><StatusBadge status={st.attendance_status} label={st.attendance_status === 'pending' ? 'Registered' : st.attendance_status} /></td>
                        <td className="px-3 py-3">
                          <StatusBadge
                            status={st.feedback_status === 'approved' ? 'approved' : st.feedback_status === 'rejected' ? 'rejected' : st.feedback_status ? 'pending' : 'draft'}
                            label={(st.feedback_status || 'Not Submitted').replace(/_/g, ' ')}
                          />
                          {st.rating && <span className="block text-[10px] font-semibold text-amber-700 mt-0.5">{st.rating}/5 ★</span>}
                        </td>
                        <td className="px-3 py-3">
                          {st.photo_url ? (
                            <a href={st.photo_url} target="_blank" rel="noreferrer" className="text-[#1B365D] font-semibold hover:underline">View Photo</a>
                          ) : (
                            <span className="text-slate-400">None (optional)</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge status={certLabel === 'Email Sent' || certLabel === 'Generated' ? 'approved' : certLabel === 'Email Failed' ? 'rejected' : 'draft'} label={certLabel} />
                          {st.certificate_code && <span className="block font-mono text-[10px] text-slate-500 mt-0.5">{st.certificate_code}</span>}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                          {st.feedback_id && (
                            <button
                              onClick={() => { setReviewTarget(st); setReviewNote(st.feedback_review_note || ''); }}
                              className="rounded px-2 py-1 text-[10px] font-bold bg-[#1B365D]/10 text-[#1B365D] hover:bg-[#1B365D]/20"
                            >
                              <Eye className="w-3.5 h-3.5 inline mr-0.5" /> Review Feedback
                            </button>
                          )}
                          {st.cert_pdf_url && (
                            <a href={st.cert_pdf_url} download={st.cert_filename || undefined} className="inline-flex rounded p-1.5 text-emerald-700 hover:bg-emerald-50" title="Download Certificate PDF">
                              <ExternalLink className="w-4 h-4" />
                            </a>
                          )}
                          {st.issued_cert_id && st.cert_email_status === 'failed' && (
                            <button onClick={() => retryCertEmail(st.issued_cert_id)} className="rounded p-1.5 text-amber-700 hover:bg-amber-50" title="Retry Email">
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
        </>
      )}

      {/* Feedback & Photo Review Modal */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={`Review Feedback – ${reviewTarget?.full_name || ''}`}
        subtitle={reviewTarget ? `${reviewTarget.prn_number} • ${reviewTarget.rating}/5 ★ • ${data?.event?.title}` : ''}
        maxWidth="max-w-xl"
      >
        {reviewTarget && (
          <div className="space-y-4 text-xs">
            <div className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-4">
              <p><strong>What they learned:</strong> {reviewTarget.what_learned || '—'}</p>
              <p><strong>What they liked:</strong> {reviewTarget.what_liked || '—'}</p>
              <p><strong>Suggestions:</strong> {reviewTarget.suggestions || '—'}</p>
              <p><strong>Additional comments:</strong> {reviewTarget.comments || '—'}</p>
            </div>
            {reviewTarget.photo_url ? (
              <img src={reviewTarget.photo_url} alt="Optional student photo" className="w-full max-h-60 object-contain rounded-xl border border-slate-200 bg-slate-50" />
            ) : (
              <p className="text-slate-500 italic">No optional photo uploaded (does not block approval or certificate issuance).</p>
            )}
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Admin Remark / Reason</label>
              <textarea rows={2} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} className="su-input text-xs" placeholder="Optional note for student" />
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
              <button disabled={busy} onClick={() => handleReview(reviewTarget.feedback_id, 'approved')} className="su-btn-primary text-xs py-2 bg-emerald-700 hover:bg-emerald-800 flex-1">
                <CheckCircle2 className="w-4 h-4" /> Approve & Issue Certificate
              </button>
              <button disabled={busy} onClick={() => handleReview(reviewTarget.feedback_id, 'resubmission_requested')} className="su-btn-secondary text-xs py-2 text-amber-800 border-amber-200">
                <RotateCcw className="w-3.5 h-3.5" /> Request Resubmit
              </button>
              <button disabled={busy} onClick={() => handleReview(reviewTarget.feedback_id, 'rejected')} className="su-btn-secondary text-xs py-2 text-rose-700 border-rose-200">
                <XCircle className="w-3.5 h-3.5" /> Reject
              </button>
              {reviewTarget.feedback_status !== 'pending_review' && (
                <button disabled={busy} onClick={() => handleReview(reviewTarget.feedback_id, 'reopen')} className="su-btn-secondary text-xs py-2">
                  Reopen
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
