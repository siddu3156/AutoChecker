import React, { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import api from '../api/client';
import PublicShell from '../components/PublicShell';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get('token') || '';

  const [token, setToken] = useState(tokenParam);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token.trim()) {
      setError('Please provide a reset token.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    try {
      await api.post('/auth/reset-password', {
        token: token.trim(),
        new_password: newPassword,
      });
      setSuccess('Password reset successfully! Redirecting to login...');
      setTimeout(() => {
        navigate('/');
      }, 2000);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to reset password. The token may be expired or invalid.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicShell>
      <div className="max-w-md mx-auto py-8">
        <div className="ae-card p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-medium text-[#232323] tracking-tight">Reset Password</h1>
            <p className="text-sm text-[#686868] mt-1">
              Enter your reset token and choose a new password below.
            </p>
          </div>

          {success ? (
            <div className="bg-[#E9FFF3] border border-[#6BE3A4] rounded-xl p-5 text-center space-y-3">
              <p className="text-[#145A38] font-medium text-sm">{success}</p>
              <Link to="/" className="text-sm text-[#232323] underline font-medium inline-block">
                Click here to return to sign in
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reset-token" className="ae-label">Reset Token</label>
                <input
                  id="reset-token"
                  type="text"
                  required
                  className="ae-input"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="Paste your reset token"
                />
              </div>
              <div>
                <label htmlFor="reset-new-pw" className="ae-label">New Password</label>
                <input
                  id="reset-new-pw"
                  type="password"
                  required
                  minLength={8}
                  className="ae-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 8 characters"
                />
              </div>
              <div>
                <label htmlFor="reset-confirm-pw" className="ae-label">Confirm New Password</label>
                <input
                  id="reset-confirm-pw"
                  type="password"
                  required
                  className="ae-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                />
              </div>

              {error && <p className="text-red-700 text-xs font-medium">{error}</p>}

              <button type="submit" disabled={loading} className="ae-btn-primary w-full h-11">
                {loading ? 'Resetting Password...' : 'Reset Password'}
              </button>

              <div className="text-center pt-1">
                <Link to="/" className="text-xs text-[#686868] hover:text-[#232323] font-medium no-underline">
                  ← Back to Sign In
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
