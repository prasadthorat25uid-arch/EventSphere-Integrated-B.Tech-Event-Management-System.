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
  events?: EventItem[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ branches, categories, academicYears, events = [], toast }) => {
  const [filters, setFilters] = useState({
    type: 'complete',
    event_id: 'all',
    branch: 'all',
    category: 'all',
    from: '',
    to: '',
  });
  const [report, setReport] = useState<{ summary: any; rows: any[] } | null>(null);

  const buildQuery = useCallback(() => {
    const q = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'all') q.set(k, v);
    });
    return q.toString();
  }, [filters]);

  useEffect(() => {
    api<{ summary: any; rows: any[] }>(`/api/admin/reports?${buildQuery()}`)
      .then(setReport)
      .catch((e) => toast('error', e.message));
  }, [buildQuery, toast]);

  const exportCsv = async (overrideType?: string) => {
    try {
      const q = new URLSearchParams(buildQuery());
      const reportType = overrideType || filters.type;
      q.set('type', reportType);
      q.set('format', 'csv');
      await downloadAuthenticatedCsv(
        `/api/admin/reports?${q.toString()}`,
        `sanjivani-eventsphere-${reportType}-report.csv`
      );
      toast('success', `${reportType.replace(/_/g, ' ')} CSV report downloaded.`);
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="no-print su-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#1B365D]">Reports & Exports (Excel / CSV)</h2>
            <p className="text-xs text-slate-500">Filter by event, date range, branch, or category and download any of the 5 live reports.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => exportCsv()} className="su-btn-primary text-xs">
              <Download className="w-4 h-4" /> Download Selected CSV
            </button>
            <button onClick={() => window.print()} className="su-btn-secondary text-xs">
              <Printer className="w-4 h-4" /> Print / PDF
            </button>
          </div>
        </div>

        {/* 5 One-Click Report Download Chips */}
        <div className="flex flex-wrap gap-2">
          {[
            ['registration', 'Registration Report'],
            ['attendance', 'Attendance Report'],
            ['feedback', 'Feedback Report'],
            ['certificate_delivery', 'Certificate Delivery Report'],
            ['complete', 'Complete Event Report'],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => exportCsv(key)}
              className="su-btn-secondary text-xs py-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> {label}
            </button>
          ))}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} className="su-input text-xs">
            <option value="complete">Complete Event Report</option>
            <option value="registration">Registration Report</option>
            <option value="attendance">Attendance Report</option>
            <option value="feedback">Feedback Report</option>
            <option value="certificate_delivery">Certificate Delivery Report</option>
          </select>
          <select value={filters.event_id} onChange={(e) => setFilters({ ...filters, event_id: e.target.value })} className="su-input text-xs">
            <option value="all">All Events</option>
            {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title}</option>)}
          </select>
          <select value={filters.branch} onChange={(e) => setFilters({ ...filters, branch: e.target.value })} className="su-input text-xs">
            <option value="all">All Branches</option>
            {branches.map((b) => <option key={b.id} value={b.code}>{b.code}</option>)}
          </select>
          <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} className="su-input text-xs">
            <option value="all">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input type="date" value={filters.from} onChange={(e) => setFilters({ ...filters, from: e.target.value })} className="su-input text-xs" title="From Date" />
          <input type="date" value={filters.to} onChange={(e) => setFilters({ ...filters, to: e.target.value })} className="su-input text-xs" title="To Date" />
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
                <p className="text-xs text-slate-600">EventSphere Live Report ({filters.type.replace(/_/g, ' ')})</p>
              </div>
            </div>
            <FileSpreadsheet className="w-6 h-6 text-[#1B365D] no-print" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <div className="rounded-lg bg-slate-50 p-3 border border-slate-200">
              <p className="text-xl font-extrabold text-[#1B365D]">{report.summary.totalRecords}</p>
              <p className="text-[11px] text-slate-500">Registrations</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-3 border border-emerald-200">
              <p className="text-xl font-extrabold text-emerald-700">{report.summary.presentCount}</p>
              <p className="text-[11px] text-emerald-700">Present ({report.summary.absentCount} absent)</p>
            </div>
            <div className="rounded-lg bg-indigo-50 p-3 border border-indigo-200">
              <p className="text-xl font-extrabold text-indigo-700">{report.summary.feedbackCount}</p>
              <p className="text-[11px] text-indigo-700">Feedback Entries</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-3 border border-amber-200">
              <p className="text-xl font-extrabold text-amber-700">{report.summary.certificatesDelivered}</p>
              <p className="text-[11px] text-amber-700">Certs Delivered</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 font-bold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5">Student / PRN</th>
                  <th className="px-3 py-2.5">Branch</th>
                  <th className="px-3 py-2.5">Event</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Attendance</th>
                  <th className="px-3 py-2.5">Feedback</th>
                  <th className="px-3 py-2.5">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.rows.map((r, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2.5"><strong>{r.full_name}</strong><span className="block font-mono text-[11px] text-slate-500">{r.prn}</span></td>
                    <td className="px-3 py-2.5">{r.branch_code}</td>
                    <td className="px-3 py-2.5"><span className="font-medium">{r.event_title}</span><span className="block text-[10px] text-slate-500">{r.category}</span></td>
                    <td className="px-3 py-2.5">{r.event_date}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.attendance_status} /></td>
                    <td className="px-3 py-2.5">{r.feedback_rating ? `${r.feedback_rating}/5 ★` : '—'}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.certificate_status === 'sent' ? 'approved' : r.certificate_status === 'failed' ? 'rejected' : 'pending'} label={r.certificate_status.replace(/_/g, ' ')} /></td>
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
