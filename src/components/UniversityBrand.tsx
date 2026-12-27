import React from 'react';

export const OFFICIAL_LOGO_URL = '/branding/sanjivani-university-logo.png';
export const SIBSA_LOGO_URL = '/branding/sibsa-logo.png';

export const INSTITUTION = {
  university: 'SANJIVANI UNIVERSITY',
  college: 'COLLEGE OF ENGINEERING',
  department: 'DEPARTMENT OF INTEGRATED B.TECH',
  association: "Sanjivani Integrated B.Tech Students' Association (SIBSA)",
  associationShort: 'SIBSA',
  platform: 'EventSphere',
  tagline: 'Smart Event Registration, Attendance & Certification Portal.',
  fullName: 'EventSphere – Integrated B.Tech Event Management System',
  footer: '© 2026 Sanjivani University – Integrated B.Tech. All Rights Reserved.',
};

export const UniversityLogo: React.FC<{ className?: string }> = ({ className = 'h-10 sm:h-12' }) => (
  <img
    src={OFFICIAL_LOGO_URL}
    alt="Official Sanjivani University Logo"
    className={`w-auto object-contain select-none ${className}`}
  />
);

export const SibsaLogo: React.FC<{ className?: string }> = ({ className = 'h-10 w-10' }) => (
  <img
    src={SIBSA_LOGO_URL}
    alt="Official SIBSA – Sanjivani Integrated B.Tech Students' Association Logo"
    className={`object-contain select-none rounded-full ${className}`}
  />
);

/**
 * Exact required heading block displayed on Login and Registration pages:
 * SANJIVANI UNIVERSITY
 * COLLEGE OF ENGINEERING
 * DEPARTMENT OF INTEGRATED B.TECH
 *
 * EventSphere
 * Smart Event Registration, Attendance & Certification Portal.
 */
export const AuthIdentityHeader: React.FC = () => (
  <div className="text-center space-y-4">
    <div className="inline-flex items-center justify-center gap-5 rounded-2xl bg-white px-6 py-4 shadow-md border border-slate-200/80">
      <UniversityLogo className="h-14 sm:h-18" />
      <div className="h-14 w-px bg-slate-200" />
      <SibsaLogo className="h-16 w-16 sm:h-20 sm:w-20" />
    </div>
    <div className="space-y-1">
      <p className="text-sm sm:text-base font-extrabold tracking-[0.08em] text-[#1B365D]">
        {INSTITUTION.university}
      </p>
      <p className="text-xs sm:text-sm font-bold tracking-[0.06em] text-slate-700">
        {INSTITUTION.college}
      </p>
      <p className="text-xs font-semibold tracking-[0.06em] text-[#D97706]">
        {INSTITUTION.department}
      </p>
      <p className="text-[11px] font-semibold text-slate-500">
        {INSTITUTION.association}
      </p>
    </div>
    <div className="pt-2 border-t border-slate-200 max-w-md mx-auto">
      <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1B365D] tracking-tight">
        {INSTITUTION.platform}
      </h1>
      <p className="mt-1 text-sm text-slate-600 font-medium">
        {INSTITUTION.tagline}
      </p>
    </div>
  </div>
);
