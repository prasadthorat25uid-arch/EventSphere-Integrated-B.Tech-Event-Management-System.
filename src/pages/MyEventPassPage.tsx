import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Mail,
  QrCode,
  Download,
  Printer,
  LogOut,
  Star,
  Award,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Clock,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import { api } from '../api';
import type { EventItem } from '../types';
import { STUDENT_SESSION_KEY } from '../components/EventRegistrationOtpModal';
import { UniversityLogo, INSTITUTION } from '../components/UniversityBrand';
import { StatusBadge } from '../components/Ui';

export const MyEventPassPage: React.FC = () => {
  const [params] = useSearchParams();
  const [events, setEvents] = useState<EventItem[]>([]);
  const [sessionToken, setSessionToken] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(STUDENT_SESSION_KEY);
    } catch {
      return null;
    }
  });
  const [passData, setPassData] = useState<any>(null);
  const [qrUrl, setQrUrl] = useState('');
  const [loadingPass, setLoadingPass] = useState(Boolean(sessionToken));

  // Retrieve OTP form
  const [eventId, setEventId] = useState(params.get('event') || '');
  const [email, setEmail] = useState('');
  const [prn, setPrn] = useState('');
  const [otpReqId, setOtpReqId] = useState<number | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [expiryLeft, setExpiryLeft] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Feedback form
  const [rating, setRating] = useState(5);
  const [comments, setComments] = useState('');
  const [fbBusy, setFbBusy] = useState(false);

  useEffect(() => {
    api<{ events: EventItem[] }>('/api/events')
      .then((d) => {
        setEvents(d.events);
        if (!eventId && d.events.length > 0) setEventId(String(d.events[0].id));
      })
      .catch(() => {});
  }, [eventId]);

  const loadPass = useCallback(async (tok: string) => {
    setLoadingPass(true);
    setError('');
    try {
      const res = await api('/api/event-pass/me', {
        headers: { 'X-Student-Session-Token': tok },
      });
      setPassData(res);
      const qr = await QRCode.toDataURL(res.registration.qr_token, {
        width: 260,
        margin: 2,
        color: { dark: '#1B365D', light: '#FFFFFF' },
      });
      setQrUrl(qr);
    } catch (e: any) {
      try {
        sessionStorage.removeItem(STUDENT_SESSION_KEY);
      } catch {
        // ignore
      }
      setSessionToken(null);
      setPassData(null);
      setError(e.message || 'Temporary session expired. Please verify again with Email OTP.');
    } finally {
      setLoadingPass(false);
    }
  }, []);

  useEffect(() => {
    if (sessionToken) loadPass(sessionToken);
  }, [sessionToken, loadPass]);

  useEffect(() => {
    if (!otpReqId) return;
    const t = setInterval(() => {
      setExpiryLeft((s) => Math.max(0, s - 1));
      setCooldownLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [otpReqId]);

  const requestRetrieveOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await api('/api/event-auth/retrieve/request-otp', {
        method: 'POST',
        body: JSON.stringify({ event_id: Number(eventId), email, prn_number: prn }),
      });
      setOtpReqId(res.otp_request_id);
      setOtpPreview(res.simulated_email_otp_preview || null);
      setExpiryLeft(res.expires_in_seconds || 300);
      setCooldownLeft(res.cooldown_seconds || 60);
      setInfo(res.message);
    } catch (err: any) {
      setError(err.message || 'Could not request OTP.');
    } finally {
      setBusy(false);
    }
  };

  const resendOtp = async () => {
    if (!otpReqId || cooldownLeft > 0) return;
    setError('');
    try {
      const res = await api('/api/event-auth/resend-otp', {
        method: 'POST',
        body: JSON.stringify({ otp_request_id: otpReqId }),
      });
      setOtpPreview(res.simulated_email_otp_preview || null);
      setExpiryLeft(res.expires_in_seconds || 300);
      setCooldownLeft(res.cooldown_seconds || 60);
      setOtpCode('');
      setInfo(res.message);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpReqId) return;
    setError('');
    setBusy(true);
    try {
      const res = await api('/api/event-auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ otp_request_id: otpReqId, otp: otpCode.trim() }),
      });
      try {
        sessionStorage.setItem(STUDENT_SESSION_KEY, res.session_token);
      } catch {
        // ignore
      }
      setSessionToken(res.session_token);
      setOtpReqId(null);
      setOtpCode('');
      setOtpPreview(null);
      setInfo('');
    } catch (err: any) {
      setError(err.message || 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    if (sessionToken) {
      await api('/api/event-pass/logout', {
        method: 'POST',
        headers: { 'X-Student-Session-Token': sessionToken },
      }).catch(() => {});
    }
    try {
      sessionStorage.removeItem(STUDENT_SESSION_KEY);
    } catch {
      // ignore
    }
    setSessionToken(null);
    setPassData(null);
    setQrUrl('');
    setInfo('Temporary session ended. Your event registration, QR pass, attendance, feedback, and certificate remain safely stored.');
  };

  const submitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken) return;
    setFbBusy(true);
    setError('');
    try {
      await api('/api/event-pass/feedback', {
        method: 'POST',
        headers: { 'X-Student-Session-Token': sessionToken },
        body: JSON.stringify({ rating, comments }),
      });
      setInfo('Thank you! Your event feedback has been recorded.');
      await loadPass(sessionToken);
    } catch (err: any) {
      setError(err.message || 'Could not submit feedback.');
    } finally {
      setFbBusy(false);
    }
  };

  const fmtTimer = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="text-center space-y-2">
        <div className="inline-flex rounded-xl bg-white p-3 border border-slate-200 shadow-2xs">
          <UniversityLogo className="h-10" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
          Temporary Event Pass & OTP Access
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto">
          No permanent student accounts or passwords. Reopen your QR entry pass, submit feedback, or access issued certificates securely using Email OTP.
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

      {loadingPass ? (
        <div className="su-card p-10 text-center text-sm text-slate-500">Loading your event pass…</div>
      ) : passData ? (
        <div className="space-y-6">
          {/* Active Pass Card */}
          <div className="printable-area su-card overflow-hidden border-2 border-[#1B365D]/20">
            <div className="bg-white border-b border-slate-200 px-6 py-3 flex items-center justify-between gap-3">
              <UniversityLogo className="h-8" />
              <div className="text-right">
                <p className="text-[10px] font-bold tracking-wider text-[#1B365D]">{INSTITUTION.college}</p>
                <p className="text-[10px] font-semibold text-[#D97706]">{INSTITUTION.department}</p>
              </div>
            </div>
            <div className="bg-[#1B365D] text-white px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-widest text-amber-300 font-bold">
                  Registration ID: {passData.registration.registration_code}
                </p>
                <h2 className="text-lg font-extrabold">{passData.event?.title}</h2>
              </div>
              <StatusBadge status={passData.registration.registration_status} label="Confirmed" />
            </div>

            <div className="p-6 grid sm:grid-cols-12 gap-6 items-center">
              <div className="sm:col-span-5 flex flex-col items-center">
                {qrUrl ? (
                  <div className="rounded-xl border-2 border-dashed border-[#1B365D]/30 p-2.5 bg-white">
                    <img src={qrUrl} alt="Event QR Code" className="w-44 h-44" />
                  </div>
                ) : (
                  <QrCode className="w-28 h-28 text-slate-300" />
                )}
                <p className="mt-2 font-mono text-xs font-bold text-[#1B365D] bg-slate-100 px-3 py-1 rounded">
                  {passData.registration.qr_token}
                </p>
              </div>
              <div className="sm:col-span-7 space-y-2.5 text-sm">
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Student Name</span>
                  <strong className="text-slate-900">{passData.registration.full_name}</strong>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">PRN Number</span>
                  <strong className="font-mono text-[#1B365D]">{passData.registration.prn_number}</strong>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Branch / Dept</span>
                  <strong className="text-slate-800">{passData.registration.branch} • {passData.registration.academic_year}</strong>
                </div>
                <div className="flex justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-slate-500">Event Date</span>
                  <strong className="text-slate-800">{passData.event?.event_date}</strong>
                </div>
                <div className="flex justify-between gap-2 items-center">
                  <span className="text-slate-500">Attendance Status</span>
                  <StatusBadge status={passData.registration.attendance_status} />
                </div>
              </div>
            </div>

            <div className="no-print bg-slate-50 border-t border-slate-200 px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <a
                  href={qrUrl}
                  download={`${passData.registration.registration_code}_${passData.registration.prn_number}_QR.png`}
                  className="su-btn-primary text-xs py-2"
                >
                  <Download className="w-4 h-4" /> Download Pass QR
                </a>
                <button onClick={() => window.print()} className="su-btn-secondary text-xs py-2">
                  <Printer className="w-4 h-4" /> Print Pass
                </button>
              </div>
              <button onClick={handleLogout} className="su-btn-secondary text-xs py-2 text-rose-700 border-rose-200 hover:bg-rose-50">
                <LogOut className="w-4 h-4" /> Logout (End Temp Access)
              </button>
            </div>
          </div>

          {/* Certificate Download (if issued) */}
          <div className="su-card p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Award className="w-6 h-6 text-[#D97706] shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-[#1B365D]">Event Certificate</h3>
                {passData.certificate ? (
                  <p className="text-xs text-emerald-700 font-medium">
                    Issued! Verification Code: <span className="font-mono font-bold">{passData.certificate.certificate_code}</span>
                  </p>
                ) : (
                  <p className="text-xs text-slate-500">
                    Certificates are issued only after verified attendance (Present) and faculty approval.
                  </p>
                )}
              </div>
            </div>
            {passData.certificate?.generated_pdf_url && (
              <a
                href={passData.certificate.generated_pdf_url}
                download={passData.certificate.generated_filename || undefined}
                className="su-btn-primary text-xs py-2"
              >
                Download PDF <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          {/* Event Feedback (Duplicate-Prevented) */}
          <div className="su-card p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#1B365D]">Event Feedback</h3>
            {passData.feedback ? (
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900">
                <p className="font-bold">Feedback submitted ({passData.feedback.rating}/5 stars)</p>
                {passData.feedback.comments && <p className="mt-1">{passData.feedback.comments}</p>}
              </div>
            ) : (
              <form onSubmit={submitFeedback} className="space-y-3 text-xs">
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      type="button"
                      key={s}
                      onClick={() => setRating(s)}
                      className={`p-1 ${s <= rating ? 'text-amber-500' : 'text-slate-300'}`}
                    >
                      <Star className="w-6 h-6 fill-current" />
                    </button>
                  ))}
                  <span className="ml-2 font-semibold text-slate-700">{rating} / 5</span>
                </div>
                <textarea
                  rows={3}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Share your feedback about the session, speakers, or organization…"
                  className="su-input text-xs"
                />
                <button type="submit" disabled={fbBusy} className="su-btn-primary text-xs py-2">
                  {fbBusy ? 'Submitting…' : 'Submit Event Feedback'}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : (
        <div className="su-card p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1B365D] bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Enter your registered Email & PRN for a specific event to receive a fresh 5-minute OTP.</span>
          </div>

          {!otpReqId ? (
            <form onSubmit={requestRetrieveOtp} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Select Registered Event *</label>
                <select required value={eventId} onChange={(e) => setEventId(e.target.value)} className="su-input text-xs">
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>{ev.title} ({ev.event_date})</option>
                  ))}
                </select>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Registered PRN Number *</label>
                  <input required value={prn} onChange={(e) => setPrn(e.target.value.toUpperCase())} placeholder="e.g. SU24IBCSE001" className="su-input font-mono uppercase text-xs" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Registered Email Address *</label>
                  <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="aarav.patil@sanjivani.edu.in" className="su-input text-xs" />
                </div>
              </div>
              <button type="submit" disabled={busy} className="su-btn-primary w-full py-2.5 text-xs">
                <Mail className="w-4 h-4" />
                {busy ? 'Sending OTP…' : 'Send Email OTP to Open Pass'}
              </button>
            </form>
          ) : (
            <form onSubmit={verifyOtp} className="space-y-4 text-xs">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-center">
                <p className="font-bold text-slate-900">Enter 6-digit OTP sent to {email}</p>
                <p className={`mt-1 inline-flex items-center gap-1 font-mono font-bold ${expiryLeft === 0 ? 'text-rose-700' : 'text-[#D97706]'}`}>
                  <Clock className="w-3.5 h-3.5" />
                  {expiryLeft > 0 ? `Expires in ${fmtTimer(expiryLeft)}` : 'OTP Expired'}
                </p>
              </div>
              {otpPreview && (
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-center text-amber-900">
                  Simulated email preview: <strong className="font-mono text-sm tracking-widest ml-1">{otpPreview}</strong>
                </div>
              )}
              <input
                required
                maxLength={6}
                autoFocus
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter 6-digit OTP"
                className="su-input text-center font-mono text-xl tracking-[0.4em] font-bold"
              />
              <div className="flex items-center justify-between">
                <button type="button" onClick={resendOtp} disabled={cooldownLeft > 0} className="text-xs font-semibold text-[#1B365D] hover:underline disabled:text-slate-400 inline-flex items-center gap-1">
                  <RefreshCw className="w-3.5 h-3.5" />
                  {cooldownLeft > 0 ? `Resend in ${cooldownLeft}s` : 'Resend OTP'}
                </button>
                <button type="submit" disabled={busy || otpCode.length !== 6} className="su-btn-primary text-xs">
                  {busy ? 'Verifying…' : 'Verify OTP & Open Pass'}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
