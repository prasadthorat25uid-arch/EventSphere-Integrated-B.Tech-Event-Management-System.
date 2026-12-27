import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  CalendarDays,
  ShieldCheck,
  QrCode,
  LogOut,
  Menu,
  X,
  UserCheck,
  LogIn,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { INSTITUTION, UniversityLogo, SibsaLogo } from './UniversityBrand';
import { Footer } from './Footer';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navItems: { to: string; label: string; icon: React.ReactNode }[] = [
    { to: '/events', label: 'Events', icon: <CalendarDays className="w-4 h-4" /> },
    { to: '/my-pass', label: 'My Event Pass', icon: <QrCode className="w-4 h-4" /> },
    { to: '/verify-certificate', label: 'Verify Cert', icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  if (user) {
    if (user.role === 'admin') {
      navItems.unshift({ to: '/admin', label: 'Admin Portal', icon: <LayoutDashboard className="w-4 h-4" /> });
    }
    if (user.role === 'coordinator' || user.role === 'admin' || (user.coordinated_events_count || 0) > 0) {
      navItems.push({ to: '/coordinator', label: 'QR Attendance', icon: <QrCode className="w-4 h-4" /> });
    }
  }

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9]">
      {/* Official institutional top ribbon */}
      <div className="no-print bg-[#1B365D] text-white text-[11px] sm:text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 truncate font-medium tracking-wide">
            <span className="text-amber-300 font-bold">{INSTITUTION.college}</span>
            <span className="text-white/40">|</span>
            <span className="truncate">{INSTITUTION.department}</span>
          </div>
          <span className="hidden md:inline text-white/80 font-medium shrink-0">
            {INSTITUTION.fullName}
          </span>
        </div>
      </div>

      {/* Main Navigation Header */}
      <header className="no-print sticky top-0 z-40 bg-white border-b border-slate-200 shadow-2xs overflow-x-clip">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 sm:h-[84px] flex items-center justify-between gap-2 xl:gap-3">
          <Link to="/" className="flex items-center gap-2.5 min-w-0 shrink-0">
            <UniversityLogo className="h-10 sm:h-12" />
            <div className="h-9 w-px bg-slate-200 shrink-0" />
            <SibsaLogo className="h-11 w-11 sm:h-12 sm:w-12 shrink-0" />
            <div className="hidden 2xl:block border-l border-slate-200 pl-3 leading-tight shrink-0">
              <span className="block text-base font-extrabold text-[#1B365D] tracking-tight whitespace-nowrap">
                {INSTITUTION.platform}
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                SIBSA • Integrated B.Tech
              </span>
            </div>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 shrink-0">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs xl:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  isActive(item.to)
                    ? 'bg-[#1B365D]/10 text-[#1B365D] font-semibold'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Right Auth Actions */}
          <div className="hidden lg:flex items-center gap-2 shrink-0">
            {user ? (
              <>
                <div className="flex items-center gap-2 pl-2.5 border-l border-slate-200">
                  {user.photo_url ? (
                    <img
                      src={user.photo_url}
                      alt={user.full_name}
                      className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-[#1B365D] text-white flex items-center justify-center text-xs font-bold shrink-0">
                      {user.full_name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="leading-tight hidden xl:block">
                    <p className="text-xs font-bold text-slate-900 max-w-[120px] truncate">{user.full_name}</p>
                    <p className="text-[10px] font-medium text-slate-500 uppercase tracking-wide flex items-center gap-1">
                      <UserCheck className="w-3 h-3 text-[#D97706]" />
                      {user.role === 'admin' ? 'Faculty Admin' : user.role === 'coordinator' ? 'Coordinator' : user.branch_code || 'Student'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleLogout}
                  className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-700 transition-colors shrink-0"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <Link to="/my-pass" className="su-btn-secondary py-2 text-xs">
                  <QrCode className="w-3.5 h-3.5" />
                  Event Pass & Post-Event
                </Link>
                <Link to="/login" className="su-btn-primary py-2 text-xs">
                  <LogIn className="w-3.5 h-3.5" />
                  Staff Login
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Button */}
          <button
            className="lg:hidden rounded-lg p-2 text-slate-700 hover:bg-slate-100 shrink-0"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Toggle menu"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {menuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium ${
                  isActive(item.to) ? 'bg-[#1B365D]/10 text-[#1B365D]' : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                {item.icon}
                {item.label}
              </Link>
            ))}
            <div className="pt-3 mt-2 border-t border-slate-200 flex flex-col gap-2">
              {user ? (
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    handleLogout();
                  }}
                  className="su-btn-secondary w-full justify-center text-rose-700 border-rose-200"
                >
                  <LogOut className="w-4 h-4" />
                  Sign Out ({user.full_name})
                </button>
              ) : (
                <>
                  <Link to="/my-pass" onClick={() => setMenuOpen(false)} className="su-btn-secondary w-full">
                    My Event Pass & Post-Event
                  </Link>
                  <Link to="/login" onClick={() => setMenuOpen(false)} className="su-btn-primary w-full">
                    Staff Login
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
};
