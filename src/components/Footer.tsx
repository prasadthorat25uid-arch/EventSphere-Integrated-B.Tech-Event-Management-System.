import React from 'react';
import { Link } from 'react-router-dom';
import { INSTITUTION, UniversityLogo } from './UniversityBrand';

export const Footer: React.FC = () => (
  <footer className="no-print bg-white border-t border-slate-200 mt-auto">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <UniversityLogo className="h-10" />
          <div className="sm:border-l sm:border-slate-200 sm:pl-4">
            <p className="text-xs font-bold tracking-wider text-[#1B365D]">
              {INSTITUTION.college}
            </p>
            <p className="text-xs font-medium text-slate-600">
              {INSTITUTION.department}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {INSTITUTION.fullName}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-slate-600">
          <Link to="/" className="hover:text-[#1B365D] transition-colors">Home</Link>
          <Link to="/events" className="hover:text-[#1B365D] transition-colors">Events</Link>
          <Link to="/verify-certificate" className="hover:text-[#1B365D] transition-colors">Verify Certificate</Link>
          <Link to="/login" className="hover:text-[#1B365D] transition-colors">Portal Login</Link>
          <Link to="/register" className="hover:text-[#1B365D] transition-colors">Student Registration</Link>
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
