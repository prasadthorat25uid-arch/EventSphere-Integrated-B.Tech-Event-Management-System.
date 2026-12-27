import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { QrCode, CheckCircle2, XCircle, Clock, Users, Search, Sparkles, Camera, CameraOff, ShieldCheck } from 'lucide-react';
import { api } from '../api';
import type { EventItem, Registration } from '../types';
import { StatusBadge, EmptyState, ToastContainer, type ToastMessage } from '../components/Ui';
import { PostEventPanel } from './admin/PostEventPanel';

export const CoordinatorPortal: React.FC = () => {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [viewMode, setViewMode] = useState<'attendance' | 'post_event'>('attendance');
  const [cameraActive, setCameraActive] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [roster, setRoster] = useState<Registration[]>([]);
  const [qrInput, setQrInput] = useState('');
  const [search, setSearch] = useState('');
  const [lastVerified, setLastVerified] = useState<any>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const toast = (type: ToastMessage['type'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, type, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const loadEvents = useCallback(async () => {
    const d = await api<{ events: EventItem[] }>('/api/coordinator/events');
    setEvents(d.events);
    if (d.events.length > 0 && !selectedEventId) {
      setSelectedEventId(d.events[0].id);
    }
  }, [selectedEventId]);

  const loadRoster = useCallback(async (evId: number) => {
    const d = await api<{ roster: Registration[] }>(`/api/events/${evId}/roster`);
    setRoster(d.roster);
  }, []);

  useEffect(() => {
    loadEvents().catch((e) => toast('error', e.message));
  }, [loadEvents]);

  useEffect(() => {
    if (selectedEventId) loadRoster(selectedEventId).catch((e) => toast('error', e.message));
  }, [selectedEventId, loadRoster]);

  const verifyTokenStr = useCallback(async (raw: string) => {
    const clean = raw.trim();
    if (!clean) return;
    try {
      const res = await api<{ verified: boolean; alreadyPresent: boolean; record: any }>(
        '/api/attendance/verify-qr',
        { method: 'POST', body: JSON.stringify({ qr_token: clean, expected_event_id: selectedEventId || undefined }) }
      );
      setLastVerified(res.record);
      toast(
        res.alreadyPresent ? 'info' : 'success',
        res.alreadyPresent
          ? `Duplicate scan prevented: ${res.record.student_name} (${res.record.prn}) is already marked Present.`
          : `Verified Present: ${res.record.student_name} (${res.record.prn})`
      );
      setQrInput('');
      if (selectedEventId) await loadRoster(selectedEventId);
      await loadEvents();
    } catch (err: any) {
      toast('error', err.message || 'QR verification failed.');
    }
  }, [selectedEventId, loadRoster, loadEvents]);

  const handleQrVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyTokenStr(qrInput);
  };

  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = async () => {
    setCameraActive(true);
    setTimeout(async () => {
      try {
        const scanner = new Html5Qrcode('qr-camera-reader');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 8, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            await stopCamera();
            await verifyTokenStr(decodedText);
          },
          () => {}
        );
      } catch (err: any) {
        toast('error', err?.message || 'Camera access denied or unavailable. Use manual token input.');
        setCameraActive(false);
      }
    }, 100);
  };

  useEffect(() => () => { stopCamera(); }, [stopCamera]);

  const finalizeAttendance = async () => {
    if (!selectedEventId) return;
    if (!window.confirm('Finalize attendance for this event? All remaining Pending registered students will be marked Absent.')) return;
    try {
      const res = await api<{ markedAbsent: number }>(`/api/events/${selectedEventId}/finalize-attendance`, { method: 'POST' });
      toast('success', `Attendance finalized! ${res.markedAbsent} remaining pending student(s) marked Absent.`);
      await loadRoster(selectedEventId);
      await loadEvents();
    } catch (err: any) {
      toast('error', err.message || 'Failed to finalize attendance.');
    }
  };

  const updateAttendance = async (regId: number, status: 'present' | 'absent' | 'pending') => {
    try {
      await api(`/api/attendance/${regId}`, {
        method: 'PATCH',
        body: JSON.stringify({ attendance_status: status }),
      });
      if (selectedEventId) await loadRoster(selectedEventId);
      await loadEvents();
      toast('success', `Attendance updated to ${status}.`);
    } catch (err: any) {
      toast('error', err.message || 'Could not update attendance.');
    }
  };

  const filteredRoster = roster.filter(
    (r) =>
      !search.trim() ||
      (r.full_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (r.prn || '').toLowerCase().includes(search.toLowerCase()) ||
      (r.qr_token || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <ToastContainer toasts={toasts} onDismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#D97706]">
            Event Check-In Desk • Sanjivani University
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
            {viewMode === 'post_event' ? 'Post-Event Manual Certificates' : 'Coordinator QR Attendance Verification'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {viewMode === 'post_event'
              ? 'Upload original student PDF certificates and deliver them securely to verified Present students.'
              : 'Scan student QR entry passes via device camera, verify tokens manually, or finalize attendance.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setViewMode('attendance')}
            className={viewMode === 'attendance' ? 'su-btn-primary text-xs' : 'su-btn-secondary text-xs'}
          >
            <QrCode className="w-4 h-4" /> QR Attendance
          </button>
          <button
            onClick={() => setViewMode('post_event')}
            className={viewMode === 'post_event' ? 'su-btn-accent text-xs' : 'su-btn-secondary text-xs'}
          >
            <Sparkles className="w-4 h-4" /> Post-Event & Certs
          </button>
        </div>
      </div>

      {viewMode === 'post_event' ? (
        <PostEventPanel events={events} onRefreshEvents={loadEvents} toast={toast} />
      ) : (
      <>

      {/* Attendance Summary KPIs */}
      {roster.length >= 0 && (() => {
        const total = roster.length;
        const present = roster.filter((r) => r.attendance_status === 'present').length;
        const absent = roster.filter((r) => r.attendance_status === 'absent').length;
        const pct = total > 0 ? Math.round((present / total) * 100) : 0;
        return (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="su-card p-4 border-l-4 border-l-[#1B365D]">
              <p className="text-[11px] font-bold uppercase text-slate-500">Total Registered</p>
              <p className="text-2xl font-extrabold text-[#1B365D] tabular-nums">{total}</p>
            </div>
            <div className="su-card p-4 border-l-4 border-l-emerald-600">
              <p className="text-[11px] font-bold uppercase text-slate-500">Total Present</p>
              <p className="text-2xl font-extrabold text-emerald-700 tabular-nums">{present}</p>
            </div>
            <div className="su-card p-4 border-l-4 border-l-rose-600">
              <p className="text-[11px] font-bold uppercase text-slate-500">Total Absent</p>
              <p className="text-2xl font-extrabold text-rose-700 tabular-nums">{absent}</p>
            </div>
            <div className="su-card p-4 border-l-4 border-l-[#D97706]">
              <p className="text-[11px] font-bold uppercase text-slate-500">Attendance %</p>
              <p className="text-2xl font-extrabold text-[#D97706] tabular-nums">{pct}%</p>
            </div>
          </div>
        );
      })()}

      {/* QR Verification Box */}
      <div className="su-card p-6 border-l-4 border-l-[#1B365D] space-y-4">
        <form onSubmit={handleQrVerify} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <QrCode className="w-5 h-5 text-[#1B365D] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value.toUpperCase())}
              placeholder="Scan or paste QR Pass Token (e.g. SU-EV1-ST3-...)"
              className="su-input pl-10 font-mono uppercase"
            />
          </div>
          <button type="submit" className="su-btn-primary shrink-0">
            <CheckCircle2 className="w-4 h-4" /> Verify Pass
          </button>
          <button
            type="button"
            onClick={cameraActive ? stopCamera : startCamera}
            className={cameraActive ? 'su-btn-secondary shrink-0 text-rose-700 border-rose-200' : 'su-btn-accent shrink-0'}
          >
            {cameraActive ? <CameraOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            {cameraActive ? 'Stop Camera' : 'Scan with Camera'}
          </button>
        </form>
        {cameraActive && (
          <div className="max-w-sm mx-auto rounded-xl overflow-hidden border-2 border-[#1B365D] bg-slate-900 p-2">
            <div id="qr-camera-reader" className="w-full" />
          </div>
        )}
        {lastVerified && (
          <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div>
              <p className="font-bold text-emerald-900">
                ✓ {lastVerified.student_name} <span className="font-mono text-xs">({lastVerified.prn})</span>
              </p>
              <p className="text-xs text-emerald-700">
                {lastVerified.branch_code} • Sem {lastVerified.semester} • {lastVerified.event_title}
              </p>
            </div>
            <StatusBadge status="present" label="Attendance Verified" />
          </div>
        )}
      </div>

      {events.length === 0 ? (
        <EmptyState
          icon={<Users className="w-8 h-8" />}
          title="No events assigned"
          description="Ask the Integrated B.Tech Faculty Admin to assign you as an event coordinator."
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 px-1">
              Assigned Events ({events.length})
            </h2>
            {events.map((ev) => (
              <button
                key={ev.id}
                onClick={() => setSelectedEventId(ev.id)}
                className={`w-full text-left rounded-xl border p-4 transition-all ${
                  selectedEventId === ev.id
                    ? 'bg-[#1B365D] text-white border-[#1B365D] shadow-sm'
                    : 'bg-white border-slate-200 hover:border-[#1B365D]'
                }`}
              >
                <p className={`text-[11px] font-semibold ${selectedEventId === ev.id ? 'text-amber-300' : 'text-[#D97706]'}`}>
                  {ev.assigned_role}
                </p>
                <p className="text-sm font-bold mt-0.5">{ev.title}</p>
                <div className={`mt-2 flex justify-between text-xs ${selectedEventId === ev.id ? 'text-slate-200' : 'text-slate-500'}`}>
                  <span>{ev.event_date}</span>
                  <span>{ev.attended_count || 0}/{ev.registered_count || 0} present</span>
                </div>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#1B365D]">
                Student Attendance Roster ({filteredRoster.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search PRN, name, token…"
                    className="su-input pl-9 py-2 text-xs"
                  />
                </div>
                <button onClick={finalizeAttendance} className="su-btn-secondary text-xs py-2 text-[#1B365D]">
                  <ShieldCheck className="w-4 h-4" /> Finalize Attendance
                </button>
              </div>
            </div>

            <div className="su-card overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Branch / Sem</th>
                    <th className="px-4 py-3">QR Token</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Mark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRoster.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{r.full_name}</p>
                        <p className="text-xs font-mono text-slate-500">{r.prn}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {r.branch_code} • Sem {r.semester}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{r.qr_token}</td>
                      <td className="px-4 py-3"><StatusBadge status={r.attendance_status} /></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        <button
                          onClick={() => updateAttendance(r.id, 'present')}
                          className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50"
                          title="Mark Present"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => updateAttendance(r.id, 'absent')}
                          className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50"
                          title="Mark Absent"
                        >
                          <XCircle className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => updateAttendance(r.id, 'pending')}
                          className="rounded-lg p-1.5 text-amber-700 hover:bg-amber-50"
                          title="Reset Pending"
                        >
                          <Clock className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
