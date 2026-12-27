import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer, Download, ExternalLink, ShieldCheck } from 'lucide-react';
import { Modal } from './Ui';
import { INSTITUTION, UniversityLogo, SibsaLogo } from './UniversityBrand';
import type { Certificate } from '../types';

export const CertificateModal: React.FC<{
  open: boolean;
  onClose: () => void;
  certificate: Certificate | null;
}> = ({ open, onClose, certificate }) => {
  const [verifyQr, setVerifyQr] = useState('');

  useEffect(() => {
    if (!open || !certificate?.certificate_code) return;
    const verifyUrl = `${window.location.origin}/verify-certificate?code=${encodeURIComponent(certificate.certificate_code)}`;
    QRCode.toDataURL(verifyUrl, {
      width: 140,
      margin: 1,
      color: { dark: '#1B365D', light: '#FFFFFF' },
    })
      .then(setVerifyQr)
      .catch(console.error);
  }, [open, certificate]);

  if (!certificate) return null;

  const isCustomUploadedFile = Boolean(certificate.file_url);
  const studentName = certificate.student_name || 'Student';
  const branchText = certificate.branch_name || certificate.branch_code || 'Integrated B.Tech';
  const hasImageTemplate =
    certificate.certificate_template_url &&
    /\.(png|jpg|jpeg|webp)$/i.test(certificate.certificate_template_url);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Official Event Certificate"
      subtitle={`Verification Code: ${certificate.certificate_code}`}
      maxWidth="max-w-4xl"
    >
      {isCustomUploadedFile && (
        <div className="no-print mb-4 rounded-xl bg-blue-50 border border-blue-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-[#1B365D]">
            <p className="font-semibold">Event-specific faculty-uploaded certificate attached</p>
            <p className="text-xs text-slate-600">You may download the original file directly or print the official summary below.</p>
          </div>
          <a
            href={certificate.file_url!}
            target="_blank"
            rel="noreferrer"
            className="su-btn-primary text-xs py-2"
          >
            <Download className="w-4 h-4" />
            Download Uploaded File
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      <div
        className="printable-area relative rounded-xl border-[6px] border-double border-[#1B365D] bg-white p-6 sm:p-10 shadow-sm overflow-hidden"
        style={
          hasImageTemplate
            ? {
                backgroundImage: `linear-gradient(rgba(255,255,255,0.88), rgba(255,255,255,0.88)), url(${certificate.certificate_template_url})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }
            : undefined
        }
      >
        {/* Corner accent bars */}
        <div className="absolute top-0 left-0 w-24 h-2 bg-[#D97706]" />
        <div className="absolute top-0 right-0 w-24 h-2 bg-[#1B365D]" />
        <div className="absolute bottom-0 left-0 w-24 h-2 bg-[#1B365D]" />
        <div className="absolute bottom-0 right-0 w-24 h-2 bg-[#D97706]" />

        <div className="text-center">
          <div className="inline-flex items-center justify-center gap-5">
            <UniversityLogo className="h-14 sm:h-16" />
            <div className="h-12 w-px bg-slate-200" />
            <SibsaLogo className="h-14 w-14 sm:h-16 sm:w-16" />
          </div>
          <p className="mt-2 text-xs sm:text-sm font-bold tracking-[0.14em] text-[#1B365D]">
            {INSTITUTION.college}
          </p>
          <p className="text-xs font-semibold tracking-[0.1em] text-[#D97706]">
            {INSTITUTION.department}
          </p>

          <div className="mt-6 inline-block border-y-2 border-amber-400/70 px-8 py-2">
            <h2
              className="text-2xl sm:text-4xl font-bold text-[#1B365D]"
              style={{ fontFamily: 'var(--font-serif)' }}
            >
              Certificate of Participation
            </h2>
          </div>

          <p className="mt-6 text-sm sm:text-base text-slate-600">
            This is to certify that
          </p>

          <p
            className="mt-2 text-2xl sm:text-4xl font-bold text-slate-900 border-b border-slate-300 inline-block px-6 pb-1"
            style={{ fontFamily: 'var(--font-serif)' }}
          >
            {studentName}
          </p>

          <p className="mt-2 text-xs sm:text-sm font-semibold text-[#1B365D]">
            PRN: <span className="font-mono">{certificate.prn}</span>
            {certificate.semester ? `  •  Semester ${certificate.semester}` : ''}
            {certificate.academic_year ? `  •  AY ${certificate.academic_year}` : ''}
          </p>

          <p className="mt-5 max-w-2xl mx-auto text-sm sm:text-base leading-relaxed text-slate-700">
            of the Programme <strong>Integrated B.Tech – {branchText}</strong> has actively
            participated in <strong>{certificate.event_title}</strong>
            {(certificate.category || certificate.event_category)
              ? ` (${certificate.category || certificate.event_category})`
              : ''}
            , organized by the Department of Integrated B.Tech, College of Engineering,
            Sanjivani University on <strong>{certificate.event_date}</strong>
            {certificate.venue ? ` at ${certificate.venue}` : ''}.
          </p>

          {certificate.issue_note && (
            <p className="mt-3 text-xs italic text-slate-500 max-w-xl mx-auto">
              {certificate.issue_note}
            </p>
          )}
        </div>

        <div className="mt-10 pt-6 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            {verifyQr && (
              <img
                src={verifyQr}
                alt="Certificate Verification QR"
                className="w-20 h-20 rounded border border-slate-200 p-1 bg-white"
              />
            )}
            <div className="text-left">
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                <ShieldCheck className="w-3.5 h-3.5" />
                Verified Digital Credential
              </div>
              <p className="font-mono text-xs font-bold text-[#1B365D] mt-0.5">
                {certificate.certificate_code}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Issued: {certificate.issued_at ? certificate.issued_at.slice(0, 10) : 'Verified'}
              </p>
            </div>
          </div>

          <div className="text-center sm:text-right">
            <div className="w-48 border-b border-slate-400 mb-1.5 ml-auto" />
            <p className="text-sm font-bold text-[#1B365D]">
              {certificate.certificate_signatory_name || 'Sachin Babulal Jadhav'}
            </p>
            <p className="text-xs text-slate-600">
              {certificate.certificate_signatory_title || 'Head of Department of Integrated Bachelor of Technology'}
            </p>
            <p className="text-[11px] font-semibold text-slate-500">
              School of Engineering and Technology, Sanjivani University, Kopargaon, 423601, India.
            </p>
          </div>
        </div>
      </div>

      <div className="no-print mt-5 flex flex-wrap items-center justify-end gap-3">
        <button onClick={onClose} className="su-btn-secondary">Close</button>
        <button onClick={() => window.print()} className="su-btn-primary">
          <Printer className="w-4 h-4" />
          Print / Save as PDF
        </button>
      </div>
    </Modal>
  );
};
