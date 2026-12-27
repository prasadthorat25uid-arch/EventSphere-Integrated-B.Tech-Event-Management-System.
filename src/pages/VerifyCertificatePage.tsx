import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ShieldCheck, Search, AlertCircle } from 'lucide-react';
import { api } from '../api';
import { UniversityLogo, SibsaLogo, INSTITUTION } from '../components/UniversityBrand';

export const VerifyCertificatePage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const [code, setCode] = useState(searchParams.get('code') || '');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const verify = async (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase();
    if (!clean) return;
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const data = await api<{ verified: boolean; certificate: any }>(
        `/api/certificates/verify/${encodeURIComponent(clean)}`
      );
      setResult(data.certificate);
    } catch (err: any) {
      setError(err.message || 'No valid issued certificate found with this verification code.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const paramCode = searchParams.get('code');
    if (paramCode) {
      setCode(paramCode);
      verify(paramCode);
    }
  }, [searchParams]);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12 space-y-6">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-4 rounded-2xl bg-white px-5 py-3 border border-slate-200 shadow-xs">
          <UniversityLogo className="h-11" />
          <div className="h-9 w-px bg-slate-200" />
          <SibsaLogo className="h-12 w-12" />
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B365D]">
          Public Certificate Verification Portal
        </h1>
        <p className="text-sm text-slate-600 max-w-xl mx-auto">
          Verify authentic certificates issued by {INSTITUTION.department}, {INSTITUTION.college}, Sanjivani University. No private email or mobile details are exposed.
        </p>
      </div>

      <div className="su-card p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            verify(code);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="Enter Certificate ID (e.g. SU-IBTECH-2026-...)"
              className="su-input pl-9 font-mono uppercase"
              required
            />
          </div>
          <button type="submit" disabled={loading} className="su-btn-primary shrink-0">
            <ShieldCheck className="w-4 h-4" />
            {loading ? 'Checking…' : 'Verify Certificate'}
          </button>
        </form>

        {error && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="mt-6 rounded-xl border-2 border-emerald-200 bg-emerald-50/60 p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-emerald-800">
              <ShieldCheck className="w-6 h-6 shrink-0" />
              <div>
                <h2 className="font-bold text-base">Certificate Status: {result.status || 'Verified'}</h2>
                <p className="text-xs text-emerald-700 font-mono">{result.certificate_code}</p>
              </div>
            </div>
            <div className="grid sm:grid-cols-2 gap-3 bg-white rounded-lg border border-emerald-100 p-4 text-sm">
              <div>
                <p className="text-xs text-slate-500">Certificate ID</p>
                <p className="font-mono font-bold text-[#1B365D]">{result.certificate_code}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Student Name</p>
                <p className="font-bold text-slate-900">{result.student_name}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Event Name</p>
                <p className="font-bold text-[#1B365D]">{result.event_title}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Event Date</p>
                <p className="font-semibold text-slate-800">{result.event_date}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-slate-500">Issuing Institution</p>
                <p className="font-semibold text-slate-800">{result.issuing_institution || 'Sanjivani University'}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
