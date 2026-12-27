import React, { useEffect } from 'react';
import { X, CheckCircle2, AlertCircle, Info } from 'lucide-react';

export const StatusBadge: React.FC<{ status: string; label?: string }> = ({ status, label }) => {
  const s = (status || '').toLowerCase();
  const styles: Record<string, string> = {
    published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    registration_open: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    registration_closed: 'bg-amber-50 text-amber-800 border-amber-200',
    ongoing: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    pending_approval: 'bg-amber-50 text-amber-800 border-amber-200',
    approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    completed: 'bg-blue-50 text-[#1B365D] border-blue-200',
    registered: 'bg-blue-50 text-[#1B365D] border-blue-200',
    pending: 'bg-amber-50 text-amber-800 border-amber-200',
    draft: 'bg-slate-100 text-slate-700 border-slate-200',
    rejected: 'bg-rose-50 text-rose-700 border-rose-200',
    absent: 'bg-rose-50 text-rose-700 border-rose-200',
    cancelled: 'bg-slate-100 text-slate-600 border-slate-200',
    not_issued: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  const cls = styles[s] || 'bg-slate-100 text-slate-700 border-slate-200';
  const text = label || status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cls}`}>
      {text}
    </span>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  accent?: 'navy' | 'gold' | 'emerald' | 'indigo' | 'rose' | 'teal';
}> = ({ label, value, sublabel, icon, accent = 'navy' }) => {
  const iconBg: Record<string, string> = {
    navy: 'bg-[#1B365D]/10 text-[#1B365D]',
    gold: 'bg-amber-100 text-amber-700',
    emerald: 'bg-emerald-100 text-emerald-700',
    indigo: 'bg-indigo-100 text-indigo-700',
    rose: 'bg-rose-100 text-rose-700',
    teal: 'bg-teal-100 text-teal-700',
  };
  return (
    <div className="su-card p-4 flex items-start justify-between gap-2.5 overflow-hidden">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 leading-tight break-words">{label}</p>
        <p className="mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">{value}</p>
        {sublabel && <p className="mt-1 text-xs text-slate-500">{sublabel}</p>}
      </div>
      <div className={`shrink-0 rounded-xl p-2.5 ${iconBg[accent]}`}>{icon}</div>
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, maxWidth = 'max-w-lg', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs no-print-bg">
      <div
        className={`relative w-full ${maxWidth} max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200`}
        role="dialog"
        aria-modal="true"
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 bg-white border-b border-slate-200 px-6 py-4 no-print">
          <div>
            <h2 className="text-lg font-bold text-[#1B365D]">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="su-card p-10 text-center flex flex-col items-center">
    <div className="rounded-full bg-slate-100 p-4 text-slate-400 mb-3">{icon}</div>
    <h3 className="text-base font-bold text-slate-800">{title}</h3>
    <p className="mt-1 text-sm text-slate-500 max-w-md">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export type ToastMessage = { id: number; type: 'success' | 'error' | 'info'; message: string };

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-5 right-5 z-[60] flex flex-col gap-2 max-w-sm w-full no-print">
      {toasts.map((t) => {
        const colors =
          t.type === 'success'
            ? 'bg-emerald-900 text-white border-emerald-700'
            : t.type === 'error'
              ? 'bg-rose-900 text-white border-rose-700'
              : 'bg-[#1B365D] text-white border-[#102442]';
        const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg ${colors}`}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1">{t.message}</span>
            <button onClick={() => onDismiss(t.id)} className="opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
