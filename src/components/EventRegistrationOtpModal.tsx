import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Send, ArrowRight } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import type { EventItem } from '../types';
import { Modal, StatusBadge } from './Ui';

export const STUDENT_SESSION_KEY = 'eventsphere_post_event_token';

interface Props {
  open: boolean;
  onClose: () => void;
  event: EventItem | null;
}

export const EventRegistrationOtpModal: React.FC<Props> = ({ open, onClose, event }) => {
  const { meta } = useAuth();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    prn_number: '',
    department: 'College of Engineering',
    branch: 'CSE',
    mobile: '',
    academic_year: 'FY (2026-27)',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState<any>(null);

  useEffect(() => {
    if (open) {
      setError('');
      setSubmitted(null);
    }
  }, [open, event?.id]);

  if (!event) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.full_name.trim().length < 2 || !/^[a-zA-Z\s.'-]+$/.test(form.full_name.trim())) {
      setError('Please enter a valid Full Name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Please enter a valid Email Address.');
      return;
    }
    if (!/^[A-Z0-9]{5,25}$/.test(form.prn_number.trim().toUpperCase())) {
      setError('PRN Number must be 5–25 alphanumeric characters (e.g. SU25IBCSE025).');
      return;
    }
    if (!/^\d{10}$/.test(form.mobile.trim())) {
      setError('Please enter a valid 10-digit Mobile / WhatsApp number.');
      return;
    }
    setBusy(true);
    try {
      const res = await api('/api/registrations/direct', {
        method: 'POST',
        body: JSON.stringify({ ...form, event_id: event.id }),
      });
      setSubmitted(res);
    } catch (err: any) {
      setError(err.message || 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={submitted ? 'Registration Submitted' : `Register: ${event.title}`}
      subtitle={`${event.category} • ${event.event_date} • ${event.venue}`}
      maxWidth="max-w-lg"
    >
      {submitted ? (
        <div className="space-y-4">
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-5 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 text-amber-600 mx-auto" />
            <h3 className="text-base font-extrabold text-amber-950">
              {submitted.message || 'Your registration has been submitted successfully. Please wait for admin approval.'}
            </h3>
            <div className="pt-1">
              <StatusBadge status="pending" label="PENDING_APPROVAL" />
            </div>
            <p className="text-xs text-slate-600 pt-2">
              Reference ID: <strong className="font-mono text-[#1B365D]">{submitted.registration?.registration_code}</strong>
              <br />
              Once approved by the Admin, your official <strong>Event Pass PDF & QR Code</strong> will be generated and shared via <strong>WhatsApp</strong> to{' '}
              <strong>+91 {submitted.registration?.contact_number}</strong> and available inside <strong>My Event Pass</strong>.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/my-pass" onClick={onClose} className="su-btn-primary flex-1 text-xs py-2.5">
              View My Participation <ArrowRight className="w-4 h-4" />
            </Link>
            <button onClick={onClose} className="su-btn-secondary flex-1 text-xs py-2.5">
              Close
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">Full Name *</label>
              <input required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Full name as per university records" className="su-input text-xs" />
            </div>
            <div className="sm:col-span-2">
              <label className="font-semibold text-slate-700 block mb-1">Email Address *</label>
              <input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="student@sanjivani.edu.in" className="su-input text-xs" />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">PRN Number *</label>
              <input required value={form.prn_number} onChange={(e) => setForm({ ...form, prn_number: e.target.value.toUpperCase() })} placeholder="e.g. SU25IBCSE025" className="su-input text-xs font-mono uppercase" />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Mobile / WhatsApp Number *</label>
              <input required maxLength={10} value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value.replace(/\D/g, '') })} placeholder="10-digit WhatsApp number" className="su-input text-xs font-mono" />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Department *</label>
              <input required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="su-input text-xs" />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Branch *</label>
              <select required value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} className="su-input text-xs">
                {(meta?.branches || [{ code: 'CSE', name: 'Computer Science and Engineering (CSE)' }, { code: 'AIML', name: 'Artificial Intelligence and Machine Learning (AIML)' }]).map((b) => (
                  <option key={b.code} value={b.code}>{b.code} – {b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Year / Academic Class *</label>
              <select required value={form.academic_year} onChange={(e) => setForm({ ...form, academic_year: e.target.value })} className="su-input text-xs">
                <option value="FY (2026-27)">First Year (FY)</option>
                <option value="SY (2026-27)">Second Year (SY)</option>
                <option value="TY (2026-27)">Third Year (TY)</option>
                <option value="B.Tech Final Year (2026-27)">Final Year (B.Tech)</option>
                <option value="Integrated 5th Year (2026-27)">Integrated 5th Year</option>
              </select>
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Selected Event ID</label>
              <input readOnly value={`#${event.id} – ${event.title}`} className="su-input text-xs font-semibold bg-slate-50" />
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="su-btn-secondary text-xs">Cancel</button>
            <button type="submit" disabled={busy} className="su-btn-primary text-xs">
              <Send className="w-4 h-4" />
              {busy ? 'Submitting…' : 'Submit Registration'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
};
