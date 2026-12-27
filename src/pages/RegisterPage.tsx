import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { UserPlus, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthIdentityHeader } from '../components/UniversityBrand';

export const RegisterPage: React.FC = () => {
  const { meta, register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    full_name: '',
    prn: '',
    email: '',
    mobile: '',
    department: 'College of Engineering',
    programme: 'Integrated B.Tech',
    branch_id: '',
    academic_year: '2026-27',
    semester: '1',
    password: '',
    confirm_password: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (meta?.branches?.length && !form.branch_id) {
      setForm((prev) => ({ ...prev, branch_id: String(meta.branches[0].id) }));
    }
  }, [meta, form.branch_id]);

  const update = (key: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (error) setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{10}$/.test(form.mobile.trim())) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (form.password !== form.confirm_password) {
      setError('Password and Confirm Password do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await register({
        ...form,
        branch_id: Number(form.branch_id),
        semester: Number(form.semester),
      });
      navigate('/student');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="py-10 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-6">
        <AuthIdentityHeader />

        <div className="su-card p-6 sm:p-8">
          <div className="border-b border-slate-100 pb-4 mb-6">
            <h2 className="text-lg font-bold text-[#1B365D]">
              Student Registration – Integrated B.Tech
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All fields are mandatory. PRN Number and Sanjivani University Email must be unique.
            </p>
          </div>

          {error && (
            <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-4">
            {/* 1. Full Name */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                1. Full Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => update('full_name', e.target.value)}
                placeholder="Enter full name as per university records"
                className="su-input"
              />
            </div>

            {/* 2. PRN Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                2. PRN Number (Unique) <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={form.prn}
                onChange={(e) => update('prn', e.target.value.toUpperCase())}
                placeholder="e.g. SU26IBCSE042"
                className="su-input font-mono uppercase"
              />
            </div>

            {/* 3. Sanjivani University Email */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                3. Sanjivani University Email (Unique) <span className="text-rose-600">*</span>
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => update('email', e.target.value)}
                placeholder="name@sanjivani.edu.in"
                className="su-input"
              />
            </div>

            {/* 4. Mobile Number */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                4. Mobile Number <span className="text-rose-600">*</span>
              </label>
              <input
                type="tel"
                required
                maxLength={10}
                value={form.mobile}
                onChange={(e) => update('mobile', e.target.value.replace(/\D/g, ''))}
                placeholder="10-digit mobile number"
                className="su-input"
              />
            </div>

            {/* 5. Department – College of Engineering */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                5. Department
              </label>
              <input type="text" readOnly value={form.department} className="su-input font-medium" />
            </div>

            {/* 6. Programme – Integrated B.Tech */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                6. Programme
              </label>
              <input type="text" readOnly value={form.programme} className="su-input font-medium" />
            </div>

            {/* 7. Branch */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                7. Branch <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.branch_id}
                onChange={(e) => update('branch_id', e.target.value)}
                className="su-input"
              >
                {(meta?.branches || []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 8. Academic Year */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                8. Academic Year <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.academic_year}
                onChange={(e) => update('academic_year', e.target.value)}
                className="su-input"
              >
                {(meta?.academicYears || ['2024-25', '2025-26', '2026-27', '2027-28']).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            {/* 9. Current Semester */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                9. Current Semester <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={form.semester}
                onChange={(e) => update('semester', e.target.value)}
                className="su-input"
              >
                {(meta?.semesters || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map((s) => (
                  <option key={s} value={s}>
                    Semester {s}
                  </option>
                ))}
              </select>
            </div>

            {/* 10. Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                10. Password <span className="text-rose-600">*</span>
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => update('password', e.target.value)}
                placeholder="Minimum 8 characters"
                className="su-input"
              />
            </div>

            {/* 11. Confirm Password */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                11. Confirm Password <span className="text-rose-600">*</span>
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={form.confirm_password}
                onChange={(e) => update('confirm_password', e.target.value)}
                placeholder="Re-enter password"
                className="su-input"
              />
            </div>

            <div className="sm:col-span-2 pt-2">
              <div className="mb-4 rounded-lg bg-slate-50 border border-slate-200 px-4 py-2.5 flex items-center gap-2 text-xs text-slate-600">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Other specialized Integrated B.Tech branches can be configured by the department admin and will appear automatically above.
                </span>
              </div>
              <button type="submit" disabled={submitting} className="su-btn-primary w-full py-3">
                <UserPlus className="w-4 h-4" />
                {submitting ? 'Creating Student Account…' : 'Register for EventSphere'}
              </button>
            </div>
          </form>

          <p className="mt-5 text-center text-xs text-slate-600">
            Already have an EventSphere account?{' '}
            <Link to="/login" className="font-bold text-[#1B365D] hover:text-[#D97706] hover:underline">
              Sign in here
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
};
