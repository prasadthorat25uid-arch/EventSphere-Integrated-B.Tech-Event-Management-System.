import React, { useCallback, useEffect, useState } from 'react';
import { Upload, Trash2, Save, Eye, EyeOff, Edit3, Plus, Image as ImageIcon } from 'lucide-react';
import { api } from '../../api';
import type { EventItem } from '../../types';
import { Modal } from '../../components/Ui';

export const HomeScreenCmsPanel: React.FC<{
  events: EventItem[];
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ events, toast }) => {
  const [posters, setPosters] = useState<any[]>([]);
  const [settings, setSettings] = useState({
    hero_title: 'EventSphere',
    hero_subtitle: 'Integrated B.Tech Event Management System',
    hero_description: '',
    announcement_text: '',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Register Now');
  const [ctaLink, setCtaLink] = useState('/events');
  const [eventId, setEventId] = useState('');
  const [sortOrder, setSortOrder] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ posters: any[]; settings: any }>('/api/admin/home-posters');
      setPosters(res.posters || []);
      if (res.settings) setSettings(res.settings);
    } catch (e: any) {
      toast('error', e.message || 'Could not load home screen content.');
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await api<{ settings: any }>('/api/admin/site-settings', {
        method: 'PATCH',
        body: JSON.stringify(settings),
      });
      setSettings(res.settings);
      toast('success', 'Home screen text updated live!');
    } catch (err: any) {
      toast('error', err.message);
    } finally {
      setSavingSettings(false);
    }
  };

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setSubtitle('');
    setCtaLabel('Register Now');
    setCtaLink('/events');
    setEventId('');
    setSortOrder(posters.length);
    setFile(null);
    setPreview(null);
    setModalOpen(true);
  };

  const openEdit = (p: any) => {
    setEditing(p);
    setTitle(p.title || '');
    setSubtitle(p.subtitle || '');
    setCtaLabel(p.cta_label || 'Register Now');
    setCtaLink(p.cta_link || '/events');
    setEventId(p.event_id ? String(p.event_id) : '');
    setSortOrder(Number(p.sort_order) || 0);
    setFile(null);
    setPreview(p.image_url || null);
    setModalOpen(true);
  };

  const savePoster = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing && !file) {
      toast('error', 'Please upload a poster image.');
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('title', title);
      fd.append('subtitle', subtitle);
      fd.append('cta_label', ctaLabel);
      fd.append('cta_link', ctaLink);
      fd.append('event_id', eventId);
      fd.append('sort_order', String(sortOrder));
      if (file) fd.append('poster', file);

      if (editing) {
        await api(`/api/admin/home-posters/${editing.id}`, { method: 'PATCH', body: fd });
        toast('success', 'Home screen poster updated.');
      } else {
        await api('/api/admin/home-posters', { method: 'POST', body: fd });
        toast('success', 'New poster published to Home Screen!');
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      toast('error', err.message || 'Could not save poster.');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (p: any) => {
    const fd = new FormData();
    fd.append('is_active', p.is_active ? 'false' : 'true');
    await api(`/api/admin/home-posters/${p.id}`, { method: 'PATCH', body: fd });
    toast('info', p.is_active ? 'Poster hidden from Home Screen.' : 'Poster visible on Home Screen.');
    await load();
  };

  const deletePoster = async (id: number) => {
    if (!window.confirm('Permanently delete this Home Screen poster?')) return;
    await api(`/api/admin/home-posters/${id}`, { method: 'DELETE' });
    toast('success', 'Poster deleted.');
    await load();
  };

  return (
    <div className="space-y-6">
      {/* Editable Home Hero & Announcement */}
      <form onSubmit={saveSettings} className="su-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#1B365D]">Edit Home Screen Content</h3>
            <p className="text-xs text-slate-500">Changes appear immediately on the public Home Page (`/`).</p>
          </div>
          <button type="submit" disabled={savingSettings} className="su-btn-primary text-xs">
            <Save className="w-3.5 h-3.5" /> {savingSettings ? 'Saving…' : 'Save Home Content'}
          </button>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Hero Title</label>
            <input value={settings.hero_title} onChange={(e) => setSettings({ ...settings, hero_title: e.target.value })} className="su-input text-xs" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Hero Subtitle</label>
            <input value={settings.hero_subtitle} onChange={(e) => setSettings({ ...settings, hero_subtitle: e.target.value })} className="su-input text-xs" />
          </div>
          <div className="sm:col-span-2">
            <label className="font-semibold text-slate-700 block mb-1">Hero Description</label>
            <textarea rows={2} value={settings.hero_description} onChange={(e) => setSettings({ ...settings, hero_description: e.target.value })} className="su-input text-xs" />
          </div>
          <div className="sm:col-span-2">
            <label className="font-semibold text-slate-700 block mb-1">Announcement Ribbon (Optional — leave blank to hide)</label>
            <input value={settings.announcement_text} onChange={(e) => setSettings({ ...settings, announcement_text: e.target.value })} placeholder="e.g. Hackathon 2027 registrations closing Friday!" className="su-input text-xs" />
          </div>
        </div>
      </form>

      {/* Home Screen Posters Gallery */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#1B365D]">Home Screen Posters & Banners ({posters.length})</h3>
            <p className="text-xs text-slate-500">Add, edit, hide, or delete promotional posters displayed directly on the Home Page.</p>
          </div>
          <button onClick={openAdd} className="su-btn-primary text-xs">
            <Plus className="w-4 h-4" /> Add Poster to Home Screen
          </button>
        </div>

        {posters.length === 0 ? (
          <div className="su-card p-10 text-center text-sm text-slate-500">
            <ImageIcon className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            No Home Screen posters uploaded yet. Click <strong>Add Poster to Home Screen</strong> to feature an event or announcement banner.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {posters.map((p) => (
              <div key={p.id} className="su-card overflow-hidden flex flex-col">
                <img src={p.image_url} alt={p.title} className="h-44 w-full object-cover bg-slate-100" />
                <div className="p-4 flex-1 flex flex-col space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-bold text-sm text-slate-900">{p.title}</h4>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${p.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>
                      {p.is_active ? 'Visible' : 'Hidden'}
                    </span>
                  </div>
                  {p.subtitle && <p className="text-xs text-slate-600 line-clamp-2">{p.subtitle}</p>}
                  <div className="mt-auto pt-3 border-t border-slate-100 flex flex-wrap gap-1.5">
                    <button onClick={() => openEdit(p)} className="su-btn-secondary text-[11px] py-1 px-2.5">
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button onClick={() => toggleActive(p)} className="su-btn-secondary text-[11px] py-1 px-2.5">
                      {p.is_active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      {p.is_active ? 'Hide' : 'Show'}
                    </button>
                    <button onClick={() => deletePoster(p.id)} className="su-btn-secondary text-[11px] py-1 px-2.5 text-rose-700 border-rose-200 ml-auto">
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Home Screen Poster' : 'Add Poster to Home Screen'} maxWidth="max-w-lg">
        <form onSubmit={savePoster} className="space-y-3 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Poster Title *</label>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} className="su-input text-xs" />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Subtitle / Description</label>
            <input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} className="su-input text-xs" />
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Button Label</label>
              <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} className="su-input text-xs" />
            </div>
            <div>
              <label className="font-semibold text-slate-700 block mb-1">Link to Event (Optional)</label>
              <select value={eventId} onChange={(e) => setEventId(e.target.value)} className="su-input text-xs">
                <option value="">General Link ({ctaLink})</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.title}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
            <label className="su-btn-secondary text-xs py-1.5 cursor-pointer inline-flex">
              <Upload className="w-3.5 h-3.5" /> {preview ? 'Change Poster Image' : 'Upload Poster (PNG/JPG ≤ 5MB)'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  if (f.size > 5 * 1024 * 1024) {
                    toast('error', 'Poster must be 5 MB or smaller.');
                    return;
                  }
                  setFile(f);
                  setPreview(URL.createObjectURL(f));
                }}
              />
            </label>
            {preview && <img src={preview} alt="Preview" className="h-36 w-full object-cover rounded-lg border border-slate-200" />}
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setModalOpen(false)} className="su-btn-secondary text-xs">Cancel</button>
            <button type="submit" disabled={busy} className="su-btn-primary text-xs">
              {busy ? 'Saving…' : editing ? 'Save Changes' : 'Publish to Home Screen'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
