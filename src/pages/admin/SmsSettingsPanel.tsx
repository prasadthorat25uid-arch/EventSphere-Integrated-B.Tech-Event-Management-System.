import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Send, RefreshCw, AlertTriangle, CheckCircle2, XCircle, Clock, Save } from 'lucide-react';
import { api } from '../../api';
import { StatCard, StatusBadge } from '../../components/Ui';

const EVENT_TOGGLES = [
  { key: 'new_registration', label: 'New registration (Admin Alert)' },
  { key: 'registration_decision', label: 'Registration approval / rejection' },
  { key: 'pass_generated', label: 'Event pass generated (Student SMS)' },
  { key: 'new_feedback', label: 'New feedback submission (Admin Alert)' },
  { key: 'feedback_decision', label: 'Feedback approval / rejection' },
  { key: 'certificate_generated', label: 'Certificate generated (Admin & Student)' },
  { key: 'sms_failure', label: 'SMS delivery failure alerts' },
];

export const SmsSettingsPanel: React.FC<{
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ toast }) => {
  const [settings, setSettings] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const q = statusFilter !== 'all' ? `?status=${statusFilter}` : '';
      const [sRes, lRes, aRes] = await Promise.all([
        api<{ settings: any }>('/api/admin/sms-settings'),
        api<{ notifications: any[]; summary: any }>(`/api/admin/sms-notifications${q}`),
        api<{ logs: any[] }>('/api/admin/audit-logs'),
      ]);
      setSettings(sRes.settings);
      setLogs(lRes.notifications);
      setSummary(lRes.summary);
      setAuditLogs(aRes.logs || []);
    } catch (e: any) {
      const msg = e.message || 'Failed to load SMS settings.';
      setLoadError(msg);
      toast('error', msg);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api<{ settings: any }>('/api/admin/sms-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          admin_mobile: settings.admin_mobile,
          provider: settings.provider,
          sender_id: settings.sender_id,
          enabled_events: settings.enabled_events,
          templates: settings.templates,
        }),
      });
      setSettings(res.settings);
      toast('success', 'SMS notification settings saved.');
    } catch (err: any) {
      toast('error', err.message || 'Could not save SMS settings.');
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await api<{ result: any }>('/api/admin/sms-notifications/test', {
        method: 'POST',
        body: JSON.stringify({ mobile: settings?.admin_mobile }),
      });
      toast('success', `Test SMS sent via ${res.result.provider}.`);
      await load();
    } catch (err: any) {
      toast('error', err.message || 'Test SMS failed (gateway not configured or rejected).');
      await load();
    } finally {
      setTesting(false);
    }
  };

  const retrySms = async (id: number) => {
    setRetryingId(id);
    try {
      const res = await api<{ result: any }>(`/api/admin/sms-notifications/${id}/retry`, { method: 'POST' });
      if (res.result?.ok) toast('success', 'SMS retry succeeded.');
      else toast('error', res.result?.error || 'Retry failed.');
      await load();
    } catch (err: any) {
      toast('error', err.message);
    } finally {
      setRetryingId(null);
    }
  };

  if (!settings) {
    if (loadError) {
      return (
        <div className="su-card p-6 border-l-4 border-l-rose-600 text-sm text-rose-800 space-y-3">
          <p><strong>Could not load SMS Gateway Settings:</strong> {loadError}</p>
          <button onClick={load} className="su-btn-secondary text-xs">Retry</button>
        </div>
      );
    }
    return <div className="su-card p-8 text-center text-sm text-slate-500">Loading SMS Gateway Settings…</div>;
  }

  return (
    <div className="space-y-6">
      {/* Gateway Status Banner */}
      <div className={`su-card p-4 border-l-4 ${settings.configured ? 'border-l-emerald-600 bg-emerald-50/40' : 'border-l-amber-500 bg-amber-50/50'} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className="flex items-start gap-2.5 text-xs">
          {settings.configured ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="font-bold text-slate-900">
              SMS Gateway Status: {settings.configured ? `Configured (${settings.active_provider.toUpperCase()})` : 'Not Configured on Server (Honest Failure Logging Active)'}
            </p>
            <p className="text-slate-600 mt-0.5">
              {settings.configured
                ? `Real outbound SMS enabled. Admin alerts route to +91 ${settings.admin_mobile}.`
                : 'No live SMS provider API keys detected. Add FAST2SMS_API_KEY, TWILIO_ACCOUNT_SID/AUTH_TOKEN/FROM_NUMBER, MSG91_AUTH_KEY, or SMS_WEBHOOK_URL in Vercel env vars. Failed sends are never faked as Delivered.'}
            </p>
          </div>
        </div>
        <button onClick={sendTest} disabled={testing} className="su-btn-primary text-xs shrink-0">
          <Send className="w-3.5 h-3.5" /> {testing ? 'Sending…' : `Test SMS (${settings.admin_mobile})`}
        </button>
      </div>

      {/* KPIs */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Total SMS Logged" value={summary.total} icon={<Bell className="w-5 h-5" />} accent="navy" />
          <StatCard label="Sent / Delivered" value={summary.sent} icon={<CheckCircle2 className="w-5 h-5" />} accent="emerald" />
          <StatCard label="Pending" value={summary.pending} icon={<Clock className="w-5 h-5" />} accent="gold" />
          <StatCard label="Failed (Retryable)" value={summary.failed} icon={<XCircle className="w-5 h-5" />} accent="rose" />
        </div>
      )}

      {/* Settings Form */}
      <form onSubmit={saveSettings} className="su-card p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#1B365D]">SMS Notification Settings</h3>
            <p className="text-xs text-slate-500">SMS-only workflow. Admin alerts go to <strong>{settings.admin_mobile}</strong>.</p>
          </div>
          <button type="submit" disabled={saving} className="su-btn-primary text-xs">
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Admin Mobile Number *</label>
            <input
              required
              maxLength={10}
              value={settings.admin_mobile}
              onChange={(e) => setSettings({ ...settings, admin_mobile: e.target.value.replace(/\D/g, '') })}
              placeholder="7720930334"
              className="su-input font-mono text-xs"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">SMS Provider</label>
            <select
              value={settings.provider}
              onChange={(e) => setSettings({ ...settings, provider: e.target.value })}
              className="su-input text-xs"
            >
              <option value="auto">Auto-Detect Configured Provider</option>
              <option value="fast2sms">Fast2SMS ({settings.available_providers?.fast2sms ? 'Key Ready' : 'Missing Key'})</option>
              <option value="twilio">Twilio ({settings.available_providers?.twilio ? 'Key Ready' : 'Missing Key'})</option>
              <option value="msg91">MSG91 ({settings.available_providers?.msg91 ? 'Key Ready' : 'Missing Key'})</option>
              <option value="webhook">Custom HTTPS Webhook ({settings.available_providers?.webhook ? 'URL Ready' : 'Missing URL'})</option>
              <option value="none">Disabled</option>
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-700 block mb-1">Sender ID (DLT Header)</label>
            <input
              maxLength={11}
              value={settings.sender_id}
              onChange={(e) => setSettings({ ...settings, sender_id: e.target.value.toUpperCase() })}
              className="su-input font-mono text-xs uppercase"
            />
          </div>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700 mb-2">Notification Preferences</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {EVENT_TOGGLES.map((t) => (
              <label key={t.key} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={settings.enabled_events?.[t.key] !== false}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      enabled_events: { ...settings.enabled_events, [t.key]: e.target.checked },
                    })
                  }
                />
                <span>{t.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-bold text-slate-700 mb-2">Approved Message Templates</p>
          <div className="grid md:grid-cols-2 gap-3 text-xs">
            {Object.entries(settings.templates || {}).map(([key, val]) => (
              <div key={key}>
                <label className="font-semibold text-slate-600 block mb-1 capitalize">{key.replace(/_/g, ' ')}</label>
                <textarea
                  rows={2}
                  value={String(val || '')}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      templates: { ...settings.templates, [key]: e.target.value },
                    })
                  }
                  className="su-input text-[11px]"
                />
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* SMS Delivery Logs */}
      <div className="su-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#1B365D]">SMS Delivery Log ({logs.length})</h3>
          <div className="flex items-center gap-2">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="su-input text-xs py-1.5 w-36">
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
              <option value="delivered">Delivered</option>
              <option value="failed">Failed</option>
            </select>
            <button onClick={load} className="su-btn-secondary text-xs py-1.5"><RefreshCw className="w-3.5 h-3.5" /></button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2">Recipient</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Message</th>
                <th className="px-3 py-2">Status & Reason</th>
                <th className="px-3 py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">No SMS notifications recorded yet.</td></tr>
              ) : logs.map((n) => (
                <tr key={n.id}>
                  <td className="px-3 py-2 font-mono">
                    {n.recipient_mobile}
                    <span className="block text-[10px] font-sans uppercase text-slate-400">{n.recipient_role}</span>
                  </td>
                  <td className="px-3 py-2 font-semibold text-slate-700">{n.notification_type.replace(/_/g, ' ')}</td>
                  <td className="px-3 py-2 text-[11px] text-slate-600 max-w-sm">{n.message_body}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={n.status === 'sent' || n.status === 'delivered' ? 'approved' : n.status === 'failed' ? 'rejected' : 'pending'} label={n.status} />
                    {n.error_message && <p className="text-[10px] text-rose-700 mt-0.5 max-w-[220px]">{n.error_message}</p>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {n.status === 'failed' && (
                      <button onClick={() => retrySms(n.id)} disabled={retryingId === n.id} className="rounded px-2 py-1 text-[10px] font-bold bg-amber-50 text-amber-800 hover:bg-amber-100">
                        <RefreshCw className="w-3 h-3 inline mr-0.5" /> Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Admin Audit Log */}
      <div className="su-card p-5 space-y-2">
        <h3 className="text-sm font-bold text-[#1B365D]">Recent Admin Audit Trail ({auditLogs.length})</h3>
        <div className="max-h-52 overflow-y-auto text-xs divide-y divide-slate-100">
          {auditLogs.map((l) => (
            <div key={l.id} className="py-2 flex flex-wrap justify-between gap-2">
              <span><strong>{l.action.replace(/_/g, ' ')}</strong> by {l.actor_email || 'system'} — {l.details}</span>
              <span className="font-mono text-[10px] text-slate-400">{l.created_at}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
