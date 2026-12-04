import React from 'react';
import { Link, useLocation } from 'react-router-dom';

interface PublicShellProps {
  children: React.ReactNode;
}

export default function PublicShell({ children }: PublicShellProps) {
  const location = useLocation();
  const isAbout = location.pathname === '/about';
  const isContact = location.pathname === '/contact';

  return (
    <div className="min-h-screen bg-white text-[#232323] flex flex-col font-sans">
      <header className="w-full bg-white border-b border-[#232323]/10 sticky top-0 z-30 h-[72px] flex items-center">
        <div className="w-full max-w-[1280px] mx-auto px-6 sm:px-10 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5 no-underline text-[#232323] font-medium text-xl tracking-tight">
            <span className="mark" data-mark="stack" aria-hidden="true" />
            <span>AutoEval</span>
          </Link>

          <nav className="hidden sm:flex items-center gap-1" aria-label="Main">
            <Link
              to="/"
              className="px-3.5 py-2 rounded-lg text-[15px] font-medium text-[#232323] hover:bg-[#F3F3F3] transition-colors no-underline"
            >
              Home
            </Link>
            <Link
              to="/about"
              aria-current={isAbout ? 'page' : undefined}
              className={`px-3.5 py-2 rounded-lg text-[15px] font-medium transition-colors no-underline ${
                isAbout ? 'bg-[#F3F3F3] text-[#232323]' : 'text-[#686868] hover:text-[#232323] hover:bg-[#F3F3F3]'
              }`}
            >
              About
            </Link>
            <Link
              to="/contact"
              aria-current={isContact ? 'page' : undefined}
              className={`px-3.5 py-2 rounded-lg text-[15px] font-medium transition-colors no-underline ${
                isContact ? 'bg-[#F3F3F3] text-[#232323]' : 'text-[#686868] hover:text-[#232323] hover:bg-[#F3F3F3]'
              }`}
            >
              Contact
            </Link>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              to="/#admin-login"
              className="ae-btn-primary text-[14px] h-11 px-5 no-underline whitespace-nowrap"
            >
              Open admin login
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1280px] mx-auto px-6 sm:px-10 py-10 sm:py-14">
        {children}
      </main>

      <footer className="w-full border-t border-[#232323]/10 bg-[#F3F3F3] py-8">
        <div className="max-w-[1280px] mx-auto px-6 sm:px-10 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#686868]">
          <div className="flex items-center gap-2.5 text-[#232323] font-medium">
            <span className="mark" data-mark="stack" aria-hidden="true" />
            <span>AutoEval</span>
            <span className="text-[#686868] font-normal">· © 2026</span>
          </div>
          <div className="flex items-center gap-6">
            <Link to="/about" className="hover:text-[#232323] no-underline transition-colors">About</Link>
            <Link to="/contact" className="hover:text-[#232323] no-underline transition-colors">Contact</Link>
            <Link to="/privacy" className="hover:text-[#232323] no-underline transition-colors">Privacy</Link>
            <Link to="/terms" className="hover:text-[#232323] no-underline transition-colors">Terms</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
