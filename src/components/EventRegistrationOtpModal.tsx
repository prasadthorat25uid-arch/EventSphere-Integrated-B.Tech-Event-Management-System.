import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  Mail,
  CheckCircle2,
  AlertCircle,
  Download,
  Printer,
  ShieldCheck,
  RefreshCw,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { EventItem } from '../types';
import { Modal } from './Ui';
import { UniversityLogo, INSTITUTION } from './UniversityBrand';

export const STUDENT_SESSION_KEY = 'eventsphere_temp_student_session';

interface Props {
  open: boolean;
  onClose: () => void;
  event: EventItem | null;
}

export const EventRegistrationOtpModal: React.FC<Props> = ({ open, onClose, event }) => {
  const { meta } = useAuth();
  const [step, setStep] = useState<'form' | 'otp' | 'confirmed'>('form');
  const [form, setForm] = useState({
    full_name: '',
    prn_number: '',
    email: '',
    contact_number: '',
    department: 'College of Engineering',
    branch: 'CSE',
    academic_year: '2026-27',
  });
  const [otpReqId, setOtpReqId] = useState<number | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [expiryLeft, setExpiryLeft] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [error, setError] = useState('');
  const [alreadyRegCode, setAlreadyRegCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmedReg, setConfirmedReg] = useState<any>(null);
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    if (open) {
      setStep('form');
      setError('');
      setAlreadyRegCode(null);
      setOtpCode('');
      setOtpPreview(null);
      setConfirmedReg(null);
      setQrUrl('');
    }
  }, [open, event?.id]);

  useEffect(() => {
    if (step !== 'otp') return;
    const t = setInterval(() => {
      setExpiryLeft((s) => Math.max(0, s - 1));
      setCooldownLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [step]);

  useEffect(() => {
    if (!confirmedReg?.qr_token) return;
    QRCode.toDataURL(confirmedReg.qr_token, {
      width: 240,
      margin: 2,
      color: { dark: '#1B365D', light: '#FFFFFF' },
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [confirmedReg]);

  if (!event) return null;

  const fmtTimer = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAlreadyRegCode(null);
    setBusy(true);
    try {
      const res = await api('/api/event-auth/request-otp', {
        method: 'POST',
        body: JSON.stringify({ ...form, event_id: event.id }),
      });
      setOtpReqId(res.otp_request_id);
      setOtpPreview(res.simulated_email_otp_preview || null);
      setExpiryLeft(res.expires_in_seconds || 300);
      setCooldownLeft(res.cooldown_seconds || 60);
      setStep('otp');
    } catch (err: any) {
      setError(err.message || 'Could not send OTP.');
      if (err.message?.includes('already registered')) {
        setAlreadyRegCode('existing');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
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
    } catch (err: any) {
      setError(err.message || 'Could not resend OTP.');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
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
        // ignore storage errors
      }
      setConfirmedReg(res.registration);
      setStep('confirmed');
    } catch (err: any) {
      setError(err.message || 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const downloadQr = () => {
    if (!qrUrl || !confirmedReg) return;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `${confirmedReg.registration_code}_${confirmedReg.prn_number}_QR_Pass.png`;
    a.click();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={step === 'confirmed' ? 'Registration Confirmed!' : `Register: ${event.title}`}
      subtitle={`Event ID: #${event.id} • ${event.event_date} • No Permanent Student Account Needed`}
      maxWidth="max-w-lg"
    >
      {error && (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p>{error}</p>
            {alreadyRegCode && (
              <Link
                to={`/my-pass?event=${event.id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1 mt-1.5 font-bold text-[#1B365D] underline"
              >
                Retrieve Your Existing Pass via Email OTP <ArrowRight className="w-3 h-3" />
              </Link>
            )}
          </div>
        </div>
      )}

      {step === 'form' && (
        <form onSubmit={handleRequestOtp} className="space-y-3 text-xs">
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-[#1B365D] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>No password required! Verify once with Email OTP to get your event QR pass.</span>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">Full Name *</label>
              <input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Enter full name as per university record"
                className="su-input text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">PRN Number *</label>
              <input
                required
                value={form.prn_number}
                onChange={(e) => setForm({ ...form, prn_number: e.target.value.toUpperCase() })}
                placeholder="e.g. SU25IBCSE025"
                className="su-input text-xs font-mono uppercase"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Contact Number *</label>
              <input
                required
                maxLength={10}
                value={form.contact_number}
                onChange={(e) => setForm({ ...form, contact_number: e.target.value.replace(/\D/g, '') })}
                placeholder="10-digit mobile"
                className="su-input text-xs font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">Email Address (OTP will be sent here) *</label>
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@sanjivani.edu.in"
                className="su-input text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Department</label>
              <input
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="su-input text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Branch *</label>
              <select
                value={form.branch}
                onChange={(e) => setForm({ ...form, branch: e.target.value })}
                className="su-input text-xs"
              >
                {(meta?.branches || [{ code: 'CSE', name: 'Computer Science and Engineering (CSE)' }, { code: 'AIML', name: 'Artificial Intelligence and Machine Learning (AIML)' }]).map((b) => (
                  <option key={b.code} value={b.code}>{b.code} – {b.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">Academic Year</label>
              <select
                value={form.academic_year}
                onChange={(e) => setForm({ ...form, academic_year: e.target.value })}
                className="su-input text-xs"
              >
                {(meta?.academicYears || ['2024-25', '2025-26', '2026-27', '2027-28']).map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="su-btn-secondary text-xs">Cancel</button>
            <button type="submit" disabled={busy} className="su-btn-primary text-xs">
              <Mail className="w-4 h-4" />
              {busy ? 'Sending OTP…' : 'Send Email OTP'}
            </button>
          </div>
        </form>
      )}

      {step === 'otp' && (
        <form onSubmit={handleVerifyOtp} className="space-y-4 text-xs">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-1 text-center">
            <Mail className="w-7 h-7 text-[#1B365D] mx-auto mb-1" />
            <p className="font-bold text-slate-900">Enter the 6-Digit Email OTP</p>
            <p className="text-slate-600">Sent to <strong>{form.email}</strong></p>
            <p className={`inline-flex items-center gap-1 mt-1 font-mono font-bold ${expiryLeft === 0 ? 'text-rose-700' : 'text-[#D97706]'}`}>
              <Clock className="w-3.5 h-3.5" />
              {expiryLeft > 0 ? `Expires in ${fmtTimer(expiryLeft)}` : 'OTP Expired — Please Resend'}
            </p>
          </div>

          {otpPreview && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2 text-amber-900 text-center">
              Simulated email preview (no SMTP key configured): <strong className="font-mono text-sm tracking-widest ml-1">{otpPreview}</strong>
            </div>
          )}

          <div>
            <input
              required
              maxLength={6}
              autoFocus
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 6-digit OTP"
              className="su-input text-center font-mono text-xl tracking-[0.4em] font-bold"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleResend}
              disabled={cooldownLeft > 0}
              className="text-xs font-semibold text-[#1B365D] hover:underline disabled:text-slate-400 inline-flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {cooldownLeft > 0 ? `Resend OTP in ${cooldownLeft}s` : 'Resend OTP'}
            </button>
            <button type="submit" disabled={busy || otpCode.length !== 6} className="su-btn-primary text-xs">
              <CheckCircle2 className="w-4 h-4" />
              {busy ? 'Verifying…' : 'Verify & Confirm Pass'}
            </button>
          </div>
        </form>
      )}

      {step === 'confirmed' && confirmedReg && (
        <div className="space-y-4">
          <div className="printable-area rounded-2xl border-2 border-[#1B365D]/20 overflow-hidden bg-white">
            <div className="bg-white border-b border-slate-200 px-4 py-2 text-center">
              <UniversityLogo className="h-7 mx-auto" />
              <p className="text-[10px] font-bold tracking-widest text-[#1B365D] mt-0.5">{INSTITUTION.college} • {INSTITUTION.department}</p>
            </div>
            <div className="bg-[#1B365D] text-white px-4 py-2 text-center">
              <p className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">Registration ID: {confirmedReg.registration_code}</p>
              <p className="text-sm font-bold">{event.title}</p>
            </div>
            <div className="p-4 flex flex-col items-center">
              {qrUrl && (
                <div className="p-1.5 border-2 border-dashed border-[#1B365D]/30 rounded-lg bg-white">
                  <img src={qrUrl} alt="QR Entry Pass" className="w-36 h-36" />
                </div>
              )}
              <p className="font-mono text-[11px] font-bold text-[#1B365D] mt-2 bg-slate-100 px-2.5 py-0.5 rounded">{confirmedReg.qr_token}</p>
              <div className="mt-3 w-full grid grid-cols-2 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                <div><span className="text-slate-500 block">Student</span><strong>{confirmedReg.full_name}</strong></div>
                <div><span className="text-slate-500 block">PRN</span><strong className="font-mono">{confirmedReg.prn_number}</strong></div>
                <div><span className="text-slate-500 block">Event Date</span><strong>{event.event_date}</strong></div>
                <div><span className="text-slate-500 block">Status</span><strong className="text-emerald-700">Confirmed</strong></div>
              </div>
            </div>
          </div>

          <div className="no-print flex flex-wrap gap-2">
            <button onClick={downloadQr} className="su-btn-primary flex-1 text-xs py-2"><Download className="w-4 h-4" /> Download QR</button>
            <button onClick={() => window.print()} className="su-btn-secondary flex-1 text-xs py-2"><Printer className="w-4 h-4" /> Print</button>
            <Link to="/my-pass" onClick={onClose} className="su-btn-accent w-full text-xs py-2">
              Open My Event Pass, Feedback & Certificate <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      )}
    </Modal>
  );
};
