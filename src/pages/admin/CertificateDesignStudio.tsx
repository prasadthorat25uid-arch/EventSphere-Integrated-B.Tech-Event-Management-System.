import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Edit3,
  Copy,
  Trash2,
  Archive,
  FileDown,
  Package,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  History,
  Link2,
} from 'lucide-react';
import { api, getToken } from '../../api';
import type { CertificateTemplate, EventItem } from '../../types';
import { Modal, StatusBadge } from '../../components/Ui';
import { CertificateEditor } from './CertificateEditor';

interface StudioProps {
  events: EventItem[];
  onRefreshEvents?: () => Promise<void>;
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}

export const CertificateDesignStudio: React.FC<StudioProps> = ({ events, onRefreshEvents, toast }) => {
  const [templates, setTemplates] = useState<CertificateTemplate[]>([]);
  const [editing, setEditing] = useState<Partial<CertificateTemplate> | null>(null);
  const [assignTpl, setAssignTpl] = useState<CertificateTemplate | null>(null);
  const [assignEventId, setAssignEventId] = useState('');
  const [bulkEventId, setBulkEventId] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkReport, setBulkReport] = useState<any>(null);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [showAudit, setShowAudit] = useState(false);

  const load = useCallback(async () => {
    try {
      const [tRes, lRes] = await Promise.all([
        api<{ templates: CertificateTemplate[] }>('/api/studio/templates'),
        api<{ logs: any[] }>('/api/studio/audit-logs'),
      ]);
      setTemplates(tRes.templates);
      setAuditLogs(lRes.logs);
      if (events.length > 0 && !bulkEventId) setBulkEventId(String(events[0].id));
    } catch (e: any) {
      toast('error', e.message || 'Failed to load studio templates.');
    }
  }, [events, bulkEventId, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const startNew = () => {
    setEditing({
      name: 'New Event Certificate Design',
      orientation: 'landscape',
      page_size: 'A4',
      width_mm: 297,
      height_mm: 210,
      background_color: '#FFFFFF',
      border_style: 'double-navy',
      border_color: '#1B365D',
      accent_color: '#D97706',
      status: 'draft',
      elements: [
        { id: 'el-logo', type: 'image', label: 'University Logo', src: '/branding/sanjivani-university-logo.png', x: 34, y: 6, w: 32, h: 12 },
        { id: 'el-dept', type: 'text', label: 'Department', content: 'COLLEGE OF ENGINEERING • {{DEPARTMENT}}', x: 10, y: 20, w: 80, h: 5, fontSize: 13, fontFamily: 'sans', fontWeight: 'bold', color: '#1B365D', align: 'center' },
        { id: 'el-title', type: 'text', label: 'Certificate Title', content: 'Certificate of Participation', x: 10, y: 29, w: 80, h: 9, fontSize: 34, fontFamily: 'serif', fontWeight: 'bold', color: '#1B365D', align: 'center' },
        { id: 'el-name', type: 'text', label: 'Student Name', content: '{{STUDENT_NAME}}', x: 10, y: 44, w: 80, h: 9, fontSize: 30, fontFamily: 'serif', fontWeight: 'bold', color: '#0F172A', align: 'center' },
        { id: 'el-prn', type: 'text', label: 'PRN & Branch', content: 'PRN: {{PRN_NUMBER}} • {{PROGRAMME}} ({{BRANCH}})', x: 10, y: 53.5, w: 80, h: 5, fontSize: 12, fontFamily: 'sans', fontWeight: 'bold', color: '#1B365D', align: 'center' },
        { id: 'el-body', type: 'text', label: 'Description', content: 'for successfully participating in {{EVENT_NAME}}, held on {{EVENT_DATE}}, organized by {{UNIVERSITY_NAME}}.', x: 12, y: 60.5, w: 76, h: 11, fontSize: 13.5, fontFamily: 'sans', fontWeight: 'normal', color: '#334155', align: 'center' },
        { id: 'el-qr', type: 'qr', label: 'QR Code', x: 8, y: 74, w: 11.5, h: 17 },
        { id: 'el-meta', type: 'text', label: 'Certificate ID', content: 'Certificate ID: {{CERTIFICATE_ID}}\nIssued On: {{ISSUE_DATE}}', x: 21, y: 79, w: 30, h: 9, fontSize: 10, fontFamily: 'mono', fontWeight: 'normal', color: '#334155', align: 'left' },
        { id: 'el-sig', type: 'text', label: 'Signatory', content: 'Sachin Babulal Jadhav\nHOD – Integrated B.Tech, {{UNIVERSITY_NAME}}', x: 56, y: 80, w: 38, h: 10, fontSize: 11, fontFamily: 'sans', fontWeight: 'bold', color: '#1B365D', align: 'center' },
      ],
    });
  };

  const openPdfPreview = async (tpl: CertificateTemplate) => {
    try {
      const token = getToken();
      const res = await fetch(`/api/studio/templates/${tpl.id}/preview-pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({}),
      });
      if (!res.ok) throw new Error('Preview failed.');
      const url = URL.createObjectURL(await res.blob());
      setPdfPreviewUrl(url);
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const duplicate = async (id: number) => {
    await api(`/api/studio/templates/${id}/duplicate`, { method: 'POST' });
    toast('success', 'Template duplicated.');
    await load();
  };

  const archive = async (id: number) => {
    await api(`/api/studio/templates/${id}/archive`, { method: 'POST' });
    toast('success', 'Template archived.');
    await load();
  };

  const remove = async (id: number) => {
    if (!window.confirm('Delete this unused certificate template?')) return;
    try {
      await api(`/api/studio/templates/${id}`, { method: 'DELETE' });
      toast('success', 'Template deleted.');
      await load();
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  const saveAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTpl) return;
    await api(`/api/studio/templates/${assignTpl.id}/assign`, {
      method: 'POST',
      body: JSON.stringify({ event_id: assignEventId ? Number(assignEventId) : null }),
    });
    toast('success', 'Template assigned to event.');
    setAssignTpl(null);
    await load();
    if (onRefreshEvents) await onRefreshEvents();
  };

  const runBulkGenerate = async () => {
    if (!bulkEventId) return;
    setBulkBusy(true);
    setBulkReport(null);
    try {
      const res = await api(`/api/studio/events/${bulkEventId}/generate-bulk`, { method: 'POST' });
      setBulkReport(res);
      toast('success', `Generated ${res.successCount} personalized PDF certificate(s)!`);
      await load();
    } catch (e: any) {
      toast('error', e.message || 'Bulk generation failed.');
    } finally {
      setBulkBusy(false);
    }
  };

  const downloadZip = async (eventId: string | number) => {
    try {
      const token = getToken();
      const res = await fetch(`/api/studio/events/${eventId}/bulk-zip`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) {
        const d = await res.json().catch(() => null);
        throw new Error(d?.error || 'ZIP download failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Event_${eventId}_Certificates_ZIP.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast('success', 'ZIP package (PDFs + Certificate_Index.csv) downloaded.');
    } catch (e: any) {
      toast('error', e.message);
    }
  };

  if (editing) {
    return (
      <CertificateEditor
        initial={editing}
        events={events}
        onSaved={load}
        onClose={() => setEditing(null)}
        toast={toast}
      />
    );
  }

  const bulkEvent = events.find((e) => String(e.id) === bulkEventId);
  const assignedTemplateForBulk = templates.find((t) => String(t.event_id) === bulkEventId && t.status !== 'archived');

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#102442] via-[#1B365D] to-[#2B4C7E] text-white p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-amber-300">
            Sanjivani University • Integrated B.Tech
          </p>
          <h2 className="text-xl sm:text-2xl font-extrabold mt-0.5 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-300" />
            CERTIFICATE DESIGN STUDIO
          </h2>
          <p className="text-xs text-slate-200 mt-1 max-w-2xl">
            Design event-specific certificates with drag-and-drop elements, automatic student placeholders, live QR verification codes, pdf-lib generation, and bulk ZIP packaging with CSV index.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setShowAudit((v) => !v)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 hover:bg-white/20 px-4 py-2.5 text-xs font-semibold">
            <History className="w-4 h-4" /> Audit Log ({auditLogs.length})
          </button>
          <button onClick={startNew} className="su-btn-accent text-xs py-2.5">
            <Plus className="w-4 h-4" /> Create New Design
          </button>
        </div>
      </div>

      {/* Bulk Certificate Generation Card */}
      <div className="su-card p-5 border-l-4 border-l-[#D97706] space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-[#1B365D]">Bulk Certificate Generation & ZIP Export</h3>
            <p className="text-xs text-slate-500">
              Automatically generates individual personalized PDFs (named e.g. <code className="font-mono text-[#1B365D]">Student_Name_Event_Name_Certificate.pdf</code>) for all verified Present / approved students, plus <code className="font-mono">Certificate_Index.csv</code>.
            </p>
          </div>
          {bulkEvent && (
            <span className="rounded-lg bg-slate-100 border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700">
              {bulkEvent.attended_count || 0} Verified Eligible Students
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <select value={bulkEventId} onChange={(e) => { setBulkEventId(e.target.value); setBulkReport(null); }} className="su-input text-xs flex-1">
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title} ({ev.event_date}) — {ev.attended_count || 0} Present
              </option>
            ))}
          </select>
          {assignedTemplateForBulk && (
            <button onClick={() => openPdfPreview(assignedTemplateForBulk)} className="su-btn-secondary text-xs shrink-0">
              <FileDown className="w-4 h-4" /> Preview PDF First
            </button>
          )}
          <button onClick={runBulkGenerate} disabled={bulkBusy} className="su-btn-primary text-xs shrink-0">
            <Sparkles className="w-4 h-4" />
            {bulkBusy ? 'Generating PDFs…' : 'Generate All Approved Certificates'}
          </button>
          <button onClick={() => downloadZip(bulkEventId)} className="su-btn-accent text-xs shrink-0">
            <Package className="w-4 h-4" /> Download ZIP
          </button>
        </div>

        {!assignedTemplateForBulk ? (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 shrink-0" />
            No template is currently assigned to this event. Assign an event-specific template below to prevent using the wrong event's design.
          </p>
        ) : (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            Assigned template: <strong>{assignedTemplateForBulk.name}</strong> (v{assignedTemplateForBulk.version}) — snapshot will be preserved on every issued certificate.
          </p>
        )}

        {bulkReport && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-900">
                Generation Complete: {bulkReport.successCount} succeeded, {bulkReport.failureCount} failed (out of {bulkReport.total})
              </span>
              <button onClick={() => downloadZip(bulkEventId)} className="su-btn-primary text-xs py-1.5">
                <Package className="w-3.5 h-3.5" /> Download All as ZIP + CSV Index
              </button>
            </div>
            <div className="max-h-40 overflow-y-auto bg-white rounded-lg border border-slate-200 divide-y divide-slate-100 text-[11px]">
              {bulkReport.results.map((r: any, idx: number) => (
                <div key={idx} className="px-3 py-2 flex items-center justify-between gap-2">
                  <span><strong>{r.student_name}</strong> ({r.prn}) — <span className="font-mono text-slate-500">{r.filename || r.error}</span></span>
                  {r.status === 'success' ? (
                    <a href={r.pdf_url} target="_blank" rel="noreferrer" className="font-bold text-[#1B365D] hover:underline">Open PDF</a>
                  ) : (
                    <span className="text-rose-700 font-bold">Failed</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Audit Log Drawer */}
      {showAudit && (
        <div className="su-card p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#1B365D]">Certificate Issuance & Template Audit History</h3>
          <div className="max-h-56 overflow-y-auto overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Timestamp</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Actor</th>
                  <th className="px-3 py-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3 py-2 whitespace-nowrap">{l.created_at}</td>
                    <td className="px-3 py-2 font-semibold uppercase text-[10px]">{l.action.replace(/_/g, ' ')}</td>
                    <td className="px-3 py-2">{l.actor_name}</td>
                    <td className="px-3 py-2 text-slate-600">{l.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Template Management Table */}
      <div className="su-card overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="bg-slate-50 uppercase font-bold text-slate-500 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Preview</th>
              <th className="px-4 py-3">Template Name</th>
              <th className="px-4 py-3">Event Assigned</th>
              <th className="px-3 py-3">Created / Updated</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Generated</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {templates.map((t) => (
              <tr key={t.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3">
                  <div
                    className="w-24 rounded border shadow-2xs flex flex-col items-center justify-center p-1 text-center"
                    style={{
                      aspectRatio: `${t.width_mm} / ${t.height_mm}`,
                      backgroundColor: t.background_color,
                      borderColor: t.border_color,
                      borderWidth: 2,
                    }}
                  >
                    <span className="text-[7px] font-bold" style={{ color: t.border_color }}>SANJIVANI</span>
                    <span className="text-[6px] mt-0.5 truncate max-w-full" style={{ color: t.accent_color }}>{t.orientation.toUpperCase()}</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <p className="font-bold text-slate-900">{t.name} <span className="font-mono text-[10px] text-slate-400">v{t.version}</span></p>
                  <p className="text-[11px] text-slate-500 max-w-xs line-clamp-1">{t.description}</p>
                </td>
                <td className="px-4 py-3">
                  {t.event_title ? (
                    <span className="font-semibold text-[#1B365D]">{t.event_title}</span>
                  ) : (
                    <span className="text-slate-400 italic">Unassigned</span>
                  )}
                </td>
                <td className="px-3 py-3 text-slate-600 whitespace-nowrap">
                  <span className="block">{t.created_at?.slice(0, 10)}</span>
                  <span className="text-[10px] text-slate-400">Upd: {t.updated_at?.slice(0, 10)}</span>
                </td>
                <td className="px-3 py-3"><StatusBadge status={t.status === 'active' ? 'approved' : t.status === 'archived' ? 'cancelled' : 'draft'} label={t.status} /></td>
                <td className="px-3 py-3 font-bold tabular-nums text-slate-800">{t.generated_count || 0}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                  <button onClick={() => setEditing(t)} className="rounded p-1.5 text-[#1B365D] hover:bg-slate-100" title="Edit in Visual Studio"><Edit3 className="w-4 h-4" /></button>
                  <button onClick={() => openPdfPreview(t)} className="rounded p-1.5 text-emerald-700 hover:bg-emerald-50" title="Preview Real PDF"><FileDown className="w-4 h-4" /></button>
                  <button onClick={() => duplicate(t.id)} className="rounded p-1.5 text-indigo-700 hover:bg-indigo-50" title="Duplicate"><Copy className="w-4 h-4" /></button>
                  <button onClick={() => { setAssignTpl(t); setAssignEventId(t.event_id ? String(t.event_id) : ''); }} className="rounded p-1.5 text-amber-700 hover:bg-amber-50" title="Assign to Event"><Link2 className="w-4 h-4" /></button>
                  <button onClick={() => archive(t.id)} className="rounded p-1.5 text-slate-600 hover:bg-slate-100" title="Archive"><Archive className="w-4 h-4" /></button>
                  <button onClick={() => remove(t.id)} className="rounded p-1.5 text-rose-700 hover:bg-rose-50" title="Delete (unused only)"><Trash2 className="w-4 h-4" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Assign to Event Modal */}
      <Modal open={Boolean(assignTpl)} onClose={() => setAssignTpl(null)} title="Assign Template to Event" subtitle={assignTpl?.name}>
        <form onSubmit={saveAssign} className="space-y-4">
          <select value={assignEventId} onChange={(e) => setAssignEventId(e.target.value)} className="su-input text-xs">
            <option value="">Unassign (Reusable)</option>
            {events.map((ev) => <option key={ev.id} value={ev.id}>{ev.title} ({ev.event_date})</option>)}
          </select>
          <p className="text-xs text-slate-500">
            Assigning a template binds it exclusively to the selected event so students never receive the wrong event's certificate design.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignTpl(null)} className="su-btn-secondary text-xs">Cancel</button>
            <button type="submit" className="su-btn-primary text-xs">Save Assignment</button>
          </div>
        </form>
      </Modal>

      {/* PDF Preview Modal */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[86vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
              <h3 className="font-bold text-[#1B365D] text-sm">Certificate PDF Preview (Sample Student Data)</h3>
              <button onClick={() => { URL.revokeObjectURL(pdfPreviewUrl); setPdfPreviewUrl(null); }} className="su-btn-secondary text-xs py-1.5">Close</button>
            </div>
            <iframe src={pdfPreviewUrl} title="Certificate Preview" className="flex-1 w-full bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
};
