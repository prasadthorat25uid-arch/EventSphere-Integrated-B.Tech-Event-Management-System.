import React, { useEffect, useState, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  Upload,
  Award,
  Download,
  Printer,
  Eye,
  FileSpreadsheet,
} from 'lucide-react';
import { api, downloadAuthenticatedCsv } from '../../api';
import type { Branch, Certificate, EventItem, ParticipationPhoto, Registration } from '../../types';
import { StatusBadge, EmptyState } from '../../components/Ui';
import { CertificateModal } from '../../components/CertificateModal';
import { UniversityLogo, INSTITUTION } from '../../components/UniversityBrand';

export const PhotosApprovalPanel: React.FC<{
  photos: ParticipationPhoto[];
  onRefresh: () => Promise<void>;
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ photos, onRefresh, toast }) => {
  const review = async (id: number, status: 'approved' | 'rejected') => {
    const note = status === 'rejected' ? window.prompt('Optional rejection remark:') || 'Needs clearer event proof.' : 'Approved by faculty.';
    try {
      await api(`/api/admin/photos/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, review_note: note }),
      });
      toast('success', `Photo ${status}.`);
      await onRefresh();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  if (photos.length === 0) {
    return <EmptyState icon={<Eye className="w-8 h-8" />} title="No participation photographs submitted yet" description="When students upload event photos from their portal, they will appear here for approval." />;
  }

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {photos.map((p) => (
        <div key={p.id} className="su-card overflow-hidden flex flex-col">
          <img src={p.image_url} alt={p.caption || p.event_title} className="h-48 w-full object-cover bg-slate-100" />
          <div className="p-4 flex-1 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#1B365D]">{p.event_title}</p>
                <p className="text-[11px] text-slate-600">{p.student_name} ({p.prn} • {p.branch_code})</p>
              </div>
              <StatusBadge status={p.status} />
            </div>
            {p.caption && <p className="text-xs text-slate-600">{p.caption}</p>}
            <div className="mt-auto pt-3 border-t border-slate-100 flex gap-2">
              <button onClick={() => review(p.id, 'approved')} className="su-btn-primary flex-1 text-xs py-1.5 bg-emerald-700 hover:bg-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve
              </button>
              <button onClick={() => review(p.id, 'rejected')} className="su-btn-secondary flex-1 text-xs py-1.5 text-rose-700 border-rose-200">
                <XCircle className="w-3.5 h-3.5" /> Reject
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export const CertificatesPanel: React.FC<{
  certificates: Certificate[];
  events: EventItem[];
  registrations: Registration[];
  onRefresh: () => Promise<void>;
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ certificates, events, registrations, onRefresh, toast }) => {
  const [bulkEventId, setBulkEventId] = useState(events[0]?.id ? String(events[0].id) : '');
  const [uploadEventId, setUploadEventId] = useState(events[0]?.id ? String(events[0].id) : '');
  const [uploadStudentId, setUploadStudentId] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [previewCert, setPreviewCert] = useState<Certificate | null>(null);

  const eventStudents = registrations.filter((r) => String(r.event_id) === uploadEventId);

  const setCertStatus = async (id: number, status: 'approved' | 'rejected') => {
    try {
      await api(`/api/admin/certificates/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast('success', `Certificate ${status}.`);
      await onRefresh();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const bulkIssue = async () => {
    if (!bulkEventId) return;
    try {
      const res = await api<{ issuedCount: number; totalAttendees: number }>('/api/admin/certificates/bulk-issue', {
        method: 'POST',
        body: JSON.stringify({ event_id: Number(bulkEventId) }),
      });
      toast('success', `Issued/approved ${res.issuedCount} certificate(s) out of ${res.totalAttendees} verified attendees.`);
      await onRefresh();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const uploadCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !uploadEventId || !uploadStudentId) return;
    const fd = new FormData();
    fd.append('event_id', uploadEventId);
    fd.append('student_id', uploadStudentId);
    fd.append('file', uploadFile);
    try {
      await api('/api/admin/certificates/upload', { method: 'POST', body: fd });
      toast('success', 'Custom event-specific certificate uploaded and issued!');
      setUploadFile(null);
      await onRefresh();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="su-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1B365D]">Bulk Issue for Verified Attendees</h3>
          <p className="text-xs text-slate-500">Automatically approve and issue digital certificates to every student marked Present.</p>
          <div className="flex gap-2">
            <select value={bulkEventId} onChange={(e) => setBulkEventId(e.target.value)} className="su-input text-xs flex-1">
              {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
            </select>
            <button onClick={bulkIssue} className="su-btn-primary text-xs shrink-0">
              <Award className="w-4 h-4" /> Issue All
            </button>
          </div>
        </div>

        <form onSubmit={uploadCustom} className="su-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1B365D]">Upload Event-Specific Certificate File</h3>
          <div className="grid sm:grid-cols-2 gap-2">
            <select value={uploadEventId} onChange={(e) => { setUploadEventId(e.target.value); setUploadStudentId(''); }} className="su-input text-xs">
              {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
            </select>
            <select required value={uploadStudentId} onChange={(e) => setUploadStudentId(e.target.value)} className="su-input text-xs">
              <option value="">Select registered student…</option>
              {eventStudents.map((r) => (
                <option key={r.student_id} value={r.student_id}>
                  {r.student_name} ({r.prn})
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <input required type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setUploadFile(e.target.files?.[0] || null)} className="su-input text-xs flex-1" />
            <button type="submit" className="su-btn-accent text-xs shrink-0">
              <Upload className="w-4 h-4" /> Upload
            </button>
          </div>
        </form>
      </div>

      <div className="su-card overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Student</th>
              <th className="px-4 py-3">Event</th>
              <th className="px-4 py-3">Verification Code</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {certificates.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900">{c.student_name}</p>
                  <p className="text-xs font-mono text-slate-500">{c.prn} • {c.branch_code}</p>
                </td>
                <td className="px-4 py-3 text-xs text-slate-700">{c.event_title}</td>
                <td className="px-4 py-3 font-mono text-xs text-[#1B365D]">{c.certificate_code}</td>
                <td className="px-4 py-3"><StatusBadge status={c.status} /></td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  <button onClick={() => setPreviewCert(c)} className="rounded-lg p-1.5 text-[#1B365D] hover:bg-slate-100" title="Preview">
                    <Eye className="w-4 h-4" />
                  </button>
                  {c.status !== 'approved' && (
                    <button onClick={() => setCertStatus(c.id, 'approved')} className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50" title="Approve & Issue">
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                  )}
                  {c.status === 'pending' && (
                    <button onClick={() => setCertStatus(c.id, 'rejected')} className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50" title="Reject">
                      <XCircle className="w-4 h-4" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <CertificateModal open={Boolean(previewCert)} onClose={() => setPreviewCert(null)} certificate={previewCert} />
    </div>
  );
};

export const ReportsPanel: React.FC<{
  branches: Branch[];
  categories: string[];
  academicYears: string[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ branches, categories, academicYears, toast }) => {
  const [filters, setFilters] = useState({ branch: 'all', semester: 'all', academic_year: 'all', category: 'all' });
  const [report, setReport] = useState<{ summary: any; rows: any[] } | null>(null);

  const buildQuery = useCallback(() => {
    const q = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v !== 'all') q.set(k, v); });
    return q.toString();
  }, [filters]);

  useEffect(() => {
    api<{ summary: any; rows: any[] }>(`/api/admin/reports?${buildQuery()}`)
      .then(setReport)
      .catch((e) => toast('error', e.message));
  }, [buildQuery, toast]);

  const exportCsv = async () => {
    try {
      const qs = buildQuery();
      await downloadAuthenticatedCsv(
        `/api/admin/reports?${qs ? qs + '&' : ''}format=csv`,
        'sanjivani-ibtech-eventsphere-report.csv'
      );
      toast('success', 'CSV report downloaded.');
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print su-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#1B365D]">Department-Wise Participation Reports</h2>
            <p className="text-xs text-slate-500">Filter by branch, semester, academic year, or event category and export CSV / Print PDF.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={exportCsv} className="su-btn-primary text-xs">
              <Download className="w-4 h-4" /> Export CSV
            </button>
            <button onClick={() => window.print()} className="su-btn-secondary text-xs">
              <Printer className="w-4 h-4" /> Print / PDF
            </button>
          </div>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select value={filters.branch} onChange={(e) => setFilters({ ...filters, branch: e.target.value })} className="su-input text-xs">
            <option value="all">All Branches</option>
            {branches.map((b) => <option key={b.id} value={b.code}>{b.code} – {b.name}</option>)}
          </select>
          <select value={filters.semester} onChange={(e) => setFilters({ ...filters, semester: e.target.value })} className="su-input text-xs">
            <option value="all">All Semesters</option>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => <option key={s} value={s}>Semester {s}</option>)}
          </select>
          <select value={filters.academic_year} onChange={(e) => setFilters({ ...filters, academic_year: e.target.value })} className="su-input text-xs">
            <option value="all">All Academic Years</option>
            {academicYears.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} className="su-input text-xs">
            <option value="all">All 12 Event Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>

      {report && (
        <div className="printable-area su-card p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div className="flex items-center gap-4">
              <UniversityLogo className="h-10" />
              <div className="border-l border-slate-200 pl-4">
                <p className="text-xs font-bold tracking-wider text-[#1B365D]">{INSTITUTION.college}</p>
                <p className="text-[11px] font-semibold text-[#D97706]">{INSTITUTION.department}</p>
                <p className="text-xs text-slate-600">EventSphere Participation & Certification Report</p>
              </div>
            </div>
            <FileSpreadsheet className="w-6 h-6 text-[#1B365D] no-print" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <p className="text-xl font-extrabold text-[#1B365D]">{report.summary.totalRecords}</p>
              <p className="text-[11px] text-slate-500">Registrations</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <p className="text-xl font-extrabold text-[#1B365D]">{report.summary.uniqueStudents}</p>
              <p className="text-[11px] text-slate-500">Unique Students</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-3 border border-emerald-200">
              <p className="text-xl font-extrabold text-emerald-700">{report.summary.presentCount}</p>
              <p className="text-[11px] text-emerald-700">Verified Present</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-3 border border-amber-200">
              <p className="text-xl font-extrabold text-amber-700">{report.summary.certificatesApproved}</p>
              <p className="text-[11px] text-amber-700">Certs Issued</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Student / PRN</th>
                  <th className="px-3 py-2.5">Branch / Sem</th>
                  <th className="px-3 py-2.5">Event</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Attendance</th>
                  <th className="px-3 py-2.5">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((r, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2.5"><strong>{r.full_name}</strong><span className="block font-mono text-[11px] text-slate-500">{r.prn}</span></td>
                    <td className="px-3 py-2.5">{r.branch_code} • Sem {r.semester}</td>
                    <td className="px-3 py-2.5"><span className="font-medium">{r.event_title}</span><span className="block text-[10px] text-slate-500">{r.category}</span></td>
                    <td className="px-3 py-2.5">{r.event_date}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.attendance_status} /></td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.certificate_status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
