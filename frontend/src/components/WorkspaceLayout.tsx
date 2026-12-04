import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import api from '../api/client';

interface WorkspaceLayoutProps {
  children: React.ReactNode;
}

export default function WorkspaceLayout({ children }: WorkspaceLayoutProps) {
  const navigate = useNavigate();
  const location = useLocation();

  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Profile data
  const [profileName, setProfileName] = useState('Professor');
  const [profileRole, setProfileRole] = useState('Teacher');
  const [profileEmail, setProfileEmail] = useState('');

  useEffect(() => {
    const savedUserStr = localStorage.getItem('ae_user');
    const savedRole = localStorage.getItem('ae_role');

    if (savedRole) {
      setProfileRole(savedRole === 'admin' ? 'Administrator' : 'Teacher');
    }

    if (savedUserStr) {
      try {
        const u = JSON.parse(savedUserStr);
        if (u.email) setProfileEmail(u.email);
        if (u.name && u.name.trim()) {
          setProfileName(u.name.trim());
        } else if (savedRole === 'admin') {
          setProfileName('Administrator');
        } else if (u.email) {
          const derived = u.email.split('@')[0].replace(/[._]/g, ' ');
          setProfileName(derived.charAt(0).toUpperCase() + derived.slice(1));
        }
      } catch {
        // ignore parse error
      }
    }

    api
      .get('/auth/me')
      .then((res) => {
        if (res.data) {
          const roleLabel = res.data.role === 'admin' ? 'Administrator' : 'Teacher';
          setProfileRole(roleLabel);
          if (res.data.email) setProfileEmail(res.data.email);
          if (res.data.name && res.data.name.trim()) {
            setProfileName(res.data.name.trim());
            const u = savedUserStr ? JSON.parse(savedUserStr) : {};
            localStorage.setItem(
              'ae_user',
              JSON.stringify({ ...u, name: res.data.name.trim(), email: res.data.email })
            );
          }
        }
      })
      .catch((err) => {
        console.warn('Failed to refresh profile:', err);
      });
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProfileDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSignOut = () => {
    api.post('/auth/logout').catch(() => {});
    localStorage.removeItem('ae_token');
    localStorage.removeItem('ae_role');
    localStorage.removeItem('ae_user');
    navigate('/');
  };

  const getInitials = (name: string) => {
    if (!name) return 'T';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.slice(0, 1).toUpperCase();
  };

  const isEvalActive = location.pathname === '/dashboard' || location.pathname === '/evaluation';
  const isHistoryActive = location.pathname === '/history' || location.pathname.startsWith('/history/');
  const isFoldersActive = location.pathname === '/folders' || location.pathname.startsWith('/folders/');

  return (
    <div className="min-h-screen bg-[#F3F3F3] flex flex-col font-sans text-[#232323]">
      <header className="w-full bg-white border-b border-[#232323]/10 h-[72px] sticky top-0 z-30 flex items-center">
        <div className="w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 flex items-center justify-between gap-4">
          <Link to="/evaluation" className="flex flex-row items-center gap-2.5 no-underline text-[#232323]">
            <span className="mark self-center shrink-0" data-mark="stack" aria-hidden="true" />
            <div className="flex items-baseline gap-2.5">
              <span className="text-[#232323] font-medium text-lg leading-none tracking-tight">
                AutoEval
              </span>
              <span className="text-[#686868] text-xs font-normal tracking-tight hidden sm:inline">
                Workspace
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-5">
            <nav className="flex items-center gap-1" aria-label="Workspace navigation">
              <Link
                to="/evaluation"
                aria-current={isEvalActive ? 'page' : undefined}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors no-underline flex items-center gap-1.5 ${
                  isEvalActive
                    ? 'bg-[#232323] text-white'
                    : 'text-[#686868] hover:text-[#232323] hover:bg-[#F3F3F3]'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                <span>Evaluation</span>
              </Link>

              <Link
                to="/history"
                aria-current={isHistoryActive ? 'page' : undefined}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors no-underline flex items-center gap-1.5 ${
                  isHistoryActive
                    ? 'bg-[#232323] text-white'
                    : 'text-[#686868] hover:text-[#232323] hover:bg-[#F3F3F3]'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>History</span>
              </Link>

              <Link
                to="/folders"
                aria-current={isFoldersActive ? 'page' : undefined}
                className={`px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium transition-colors no-underline flex items-center gap-1.5 ${
                  isFoldersActive
                    ? 'bg-[#232323] text-white'
                    : 'text-[#686868] hover:text-[#232323] hover:bg-[#F3F3F3]'
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                </svg>
                <span>Folders</span>
              </Link>
            </nav>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                aria-expanded={profileDropdownOpen}
                aria-label="Account menu"
                className="flex items-center gap-2.5 p-1 sm:pr-2.5 rounded-full hover:bg-[#F3F3F3] transition-colors border border-[#232323]/10 bg-white cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full bg-[#A1FFCB] text-[#145A38] border border-[#6BE3A4] flex items-center justify-center font-medium text-xs">
                  {getInitials(profileName)}
                </div>

                <div className="hidden sm:flex flex-col text-left">
                  <span className="text-xs font-medium text-[#232323] leading-tight max-w-[140px] truncate">
                    {profileName}
                  </span>
                  <span className="text-[10px] text-[#686868]">
                    {profileRole}
                  </span>
                </div>

                <svg
                  className={`w-3.5 h-3.5 text-[#686868] transition-transform ${profileDropdownOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {profileDropdownOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-panel border border-[#232323]/12 py-2.5 z-50">
                  <div className="px-4 py-3 border-b border-[#232323]/10">
                    <p className="text-xs font-medium text-[#232323] truncate">{profileName}</p>
                    <p className="text-[11px] text-[#686868] truncate mt-0.5">{profileEmail || 'Logged in'}</p>
                    <span className="inline-block mt-2 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[#E9FFF3] text-[#145A38] border border-[#6BE3A4]">
                      {profileRole}
                    </span>
                  </div>

                  <div className="pt-2 px-1.5">
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full px-3 py-2 text-xs text-red-700 font-medium hover:bg-red-50 rounded-xl flex items-center gap-2.5 transition-colors text-left cursor-pointer"
                    >
                      <svg className="w-4 h-4 text-red-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                      </svg>
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
