import React from 'react';
import { Link } from 'react-router-dom';
import { INSTITUTION, UniversityLogo, SibsaLogo } from './UniversityBrand';

export const Footer: React.FC = () => (
  <footer className="no-print bg-white border-t border-slate-200 mt-auto">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
          <div className="flex items-center gap-4">
            <UniversityLogo className="h-12 sm:h-14" />
            <div className="h-12 w-px bg-slate-200" />
            <SibsaLogo className="h-14 w-14 sm:h-16 sm:w-16" />
          </div>
          <div className="sm:border-l sm:border-slate-200 sm:pl-4">
            <p className="text-xs font-bold tracking-wider text-[#1B365D]">
              {INSTITUTION.college}
            </p>
            <p className="text-xs font-medium text-slate-600">
              {INSTITUTION.department}
            </p>
            <p className="text-[11px] font-semibold text-[#D97706] mt-0.5">
              {INSTITUTION.association}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600">
          <Link to="/" className="hover:text-[#1B365D] transition-colors">Home</Link>
          <Link to="/events" className="hover:text-[#1B365D] transition-colors">Events</Link>
          <Link to="/my-pass" className="hover:text-[#1B365D] transition-colors">My Event Pass</Link>
          <Link to="/verify-certificate" className="hover:text-[#1B365D] transition-colors">Verify Certificate</Link>
          <Link to="/login" className="hover:text-[#1B365D] transition-colors">Staff Login</Link>
        </div>
      </div>
      <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
        <p className="font-medium text-slate-600">{INSTITUTION.footer}</p>
        <p className="text-center sm:text-right">
          School of Engineering and Technology, Sanjivani University, Kopargaon, 423601, India • hodibtech@sanjivani.edu.in
        </p>
      </div>
    </div>
  </footer>
);
