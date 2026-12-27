import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Save,
  ArrowLeft,
  Type,
  Image as ImageIcon,
  QrCode,
  Upload,
  Trash2,
  Eye,
  Edit3,
  FileDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Bold,
  Award,
} from 'lucide-react';
import { api, getToken } from '../../api';
import type { CertificateTemplate, EventItem, StudioElement } from '../../types';

export const PLACEHOLDERS = [
  'STUDENT_NAME',
  'PRN_NUMBER',
  'DEPARTMENT',
  'BRANCH',
  'PROGRAMME',
  'EVENT_NAME',
  'EVENT_DATE',
  'CERTIFICATE_ID',
  'ISSUE_DATE',
  'UNIVERSITY_NAME',
];

export const SAMPLE_DATA: Record<string, string> = {
  STUDENT_NAME: 'Prasad Thorat',
  PRN_NUMBER: 'SU25IBCSE025',
  DEPARTMENT: 'Department of Integrated B.Tech',
  BRANCH: 'Computer Science and Engineering (CSE)',
  PROGRAMME: 'Integrated B.Tech',
  EVENT_NAME: 'AI & ML Workshop 2027',
  EVENT_DATE: '2027-02-05',
  CERTIFICATE_ID: 'SU-IBTECH-2027-SAMPLE-001',
  ISSUE_DATE: new Date().toISOString().slice(0, 10),
  UNIVERSITY_NAME: 'Sanjivani University',
};

function applySample(text: string, event?: EventItem | null) {
  let out = text || '';
  const map = {
    ...SAMPLE_DATA,
    ...(event ? { EVENT_NAME: event.title, EVENT_DATE: event.event_date } : {}),
  };
  for (const [k, v] of Object.entries(map)) {
    out = out.replaceAll(`{{${k}}}`, v);
  }
  return out;
}

interface EditorProps {
  initial: Partial<CertificateTemplate>;
  events: EventItem[];
  onSaved: () => Promise<void>;
  onClose: () => void;
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}

export const CertificateEditor: React.FC<EditorProps> = ({ initial, events, onSaved, onClose, toast }) => {
  const [tpl, setTpl] = useState<Partial<CertificateTemplate>>({
    name: initial.name || 'New Certificate Design',
    description: initial.description || '',
    event_id: initial.event_id ?? null,
    orientation: initial.orientation || 'landscape',
    page_size: initial.page_size || 'A4',
    width_mm: initial.width_mm || 297,
    height_mm: initial.height_mm || 210,
    background_url: initial.background_url || null,
    background_color: initial.background_color || '#FFFFFF',
    border_style: initial.border_style || 'double-navy',
    border_color: initial.border_color || '#1B365D',
    accent_color: initial.accent_color || '#D97706',
    status: initial.status || 'draft',
    elements: initial.elements?.length ? initial.elements : [],
  });

  const [selectedId, setSelectedId] = useState<string | null>(initial.elements?.[0]?.id || null);
  const [previewMode, setPreviewMode] = useState(true);
  const [sampleQr, setSampleQr] = useState('');
  const [saving, setSaving] = useState(false);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
  } | null>(null);

  useEffect(() => {
    QRCode.toDataURL('https://sanjivani.edu.in/verify-certificate?code=SAMPLE', {
      width: 180,
      margin: 1,
      color: { dark: '#1B365D', light: '#FFFFFF' },
    })
      .then(setSampleQr)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!d || !rect) return;
      const dxPct = ((e.clientX - d.startX) / rect.width) * 100;
      const dyPct = ((e.clientY - d.startY) / rect.height) * 100;
      setTpl((prev) => ({
        ...prev,
        elements: (prev.elements || []).map((el) => {
          if (el.id !== d.id) return el;
          if (d.mode === 'move') {
            return {
              ...el,
              x: Math.max(0, Math.min(100 - el.w, Math.round((d.origX + dxPct) * 10) / 10)),
              y: Math.max(0, Math.min(100 - el.h, Math.round((d.origY + dyPct) * 10) / 10)),
            };
          }
          return {
            ...el,
            w: Math.max(6, Math.min(100 - el.x, Math.round((d.origW + dxPct) * 10) / 10)),
            h: Math.max(4, Math.min(100 - el.y, Math.round((d.origH + dyPct) * 10) / 10)),
          };
        }),
      }));
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const elements = tpl.elements || [];
  const selectedEl = elements.find((e) => e.id === selectedId) || null;
  const assignedEvent = events.find((e) => e.id === tpl.event_id) || null;

  const updateEl = (id: string, patch: Partial<StudioElement>) => {
    setTpl((prev) => ({
      ...prev,
      elements: (prev.elements || []).map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
  };

  const addText = () => {
    const id = `el-txt-${Date.now()}`;
    const el: StudioElement = {
      id,
      type: 'text',
      label: 'Custom Text',
      content: 'Double-click or edit in properties panel',
      x: 20, y: 45, w: 60, h: 8,
      fontSize: 16, fontFamily: 'sans', fontWeight: 'normal',
      color: '#1E293B', align: 'center',
    };
    setTpl((prev) => ({ ...prev, elements: [...(prev.elements || []), el] }));
    setSelectedId(id);
  };

  const addUnivLogo = () => {
    const id = `el-logo-${Date.now()}`;
    const el: StudioElement = {
      id,
      type: 'image',
      label: 'Sanjivani University Logo',
      src: '/branding/sanjivani-university-logo.png',
      x: 34, y: 6, w: 32, h: 12,
    };
    setTpl((prev) => ({ ...prev, elements: [...(prev.elements || []), el] }));
    setSelectedId(id);
  };

  const addSibsaLogo = () => {
    const id = `el-sibsa-${Date.now()}`;
    const el: StudioElement = {
      id,
      type: 'image',
      label: 'SIBSA Committee Logo',
      src: '/branding/sibsa-logo.png',
      x: 80, y: 5, w: 12, h: 16,
    };
    setTpl((prev) => ({ ...prev, elements: [...(prev.elements || []), el] }));
    setSelectedId(id);
  };

  const addQr = () => {
    const id = `el-qr-${Date.now()}`;
    const el: StudioElement = { id, type: 'qr', label: 'QR Verification Code', x: 8, y: 74, w: 12, h: 17 };
    setTpl((prev) => ({ ...prev, elements: [...(prev.elements || []), el] }));
    setSelectedId(id);
  };

  const uploadAsset = async (file: File, kind: 'background' | 'logo' | 'signature', label?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await api<{ url: string }>('/api/studio/assets', { method: 'POST', body: fd });
      if (kind === 'background') {
        setTpl((prev) => ({ ...prev, background_url: res.url }));
        toast('success', 'Certificate background uploaded.');
      } else {
        const id = `el-img-${Date.now()}`;
        const el: StudioElement = {
          id,
          type: 'image',
          label: label || (kind === 'signature' ? 'Authorized Signature' : 'Logo'),
          src: res.url,
          x: kind === 'signature' ? 62 : 10,
          y: kind === 'signature' ? 72 : 6,
          w: kind === 'signature' ? 22 : 14,
          h: kind === 'signature' ? 10 : 12,
        };
        setTpl((prev) => ({ ...prev, elements: [...(prev.elements || []), el] }));
        setSelectedId(id);
        toast('success', `${el.label} added to canvas.`);
      }
    } catch (e: any) {
      toast('error', e.message || 'Asset upload failed.');
    }
  };

  const insertPlaceholder = (ph: string) => {
    if (!selectedEl || selectedEl.type !== 'text') {
      toast('info', 'Select a text element first to insert a placeholder.');
      return;
    }
    updateEl(selectedEl.id, { content: `${selectedEl.content || ''} {{${ph}}}`.trim() });
  };

  const saveTemplate = async () => {
    if (!tpl.name?.trim()) return toast('error', 'Please enter a template name.');
    setSaving(true);
    try {
      if (initial.id) {
        await api(`/api/studio/templates/${initial.id}`, {
          method: 'PATCH',
          body: JSON.stringify(tpl),
        });
        toast('success', 'Template saved (version incremented).');
      } else {
        await api('/api/studio/templates', {
          method: 'POST',
          body: JSON.stringify(tpl),
        });
        toast('success', 'New certificate template created.');
      }
      await onSaved();
      onClose();
    } catch (e: any) {
      toast('error', e.message || 'Failed to save template.');
    } finally {
      setSaving(false);
    }
  };

  const previewRealPdf = async () => {
    setPdfBusy(true);
    try {
      const token = getToken();
      const res = await fetch(`/api/studio/templates/${initial.id || 0}/preview-pdf`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ draft_template: tpl }),
      });
      if (!res.ok) throw new Error('Could not generate PDF preview.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setPdfPreviewUrl(url);
    } catch (e: any) {
      toast('error', e.message);
    } finally {
      setPdfBusy(false);
    }
  };

  const setOrientation = (orientation: 'landscape' | 'portrait') => {
    if (tpl.page_size === 'A4') {
      setTpl((p) => ({
        ...p,
        orientation,
        width_mm: orientation === 'portrait' ? 210 : 297,
        height_mm: orientation === 'portrait' ? 297 : 210,
      }));
    } else {
      setTpl((p) => ({ ...p, orientation }));
    }
  };

  const aspectRatio = `${tpl.width_mm || 297} / ${tpl.height_mm || 210}`;

  const renderBorderOverlay = () => {
    const bc = tpl.border_color || '#1B365D';
    const ac = tpl.accent_color || '#D97706';
    if (tpl.border_style === 'none') return null;
    if (tpl.border_style === 'double-navy') {
      return (
        <>
          <div className="pointer-events-none absolute inset-[2.2%] border-[3px]" style={{ borderColor: bc }} />
          <div className="pointer-events-none absolute inset-[3.1%] border" style={{ borderColor: ac }} />
        </>
      );
    }
    if (tpl.border_style === 'solid-navy') {
      return <div className="pointer-events-none absolute inset-[2.4%] border-[4px]" style={{ borderColor: bc }} />;
    }
    if (tpl.border_style === 'corner-gold') {
      return (
        <>
          <div className="pointer-events-none absolute inset-[2.2%] border-2" style={{ borderColor: bc }} />
          <div className="pointer-events-none absolute top-[2.2%] left-[2.2%] w-[12%] h-[1.4%]" style={{ backgroundColor: ac }} />
          <div className="pointer-events-none absolute top-[2.2%] left-[2.2%] w-[0.9%] h-[16%]" style={{ backgroundColor: ac }} />
          <div className="pointer-events-none absolute bottom-[2.2%] right-[2.2%] w-[12%] h-[1.4%]" style={{ backgroundColor: ac }} />
          <div className="pointer-events-none absolute bottom-[2.2%] right-[2.2%] w-[0.9%] h-[16%]" style={{ backgroundColor: ac }} />
        </>
      );
    }
    if (tpl.border_style === 'modern-accent') {
      return (
        <>
          <div className="pointer-events-none absolute top-0 left-0 w-[65%] h-[1.6%]" style={{ backgroundColor: bc }} />
          <div className="pointer-events-none absolute top-0 right-0 w-[35%] h-[1.6%]" style={{ backgroundColor: ac }} />
          <div className="pointer-events-none absolute bottom-0 left-0 w-[35%] h-[1.6%]" style={{ backgroundColor: ac }} />
          <div className="pointer-events-none absolute bottom-0 right-0 w-[65%] h-[1.6%]" style={{ backgroundColor: bc }} />
        </>
      );
    }
    return null;
  };

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="su-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={onClose} className="su-btn-secondary text-xs py-2 px-3">
            <ArrowLeft className="w-4 h-4" /> Back
          </button>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#D97706]">
              Interactive Certificate Editor {initial.version ? `• v${initial.version}` : '• New'}
            </p>
            <h3 className="text-sm font-extrabold text-[#1B365D]">{tpl.name}</h3>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setPreviewMode((m) => !m)}
            className="su-btn-secondary text-xs py-2"
          >
            {previewMode ? <Edit3 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {previewMode ? 'Show {{Placeholders}}' : 'Live Sample Preview'}
          </button>
          <button onClick={previewRealPdf} disabled={pdfBusy} className="su-btn-secondary text-xs py-2 text-[#1B365D]">
            <FileDown className="w-3.5 h-3.5" />
            {pdfBusy ? 'Rendering PDF…' : 'Preview Real PDF'}
          </button>
          <button onClick={saveTemplate} disabled={saving} className="su-btn-primary text-xs py-2">
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving…' : 'Save Template'}
          </button>
        </div>
      </div>

      <div className="grid xl:grid-cols-12 gap-5 items-start">
        {/* Left Settings & Toolbox */}
        <div className="xl:col-span-3 space-y-4">
          <div className="su-card p-4 space-y-3 text-xs">
            <h4 className="font-bold text-[#1B365D] uppercase tracking-wider text-[11px]">Design Settings</h4>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Template Name</label>
              <input value={tpl.name || ''} onChange={(e) => setTpl({ ...tpl, name: e.target.value })} className="su-input text-xs py-1.5" />
            </div>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Assign to Event</label>
              <select
                value={tpl.event_id ?? ''}
                onChange={(e) => setTpl({ ...tpl, event_id: e.target.value ? Number(e.target.value) : null })}
                className="su-input text-xs py-1.5"
              >
                <option value="">Unassigned (Reusable Draft)</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.title}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Orientation</label>
                <select value={tpl.orientation} onChange={(e) => setOrientation(e.target.value as any)} className="su-input text-xs py-1.5">
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Size</label>
                <select
                  value={tpl.page_size}
                  onChange={(e) => {
                    const ps = e.target.value as 'A4' | 'CUSTOM';
                    setTpl((p) => ({
                      ...p,
                      page_size: ps,
                      width_mm: ps === 'A4' ? (p.orientation === 'portrait' ? 210 : 297) : p.width_mm,
                      height_mm: ps === 'A4' ? (p.orientation === 'portrait' ? 297 : 210) : p.height_mm,
                    }));
                  }}
                  className="su-input text-xs py-1.5"
                >
                  <option value="A4">A4</option>
                  <option value="CUSTOM">Custom (mm)</option>
                </select>
              </div>
            </div>
            {tpl.page_size === 'CUSTOM' && (
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min={100} value={tpl.width_mm} onChange={(e) => setTpl({ ...tpl, width_mm: Number(e.target.value) })} className="su-input text-xs py-1.5" placeholder="Width mm" />
                <input type="number" min={100} value={tpl.height_mm} onChange={(e) => setTpl({ ...tpl, height_mm: Number(e.target.value) })} className="su-input text-xs py-1.5" placeholder="Height mm" />
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Border</label>
                <select value={tpl.border_style} onChange={(e) => setTpl({ ...tpl, border_style: e.target.value as any })} className="su-input text-xs py-1.5">
                  <option value="double-navy">Double Classic</option>
                  <option value="solid-navy">Solid Frame</option>
                  <option value="corner-gold">Corner Gold</option>
                  <option value="modern-accent">Modern Ribbon</option>
                  <option value="none">None</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Status</label>
                <select value={tpl.status} onChange={(e) => setTpl({ ...tpl, status: e.target.value as any })} className="su-input text-xs py-1.5">
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <label className="text-[10px] font-semibold text-slate-500">
                BG
                <input type="color" value={tpl.background_color || '#FFFFFF'} onChange={(e) => setTpl({ ...tpl, background_color: e.target.value })} className="block w-full h-7 rounded border border-slate-200 mt-0.5" />
              </label>
              <label className="text-[10px] font-semibold text-slate-500">
                Border
                <input type="color" value={tpl.border_color || '#1B365D'} onChange={(e) => setTpl({ ...tpl, border_color: e.target.value })} className="block w-full h-7 rounded border border-slate-200 mt-0.5" />
              </label>
              <label className="text-[10px] font-semibold text-slate-500">
                Accent
                <input type="color" value={tpl.accent_color || '#D97706'} onChange={(e) => setTpl({ ...tpl, accent_color: e.target.value })} className="block w-full h-7 rounded border border-slate-200 mt-0.5" />
              </label>
            </div>
            <label className="su-btn-secondary w-full text-xs py-2 cursor-pointer">
              <Upload className="w-3.5 h-3.5" /> Upload BG (PNG/JPG/PDF)
              <input type="file" accept="image/png,image/jpeg,application/pdf" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAsset(e.target.files[0], 'background')} />
            </label>
          </div>

          <div className="su-card p-4 space-y-2 text-xs">
            <h4 className="font-bold text-[#1B365D] uppercase tracking-wider text-[11px] mb-1">Add Elements</h4>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={addText} className="su-btn-secondary text-xs py-2 px-2"><Type className="w-3.5 h-3.5" /> Text</button>
              <button onClick={addQr} className="su-btn-secondary text-xs py-2 px-2"><QrCode className="w-3.5 h-3.5" /> QR Code</button>
              <button onClick={addUnivLogo} className="su-btn-secondary text-xs py-2 px-2"><Award className="w-3.5 h-3.5" /> Univ. Logo</button>
              <button onClick={addSibsaLogo} className="su-btn-secondary text-xs py-2 px-2"><ImageIcon className="w-3.5 h-3.5" /> SIBSA Logo</button>
              <label className="su-btn-secondary text-xs py-2 px-2 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5" /> Dept Logo
                <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAsset(e.target.files[0], 'logo', 'Department Logo')} />
              </label>
              <label className="su-btn-secondary text-xs py-2 px-2 cursor-pointer">
                <ImageIcon className="w-3.5 h-3.5" /> Event Logo
                <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAsset(e.target.files[0], 'logo', 'Event Logo')} />
              </label>
              <label className="su-btn-secondary text-xs py-2 px-2 cursor-pointer col-span-2">
                <Upload className="w-3.5 h-3.5" /> Upload Signature Image
                <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => e.target.files?.[0] && uploadAsset(e.target.files[0], 'signature', 'Authorized Signature')} />
              </label>
            </div>
          </div>
        </div>

        {/* Center Interactive Drag & Drop Canvas */}
        <div className="xl:col-span-6 space-y-3">
          <div className="su-card p-3 bg-slate-200/60 overflow-hidden">
            <div
              ref={canvasRef}
              onPointerDown={(e) => {
                if (e.target === canvasRef.current) setSelectedId(null);
              }}
              className="relative w-full mx-auto shadow-lg select-none overflow-hidden"
              style={{
                aspectRatio,
                maxHeight: '560px',
                containerType: 'inline-size',
                backgroundColor: tpl.background_color || '#FFFFFF',
                backgroundImage:
                  tpl.background_url && !tpl.background_url.endsWith('.pdf')
                    ? `url(${tpl.background_url})`
                    : undefined,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
            >
              {tpl.background_url?.endsWith('.pdf') && (
                <div className="pointer-events-none absolute top-2 right-2 z-20 rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  PDF Background Active (visible in Preview Real PDF)
                </div>
              )}
              {renderBorderOverlay()}

              {elements.map((el) => {
                const isSelected = el.id === selectedId;
                const displayText =
                  el.type === 'text'
                    ? previewMode
                      ? applySample(el.content || '', assignedEvent)
                      : el.content || ''
                    : '';
                return (
                  <div
                    key={el.id}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedId(el.id);
                      dragRef.current = {
                        id: el.id,
                        mode: 'move',
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: el.x,
                        origY: el.y,
                        origW: el.w,
                        origH: el.h,
                      };
                    }}
                    className={`absolute cursor-move transition-shadow ${
                      isSelected ? 'ring-2 ring-[#D97706] bg-amber-50/15 z-20' : 'hover:ring-1 hover:ring-blue-400/70 z-10'
                    }`}
                    style={{
                      left: `${el.x}%`,
                      top: `${el.y}%`,
                      width: `${el.w}%`,
                      height: `${el.h}%`,
                    }}
                  >
                    {el.type === 'text' && (
                      <div
                        className="w-full h-full whitespace-pre-wrap break-words leading-[1.2] overflow-visible flex items-start"
                        style={{
                          fontSize: `${(el.fontSize || 14) * 0.112}cqi`,
                          fontFamily:
                            el.fontFamily === 'serif'
                              ? 'var(--font-serif)'
                              : el.fontFamily === 'mono'
                                ? 'monospace'
                                : 'var(--font-sans)',
                          fontWeight: el.fontWeight === 'bold' ? 700 : 400,
                          color: el.color || '#0F172A',
                          textAlign: el.align || 'center',
                          justifyContent:
                            el.align === 'left'
                              ? 'flex-start'
                              : el.align === 'right'
                                ? 'flex-end'
                                : 'center',
                        }}
                      >
                        <span className="w-full">{displayText}</span>
                      </div>
                    )}
                    {el.type === 'image' && el.src && (
                      <img src={el.src} alt={el.label} className="w-full h-full object-contain pointer-events-none" />
                    )}
                    {el.type === 'qr' && (
                      <div className="w-full h-full bg-white border border-slate-200 p-1 flex items-center justify-center">
                        {sampleQr ? (
                          <img src={sampleQr} alt="QR Placeholder" className="w-full h-full object-contain pointer-events-none" />
                        ) : (
                          <QrCode className="w-6 h-6 text-[#1B365D]" />
                        )}
                      </div>
                    )}

                    {/* Resize Handle */}
                    {isSelected && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          dragRef.current = {
                            id: el.id,
                            mode: 'resize',
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: el.x,
                            origY: el.y,
                            origW: el.w,
                            origH: el.h,
                          };
                        }}
                        className="absolute -right-1.5 -bottom-1.5 w-3.5 h-3.5 rounded-full bg-[#D97706] border-2 border-white cursor-se-resize shadow"
                        title="Drag to resize"
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dynamic Placeholder Insertion Strip */}
          <div className="su-card p-3.5 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B365D]">
              Click to Insert Dynamic Student Placeholder (No Manual Hardcoding)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PLACEHOLDERS.map((ph) => (
                <button
                  key={ph}
                  onClick={() => insertPlaceholder(ph)}
                  className="rounded-md border border-slate-200 bg-slate-50 hover:bg-[#1B365D] hover:text-white hover:border-[#1B365D] px-2 py-1 font-mono text-[10px] font-bold text-[#1B365D] transition-colors"
                >
                  {`{{${ph}}}`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Element Inspector */}
        <div className="xl:col-span-3 su-card p-4 space-y-3 text-xs">
          <h4 className="font-bold text-[#1B365D] uppercase tracking-wider text-[11px]">Element Properties</h4>
          {!selectedEl ? (
            <p className="text-slate-500">Click any element on the canvas to drag, resize, or customize its style and placeholders.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <span className="font-bold text-slate-900 truncate">{selectedEl.label}</span>
                <button
                  onClick={() => {
                    setTpl((p) => ({ ...p, elements: (p.elements || []).filter((e) => e.id !== selectedEl.id) }));
                    setSelectedId(null);
                  }}
                  className="text-rose-700 hover:bg-rose-50 p-1 rounded"
                  title="Remove element"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {selectedEl.type === 'text' && (
                <>
                  <div>
                    <label className="font-semibold text-slate-600 block mb-1">Text / Placeholders</label>
                    <textarea
                      rows={4}
                      value={selectedEl.content || ''}
                      onChange={(e) => updateEl(selectedEl.id, { content: e.target.value })}
                      className="su-input text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Font</label>
                      <select
                        value={selectedEl.fontFamily || 'sans'}
                        onChange={(e) => updateEl(selectedEl.id, { fontFamily: e.target.value as any })}
                        className="su-input text-xs py-1.5"
                      >
                        <option value="sans">Sans (Inter)</option>
                        <option value="serif">Serif (Classic)</option>
                        <option value="mono">Monospace</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Size</label>
                      <input
                        type="number"
                        min={8}
                        max={64}
                        value={selectedEl.fontSize || 14}
                        onChange={(e) => updateEl(selectedEl.id, { fontSize: Number(e.target.value) })}
                        className="su-input text-xs py-1.5"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex border border-slate-200 rounded-lg overflow-hidden">
                      {(['left', 'center', 'right'] as const).map((al) => {
                        const Icon = al === 'left' ? AlignLeft : al === 'center' ? AlignCenter : AlignRight;
                        return (
                          <button
                            key={al}
                            type="button"
                            onClick={() => updateEl(selectedEl.id, { align: al })}
                            className={`p-2 ${selectedEl.align === al ? 'bg-[#1B365D] text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateEl(selectedEl.id, { fontWeight: selectedEl.fontWeight === 'bold' ? 'normal' : 'bold' })
                      }
                      className={`p-2 rounded-lg border ${selectedEl.fontWeight === 'bold' ? 'bg-[#1B365D] text-white border-[#1B365D]' : 'bg-white text-slate-600 border-slate-200'}`}
                    >
                      <Bold className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="color"
                      value={selectedEl.color || '#0F172A'}
                      onChange={(e) => updateEl(selectedEl.id, { color: e.target.value })}
                      className="w-10 h-8 rounded border border-slate-200"
                    />
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                <span>X: <strong>{selectedEl.x}%</strong></span>
                <span>Y: <strong>{selectedEl.y}%</strong></span>
                <span>W: <strong>{selectedEl.w}%</strong></span>
                <span>H: <strong>{selectedEl.h}%</strong></span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Real PDF Preview Modal */}
      {pdfPreviewUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[86vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-[#1B365D] text-sm">Real Generated PDF Preview (Sample Student Data)</h3>
                <p className="text-[11px] text-slate-500">Exact pdf-lib output that approved students will download</p>
              </div>
              <div className="flex gap-2">
                <a href={pdfPreviewUrl} download="Sample_Certificate_Preview.pdf" className="su-btn-primary text-xs py-1.5">
                  <FileDown className="w-3.5 h-3.5" /> Download PDF
                </a>
                <button
                  onClick={() => {
                    URL.revokeObjectURL(pdfPreviewUrl);
                    setPdfPreviewUrl(null);
                  }}
                  className="su-btn-secondary text-xs py-1.5"
                >
                  Close
                </button>
              </div>
            </div>
            <iframe src={pdfPreviewUrl} title="Certificate PDF Preview" className="flex-1 w-full bg-slate-100" />
          </div>
        </div>
      )}
    </div>
  );
};
