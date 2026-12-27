import React, { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Download,
  Printer,
  LogOut,
  Star,
  Award,
  CheckCircle2,
  AlertCircle,
  Upload,
  ExternalLink,
  ShieldCheck,
  MessageSquare,
} from 'lucide-react';
import { api } from '../api';
import { STUDENT_SESSION_KEY } from '../components/EventRegistrationOtpModal';
import { UniversityLogo, SibsaLogo, INSTITUTION } from '../components/UniversityBrand';
import { StatusBadge, Modal } from '../components/Ui';

export const MyEventPassPage: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(STUDENT_SESSION_KEY);
    } catch {
      return null;
    }
  });
  const [prn, setPrn] = useState('');
  const [emailOrMobile, setEmailOrMobile] = useState('');
  const [regs, setRegs] = useState<any[]>([]);
  const [activePrn, setActivePrn] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Pass preview modal
  const [passReg, setPassReg] = useState<any>(null);
  const [passQrUrl, setPassQrUrl] = useState('');

  // Feedback modal
  const [fbReg, setFbReg] = useState<any>(null);
  const [rating, setRating] = useState(5);
  const [whatLearned, setWhatLearned] = useState('');
  const [whatLiked, setWhatLiked] = useState('');
  const [suggestions, setSuggestions] = useState('');
  const [comments, setComments] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [fbBusy, setFbBusy] = useState(false);

  const loadMyEvents = useCallback(async (tok: string) => {
    try {
      const res = await api<{ prn: string; registrations: any[] }>('/api/post-event/my-events', {
        headers: { 'X-Post-Event-Token': tok },
      });
      setActivePrn(res.prn);
      setRegs(res.registrations);
    } catch (e: any) {
      sessionStorage.removeItem(STUDENT_SESSION_KEY);
      setToken(null);
      setError(e.message || 'Session expired. Please sign in again.');
    }
  }, []);

  useEffect(() => {
    if (token) loadMyEvents(token);
  }, [token, loadMyEvents]);

  useEffect(() => {
    if (!passReg?.qr_token) return;
    QRCode.toDataURL(passReg.qr_token, { width: 260, margin: 2, color: { dark: '#1B365D', light: '#FFFFFF' } })
      .then(setPassQrUrl)
      .catch(() => {});
  }, [passReg]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await api<{ token: string; student: any }>('/api/post-event/login', {
        method: 'POST',
        body: JSON.stringify({ prn_number: prn, email_or_mobile: emailOrMobile }),
      });
      sessionStorage.setItem(STUDENT_SESSION_KEY, res.token);
      setToken(res.token);
    } catch (err: any) {
      setError(err.message || 'Could not find matching registration.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(STUDENT_SESSION_KEY);
    setToken(null);
    setRegs([]);
    setActivePrn('');
  };

  const openFeedback = (r: any) => {
    setFbReg(r);
    setRating(r.rating || 5);
    setWhatLearned(r.what_learned || '');
    setWhatLiked(r.what_liked || '');
    setSuggestions(r.suggestions || '');
    setComments(r.comments || '');
    setPhotoFile(null);
    setPhotoPreview(r.photo_url || null);
    setError('');
  };

  const onPhotoPick = (file: File | null) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
      setError('Only JPG, JPEG, and PNG images are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Photo must be 5 MB or smaller.');
      return;
    }
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbReg || !token) return;
    setFbBusy(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('event_registration_id', String(fbReg.id));
      fd.append('rating', String(rating));
      fd.append('what_learned', whatLearned);
      fd.append('what_liked', whatLiked);
      fd.append('suggestions', suggestions);
      fd.append('comments', comments);
      if (photoFile) fd.append('photo', photoFile);
      const res = await api<{ message: string }>('/api/post-event/feedback', {
        method: 'POST',
        headers: { 'X-Post-Event-Token': token },
        body: fd,
      });
      setInfo(res.message);
      setFbReg(null);
      await loadMyEvents(token);
    } catch (err: any) {
      setError(err.message || 'Feedback submission failed.');
    } finally {
      setFbBusy(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-4 rounded-2xl bg-white px-5 py-3 border border-slate-200 shadow-xs">
          <UniversityLogo className="h-11" />
          <div className="h-9 w-px bg-slate-200" />
          <SibsaLogo className="h-12 w-12" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
          Event Pass & Post-Event Portal
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto">
          View your registration status, download approved QR event passes, submit post-event feedback (optional photo), and download verified certificates — <strong>no OTP required</strong>.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {info && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{info}</span>
        </div>
      )}

      {!token ? (
        <form onSubmit={handleLogin} className="su-card p-6 sm:p-8 max-w-lg mx-auto space-y-4 text-xs">
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-[#1B365D] flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Enter your <strong>PRN Number</strong> and the <strong>10-digit Mobile Number</strong> (or Email) used during event registration so only you can view your records.</span>
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">PRN Number *</label>
            <input required value={prn} onChange={(e) => setPrn(e.target.value.toUpperCase())} placeholder="e.g. SU24IBCSE001" className="su-input font-mono uppercase" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Registered 10-digit Mobile Number *</label>
            <input required value={emailOrMobile} onChange={(e) => setEmailOrMobile(e.target.value)} placeholder="9876543210" className="su-input font-mono" />
          </div>
          <button type="submit" disabled={busy} className="su-btn-primary w-full py-2.5">
            {busy ? 'Verifying…' : 'Open My Events, Passes & Certificates'}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="su-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-slate-500">Signed in for PRN</p>
              <p className="font-mono font-extrabold text-[#1B365D]">{activePrn}</p>
            </div>
            <button onClick={handleLogout} className="su-btn-secondary text-xs py-2 text-rose-700 border-rose-200">
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>

          {regs.length === 0 ? (
            <div className="su-card p-8 text-center text-sm text-slate-500">No registrations found for {activePrn}.</div>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {regs.map((r) => {
                const canFeedback = r.event_status === 'completed' && r.approval_status === 'approved' && r.attendance_status === 'present';
                const fbEditable = !r.feedback_status || r.feedback_status === 'resubmission_requested';
                const hasManualCert = Boolean(r.manual_cert_id && r.signed_manual_cert_url);
                const hasLegacyCert = Boolean(r.certificate_pdf_url);
                const partStatus = r.participation_status || (r.feedback_status === 'approved' ? 'SUCCESSFULLY_COMPLETED' : r.attendance_status === 'present' ? 'EVENT_ATTENDED' : 'REGISTERED');
                const certStatus = hasManualCert
                  ? r.manual_cert_whatsapp_status === 'MANUALLY_SENT'
                    ? 'Manually Sent'
                    : r.manual_cert_approval_status === 'approved'
                      ? 'Uploaded & Approved'
                      : 'Uploaded'
                  : hasLegacyCert
                    ? 'Available'
                    : partStatus === 'SUCCESSFULLY_COMPLETED'
                      ? 'Pending Upload'
                      : 'Not Eligible';
                return (
                  <div key={r.id} className="su-card p-5 space-y-3 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-bold uppercase text-[#D97706]">{r.category}</p>
                        <h3 className="text-base font-bold text-[#1B365D]">{r.event_title}</h3>
                        <p className="text-xs text-slate-500">{r.event_date} • {r.venue}</p>
                      </div>
                      {partStatus === 'SUCCESSFULLY_COMPLETED' && (
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[10px] font-extrabold whitespace-nowrap">
                          Successfully Completed
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl border border-slate-200 overflow-hidden text-[11px]">
                      <table className="w-full">
                        <tbody className="divide-y divide-slate-100 bg-slate-50/70">
                          <tr><td className="px-3 py-1.5 text-slate-500">Event Registration</td><td className="px-3 py-1.5 text-right font-bold text-slate-800">{r.approval_status === 'approved' ? 'Approved' : r.approval_status.replace(/_/g, ' ')}</td></tr>
                          <tr><td className="px-3 py-1.5 text-slate-500">Event Pass / QR Pass</td><td className="px-3 py-1.5 text-right font-bold text-slate-800">{r.pass_id ? `${r.pass_id} (${r.pass_status || 'ACTIVE'})` : 'Pending Approval'}</td></tr>
                          <tr><td className="px-3 py-1.5 text-slate-500">Attendance</td><td className="px-3 py-1.5 text-right font-bold text-slate-800">{r.attendance_status === 'present' ? 'Present' : r.attendance_status === 'absent' ? 'Absent' : 'Not Checked In'}</td></tr>
                          <tr><td className="px-3 py-1.5 text-slate-500">Feedback</td><td className="px-3 py-1.5 text-right font-bold text-slate-800">{(r.feedback_status || 'Not Submitted').replace(/_/g, ' ')}</td></tr>
                          <tr><td className="px-3 py-1.5 text-slate-500">Participation</td><td className={`px-3 py-1.5 text-right font-extrabold ${partStatus === 'SUCCESSFULLY_COMPLETED' ? 'text-emerald-700' : 'text-[#1B365D]'}`}>{partStatus.replace(/_/g, ' ')}</td></tr>
                          <tr><td className="px-3 py-1.5 text-slate-500">Certificate</td><td className="px-3 py-1.5 text-right font-bold text-slate-800">{certStatus}</td></tr>
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-auto flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                      {r.approval_status === 'approved' && r.pass_id && (
                        <button onClick={() => setPassReg(r)} className="su-btn-primary text-xs py-1.5 px-3">
                          <QrCode className="w-3.5 h-3.5" /> View Pass & QR
                        </button>
                      )}
                      {r.signed_pass_pdf_url && (
                        <a href={r.signed_pass_pdf_url} target="_blank" rel="noreferrer" className="su-btn-secondary text-xs py-1.5 px-3">
                          <Download className="w-3.5 h-3.5" /> Pass PDF
                        </a>
                      )}
                      {canFeedback && fbEditable && (
                        <button onClick={() => openFeedback(r)} className="su-btn-accent text-xs py-1.5 px-3">
                          <MessageSquare className="w-3.5 h-3.5" /> {r.feedback_status === 'resubmission_requested' ? 'Resubmit Feedback' : 'Submit Feedback'}
                        </button>
                      )}
                      {hasManualCert && (
                        <a href={r.signed_manual_cert_url} target="_blank" rel="noreferrer" className="su-btn-secondary text-xs py-1.5 px-3 text-emerald-800 border-emerald-200">
                          <Award className="w-3.5 h-3.5" /> Download Certificate <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {!hasManualCert && hasLegacyCert && (
                        <a href={r.certificate_pdf_url} download={r.certificate_filename || undefined} className="su-btn-secondary text-xs py-1.5 px-3 text-emerald-800 border-emerald-200">
                          <Award className="w-3.5 h-3.5" /> Download Certificate <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Downloadable QR Event Pass Modal */}
      <Modal open={Boolean(passReg)} onClose={() => setPassReg(null)} title="Official Event Entry Pass" maxWidth="max-w-md">
        {passReg && (
          <div className="space-y-4">
            <div className="printable-area rounded-2xl border-2 border-[#1B365D]/20 overflow-hidden bg-white">
              <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-center gap-3">
                <UniversityLogo className="h-7" />
                <div className="h-6 w-px bg-slate-200" />
                <SibsaLogo className="h-8 w-8" />
              </div>
              <div className="bg-[#1B365D] text-white px-4 py-2 text-center">
                <p className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">{passReg.pass_id}</p>
                <p className="text-sm font-bold">{passReg.event_title}</p>
              </div>
              <div className="p-4 flex flex-col items-center">
                {passQrUrl && <img src={passQrUrl} alt="Event QR Pass" className="w-36 h-36 border border-dashed border-[#1B365D]/40 p-1.5 rounded-lg" />}
                <p className="font-mono text-[11px] font-bold text-[#1B365D] mt-2">{passReg.qr_token}</p>
                <div className="mt-3 w-full grid grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  <div><span className="text-slate-500 block">Student</span><strong>{passReg.full_name}</strong></div>
                  <div><span className="text-slate-500 block">PRN</span><strong className="font-mono">{passReg.prn_number}</strong></div>
                  <div><span className="text-slate-500 block">Dept / Branch</span><strong>{passReg.branch}</strong></div>
                  <div><span className="text-slate-500 block">Date</span><strong>{passReg.event_date}</strong></div>
                  <div className="col-span-2"><span className="text-slate-500 block">Venue</span><strong>{passReg.venue}</strong></div>
                </div>
                <p className="text-[10px] text-slate-500 mt-2">{INSTITUTION.college} • {INSTITUTION.department}</p>
              </div>
            </div>
            <div className="no-print flex gap-2">
              {passReg.signed_pass_pdf_url ? (
                <a href={passReg.signed_pass_pdf_url} target="_blank" rel="noreferrer" className="su-btn-primary flex-1 text-xs py-2"><Download className="w-4 h-4" /> Download Pass PDF</a>
              ) : (
                <a href={passQrUrl} download={`${passReg.pass_id}_${passReg.prn_number}.png`} className="su-btn-primary flex-1 text-xs py-2"><Download className="w-4 h-4" /> Download QR</a>
              )}
              <button onClick={() => window.print()} className="su-btn-secondary flex-1 text-xs py-2"><Printer className="w-4 h-4" /> Print</button>
            </div>
          </div>
        )}
      </Modal>

      {/* Post-Event Feedback Modal (with Optional Photo Preview!) */}
      <Modal open={Boolean(fbReg)} onClose={() => setFbReg(null)} title="Post-Event Feedback" subtitle={fbReg?.event_title} maxWidth="max-w-lg">
        <form onSubmit={submitFeedback} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Overall Event Experience (1–5 Stars) *</label>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <button type="button" key={s} onClick={() => setRating(s)} className={s <= rating ? 'text-amber-500' : 'text-slate-300'}>
                  <Star className="w-6 h-6 fill-current" />
                </button>
              ))}
              <span className="ml-2 font-bold">{rating}/5</span>
            </div>
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">What did you learn from this event?</label>
            <textarea rows={2} value={whatLearned} onChange={(e) => setWhatLearned(e.target.value)} className="su-input text-xs" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">What did you like about this event?</label>
            <textarea rows={2} value={whatLiked} onChange={(e) => setWhatLiked(e.target.value)} className="su-input text-xs" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Suggestions for improvement</label>
            <textarea rows={2} value={suggestions} onChange={(e) => setSuggestions(e.target.value)} className="su-input text-xs" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Additional comments</label>
            <textarea rows={2} value={comments} onChange={(e) => setComments(e.target.value)} className="su-input text-xs" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Upload One Event Photo (OPTIONAL • JPG/JPEG/PNG)</label>
            <label className="su-btn-secondary w-full text-xs py-2 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> {photoFile ? photoFile.name : 'Choose Optional Event Photo'}
              <input type="file" accept="image/jpeg,image/png,image/jpg" className="hidden" onChange={(e) => onPhotoPick(e.target.files?.[0] || null)} />
            </label>
            {photoPreview && (
              <img src={photoPreview} alt="Event preview" className="mt-2 h-32 w-full object-cover rounded-lg border border-slate-200" />
            )}
          </div>
          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setFbReg(null)} className="su-btn-secondary text-xs">Cancel</button>
            <button type="submit" disabled={fbBusy} className="su-btn-primary text-xs">
              {fbBusy ? 'Submitting…' : 'Submit Feedback'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
