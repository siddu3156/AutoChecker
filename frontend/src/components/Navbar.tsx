import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

interface NavbarProps {
  role?: 'admin' | 'teacher' | null;
}

export default function Navbar({ role }: NavbarProps) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleLogout = () => {
    localStorage.removeItem('ae_token');
    localStorage.removeItem('ae_role');
    localStorage.removeItem('ae_user');
    navigate('/');
  };

  return (
    <nav className="bg-white border-b border-ae-border h-14 flex items-center px-6 relative z-50">
      <div className="flex items-center justify-between w-full">
        {/* Logo */}
        <Link to={role === 'admin' ? '/admin/dashboard' : role === 'teacher' ? '/dashboard' : '/'} className="flex items-center gap-2 no-underline">
          <div className="bg-ae-magenta text-white text-xs font-bold w-7 h-7 rounded flex items-center justify-center select-none">
            AE
          </div>
          <span className="text-ae-text font-bold text-lg">AutoEval</span>
        </Link>

        {/* Desktop Nav */}
        <div className="hidden md:flex items-center gap-1">
          {!role && (
            <>
              <Link to="/" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">Home</Link>
              <Link to="/about" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">About</Link>
              <Link to="/contact" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">Contact</Link>
              <Link to="/" className="btn-secondary text-sm ml-2">Administrator Login</Link>
            </>
          )}

          {role === 'teacher' && (
            <>
              <Link to="/dashboard" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">Dashboard</Link>
              <Link to="/exams/create" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">Examinations</Link>
              <Link to="/history" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">History</Link>
              <Link to="/profile" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">Profile</Link>
              <button onClick={handleLogout} className="btn-secondary text-sm ml-3">Sign Out</button>
            </>
          )}

          {role === 'admin' && (
            <>
              <Link to="/admin/dashboard" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">Dashboard</Link>
              <Link to="/admin/teachers" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">Teachers</Link>
              <Link to="/history" className="text-ae-muted hover:text-ae-text text-sm px-3 py-2 rounded hover:bg-ae-bg transition-colors no-underline">History</Link>
              <button onClick={handleLogout} className="btn-secondary text-sm ml-3">Sign Out</button>
            </>
          )}
        </div>

        {/* Mobile hamburger */}
        <button
          className="md:hidden p-2 rounded hover:bg-ae-bg"
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="Toggle menu"
        >
          <svg className="h-5 w-5 text-ae-text" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            {menuOpen
              ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            }
          </svg>
        </button>
      </div>

      {/* Mobile dropdown */}
      {menuOpen && (
        <div className="absolute top-14 left-0 right-0 bg-white border-b border-ae-border shadow-panel md:hidden">
          <div className="flex flex-col px-4 py-3 gap-1">
            {!role && (
              <>
                <Link to="/" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>Home</Link>
                <Link to="/about" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>About</Link>
                <Link to="/contact" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>Contact</Link>
                <Link to="/" className="text-ae-magenta text-sm py-2 font-medium no-underline" onClick={() => setMenuOpen(false)}>Administrator Login</Link>
              </>
            )}
            {role === 'teacher' && (
              <>
                <Link to="/dashboard" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>Dashboard</Link>
                <Link to="/exams/create" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>Examinations</Link>
                <Link to="/history" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>History</Link>
                <Link to="/profile" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>Profile</Link>
                <button onClick={handleLogout} className="text-ae-error text-sm py-2 text-left">Sign Out</button>
              </>
            )}
            {role === 'admin' && (
              <>
                <Link to="/admin/dashboard" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>Dashboard</Link>
                <Link to="/admin/teachers" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>Teachers</Link>
                <Link to="/history" className="text-ae-muted text-sm py-2 hover:text-ae-text no-underline" onClick={() => setMenuOpen(false)}>History</Link>
                <button onClick={handleLogout} className="text-ae-error text-sm py-2 text-left">Sign Out</button>
              </>
            )}
          </div>
        </div>
      )}
    </nav>
  );
}
