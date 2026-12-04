import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import api from '../api/client';

export default function ProfilePage() {
  const navigate = useNavigate();
  const userJson = localStorage.getItem('ae_user');
  const storedUser = userJson ? JSON.parse(userJson) : {};

  const [email] = useState<string>(storedUser.email || '');
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [pwLoading, setPwLoading] = useState(false);

  const handleLogout = () => {
    localStorage.removeItem('ae_token');
    localStorage.removeItem('ae_role');
    localStorage.removeItem('ae_user');
    navigate('/');
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    if (newPw !== confirmPw) { setPwError('New passwords do not match.'); return; }
    if (newPw.length < 8) { setPwError('New password must be at least 8 characters.'); return; }
    setPwLoading(true);
    try {
      await api.put('/auth/password', { current_password: currentPw, new_password: newPw });
      setPwSuccess('Password changed successfully.');
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
    } catch (err: any) {
      setPwError(err.response?.data?.detail || 'Failed to change password.');
    } finally {
      setPwLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-ae-bg flex flex-col">
      <Navbar role="teacher" />
      <div className="flex flex-1">
        {/* Sidebar */}
        <aside className="hidden md:flex w-52 bg-white border-r border-ae-border flex-col py-6 px-4 gap-1">
          <p className="text-xs font-semibold text-ae-muted uppercase tracking-wider px-2 mb-2">Navigation</p>
          {[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Create Examination', href: '/exams/create' },
            { label: 'Evaluation History', href: '/history' },
            { label: 'Profile', href: '/profile' },
          ].map((item) => (
            <Link
              key={item.href}
              to={item.href}
              className={`text-sm px-3 py-2 rounded transition-colors no-underline ${
                item.href === '/profile'
                  ? 'bg-ae-magenta-light text-ae-magenta font-medium'
                  : 'text-ae-text hover:bg-ae-bg'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </aside>

        <main className="flex-1 max-w-2xl px-6 py-8">
          <div className="mb-6">
            <h1 className="page-title text-ae-text">Profile</h1>
            <p className="text-ae-muted text-sm mt-1">Manage your account settings.</p>
          </div>

          {/* Account Info */}
          <div className="card p-6 mb-6">
            <h2 className="section-title mb-4 flex items-center justify-between">
              <span>Account Information</span>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-ae-magenta-light text-ae-magenta">
                {localStorage.getItem('ae_role') || 'Teacher'}
              </span>
            </h2>
            <div className="space-y-3">
              <div>
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">Email Address</p>
                <p className="text-ae-text font-medium">{email || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-ae-muted uppercase tracking-wide mb-1">Role</p>
                <p className="text-ae-text font-medium capitalize">{localStorage.getItem('ae_role') || 'Teacher'}</p>
              </div>
            </div>
          </div>

          {/* Change Password */}
          <div className="card p-6 mb-6">
            <h2 className="section-title mb-4">Change Password</h2>
            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div>
                <label className="form-label">Current Password</label>
                <input
                  type="password"
                  required
                  className="form-input"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  placeholder="Enter current password"
                />
              </div>
              <div>
                <label className="form-label">New Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  className="form-input"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="At least 8 characters"
                />
              </div>
              <div>
                <label className="form-label">Confirm New Password</label>
                <input
                  type="password"
                  required
                  className="form-input"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="Re-enter new password"
                />
              </div>
              {pwError && <p className="text-ae-error text-sm">{pwError}</p>}
              {pwSuccess && <p className="text-ae-success text-sm">{pwSuccess}</p>}
              <button type="submit" disabled={pwLoading} className="btn-primary">
                {pwLoading ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          </div>

          {/* Sign Out */}
          <div className="card p-6">
            <h2 className="section-title mb-2">Sign Out</h2>
            <p className="text-sm text-ae-muted mb-4">You will be returned to the home page.</p>
            <button onClick={handleLogout} className="btn-secondary text-ae-error border-ae-error hover:bg-red-50">
              Sign Out
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
