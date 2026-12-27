import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, XCircle, RotateCcw, MessageSquare } from 'lucide-react';
import { api } from '../../api';
import { StatusBadge, EmptyState } from '../../components/Ui';

export const ExperiencesPanel: React.FC<{
  toast: (t: 'success' | 'error' | 'info', m: string) => void;
}> = ({ toast }) => {
  const [items, setItems] = useState<any[]>([]);

  const load = useCallback(async () => {
    try {
      const res = await api<{ submissions: any[] }>('/api/admin/experiences');
      setItems(res.submissions);
    } catch (e: any) {
      toast('error', e.message);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const update = async (id: number, status: 'approved' | 'rejected' | 'resubmission_requested') => {
    const note = status === 'approved' ? 'Approved for certificate eligibility.' : (window.prompt('Optional faculty remark:') || '');
    await api(`/api/admin/experiences/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, review_note: note }),
    });
    toast('success', `Submission marked ${status.replace(/_/g, ' ')}.`);
    await load();
  };

  if (items.length === 0) {
    return <EmptyState icon={<MessageSquare className="w-8 h-8" />} title="No student experience submissions yet" description="When Present students submit event feedback or photos through their temporary event pass, they appear here for review." />;
  }

  return (
    <div className="grid md:grid-cols-2 gap-4">
      {items.map((ex) => (
        <div key={ex.id} className="su-card p-5 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase text-[#D97706]">{ex.event_title}</p>
              <h4 className="font-bold text-slate-900">{ex.student_name} <span className="font-mono text-xs text-slate-500">({ex.prn_number})</span></h4>
              <p className="text-xs text-amber-700 font-semibold">{ex.rating ? `${ex.rating}/5 ★` : ''}</p>
            </div>
            <StatusBadge status={ex.status === 'resubmission_requested' ? 'pending' : ex.status} label={ex.status.replace(/_/g, ' ')} />
          </div>
          {ex.photo_url && <img src={ex.photo_url} alt="Submission" className="h-44 w-full object-cover rounded-lg bg-slate-100" />}
          {ex.feedback_text && <p className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-lg p-3">{ex.feedback_text}</p>}
          {ex.review_note && <p className="text-[11px] text-slate-500"><strong>Note:</strong> {ex.review_note}</p>}
          <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
            <button onClick={() => update(ex.id, 'approved')} className="su-btn-primary text-xs py-1.5 flex-1 bg-emerald-700 hover:bg-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
            </button>
            <button onClick={() => update(ex.id, 'resubmission_requested')} className="su-btn-secondary text-xs py-1.5 flex-1 text-amber-800 border-amber-200">
              <RotateCcw className="w-3.5 h-3.5" /> Resubmit
            </button>
            <button onClick={() => update(ex.id, 'rejected')} className="su-btn-secondary text-xs py-1.5 flex-1 text-rose-700 border-rose-200">
              <XCircle className="w-3.5 h-3.5" /> Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
