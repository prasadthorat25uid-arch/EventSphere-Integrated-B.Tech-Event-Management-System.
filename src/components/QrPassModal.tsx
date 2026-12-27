import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Calendar, MapPin, Download, Printer, ShieldCheck } from 'lucide-react';
import { Modal } from './Ui';
import { INSTITUTION, UniversityLogo } from './UniversityBrand';
import type { Registration, User } from '../types';

export const QrPassModal: React.FC<{
  open: boolean;
  onClose: () => void;
  registration: Registration | null;
  student: User | null;
}> = ({ open, onClose, registration, student }) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  useEffect(() => {
    if (!open || !registration?.qr_token) return;
    QRCode.toDataURL(registration.qr_token, {
      width: 280,
      margin: 2,
      color: { dark: '#1B365D', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(console.error);
  }, [open, registration]);

  if (!registration || !student) return null;

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `EventSphere-QR-${registration.qr_token}.png`;
    a.click();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Official QR Entry Pass"
      subtitle="Present this pass at the event check-in desk for attendance verification"
      maxWidth="max-w-md"
    >
      <div className="printable-area rounded-2xl border-2 border-[#1B365D]/20 overflow-hidden bg-white">
        <div className="bg-white border-b border-slate-200 px-4 py-2 text-center">
          <UniversityLogo className="h-7 mx-auto" />
          <p className="mt-0.5 text-[10px] font-bold tracking-widest text-[#1B365D]">
            {INSTITUTION.college} • {INSTITUTION.department}
          </p>
        </div>

        <div className="bg-[#1B365D] px-4 py-2 text-center text-white">
          <p className="text-[10px] uppercase tracking-widest text-amber-300 font-semibold">
            {registration.category}
          </p>
          <h3 className="text-sm font-bold leading-snug">{registration.event_title}</h3>
        </div>

        <div className="p-3.5 flex flex-col items-center">
          {qrDataUrl ? (
            <div className="rounded-lg border-2 border-dashed border-[#1B365D]/30 p-1.5 bg-white shadow-xs">
              <img src={qrDataUrl} alt="Event Entry QR Code" className="w-36 h-36" />
            </div>
          ) : (
            <div className="w-36 h-36 rounded-lg bg-slate-100 animate-pulse" />
          )}

          <div className="mt-2 rounded-md bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-bold tracking-wider text-[#1B365D]">
            {registration.qr_token}
          </div>

          <div className="mt-3 w-full rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] grid grid-cols-2 gap-x-3 gap-y-1.5">
            <div>
              <span className="text-slate-500 block">Student</span>
              <span className="font-semibold text-slate-900">{student.full_name}</span>
            </div>
            <div>
              <span className="text-slate-500 block">PRN Number</span>
              <span className="font-mono font-bold text-[#1B365D]">{student.prn}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Branch / Sem</span>
              <span className="font-medium text-slate-800">
                {student.branch_code} • Sem {student.semester} ({student.academic_year})
              </span>
            </div>
            <div className="flex items-start gap-1 text-slate-600">
              <Calendar className="w-3 h-3 text-[#D97706] shrink-0 mt-0.5" />
              <span>{registration.event_date} • {registration.start_time}</span>
            </div>
            <div className="col-span-2 flex items-center gap-1 pt-1 border-t border-slate-200 text-slate-600">
              <MapPin className="w-3 h-3 text-[#D97706] shrink-0" />
              <span className="truncate">{registration.venue}</span>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-1 text-[10px] font-medium text-emerald-700">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Authenticated EventSphere Pass • Non-Transferable</span>
          </div>
        </div>
      </div>

      <div className="no-print mt-3 flex items-center gap-2.5">
        <button onClick={handleDownload} className="su-btn-primary flex-1 py-2 text-xs">
          <Download className="w-4 h-4" />
          Download QR
        </button>
        <button onClick={() => window.print()} className="su-btn-secondary flex-1 py-2 text-xs">
          <Printer className="w-4 h-4" />
          Print Pass
        </button>
      </div>
    </Modal>
  );
};
