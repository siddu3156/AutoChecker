import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import api from '../api/client';

declare global {
  interface Window {
    google?: any;
  }
}

export default function TeacherLogin() {
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Google OAuth state
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  const saveAuth = (token: string, role: string, userEmail: string, userId: number, userName?: string) => {
    localStorage.setItem('ae_token', token);
    localStorage.setItem('ae_role', role);
    localStorage.setItem('ae_user', JSON.stringify({ email: userEmail, userId, name: userName }));
  };

  const initGoogleGIS = (clientId: string) => {
    if (!window.google?.accounts?.id) return;
    try {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredentialResponse,
        auto_select: false,
        cancel_on_tap_outside: true,
      });

      // Render standard GIS button into hidden/custom container or direct element
      const btnContainer = document.getElementById('google-native-btn');
      if (btnContainer) {
        window.google.accounts.id.renderButton(btnContainer, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: 320,
        });
      }
    } catch (e) {
      console.error('Error initializing GIS:', e);
    }
  };

  useEffect(() => {
    // 1. Fetch Google Client ID from backend
    api.get('/auth/google/client-id')
      .then((res) => {
        const cid = res.data.client_id || '950078566590-4jj55o0044iddtbt3ktj4p8a4ef4e8sp.apps.googleusercontent.com';
        setGoogleClientId(cid);

        // Check if GIS is already loaded
        if (window.google?.accounts?.id) {
          initGoogleGIS(cid);
        } else {
          // Poll briefly or wait for script load
          const checkInterval = setInterval(() => {
            if (window.google?.accounts?.id) {
              clearInterval(checkInterval);
              initGoogleGIS(cid);
            }
          }, 200);
          setTimeout(() => clearInterval(checkInterval), 5000);
        }
      })
      .catch(() => {
        const fallbackCid = '950078566590-4jj55o0044iddtbt3ktj4p8a4ef4e8sp.apps.googleusercontent.com';
        setGoogleClientId(fallbackCid);
        if (window.google?.accounts?.id) {
          initGoogleGIS(fallbackCid);
        }
      });
  }, []);

  const handleGoogleCredentialResponse = async (response: any) => {
    if (!response || !response.credential) {
      setError('Google authentication was cancelled or no credential returned.');
      return;
    }
    setGoogleLoading(true);
    setError('');
    try {
      const res = await api.post('/auth/google', { id_token: response.credential });
      saveAuth(res.data.access_token, res.data.role, res.data.email, res.data.user_id, res.data.name);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Google authentication failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleGoogleLogin = () => {
    setError('');
    const clientId = googleClientId || '950078566590-4jj55o0044iddtbt3ktj4p8a4ef4e8sp.apps.googleusercontent.com';

    if (window.google?.accounts?.id) {
      initGoogleGIS(clientId);
      window.google.accounts.id.prompt((notification: any) => {
        if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
          // Try clicking the native rendered button if prompt was not displayed
          const nativeBtn = document.querySelector('#google-native-btn div[role="button"]') as HTMLElement;
          if (nativeBtn) {
            nativeBtn.click();
          } else {
            console.warn('Google One Tap notice:', notification.getNotDisplayedReason?.() || notification.getSkippedReason?.());
          }
        }
      });
    } else {
      setError('Google Sign-In service is loading. Please check your internet connection and try again.');
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await api.post('/auth/login', { email: email.trim(), password });
      saveAuth(res.data.access_token, res.data.role, res.data.email, res.data.user_id, res.data.name);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Login failed. Please check your email and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white flex flex-col font-sans select-none">
      {/* Top Header */}
      <header className="w-full bg-white border-b border-gray-100 px-6 sm:px-12 py-3.5 flex items-center justify-between z-20">
        <div className="flex items-center gap-3">
          <div className="bg-[#FBD4FD] text-[#4A0E4E] border border-[#F5B8F9] text-xs font-bold w-8 h-8 rounded-lg flex items-center justify-center tracking-tight shadow-sm">
            AE
          </div>
          <div className="flex flex-col">
            <span className="text-[#0F172A] font-bold text-lg leading-tight">
              Auto<span className="text-[#86198F]">Eval</span>
            </span>
            <span className="text-gray-400 text-[10px] font-medium tracking-tight">
              Examination Evaluation Platform
            </span>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <Link
            to="/"
            className="text-gray-700 hover:text-[#86198F] text-sm font-semibold transition-colors no-underline relative py-1 after:content-[''] after:absolute after:bottom-0 after:left-0 after:w-full after:h-0.5 after:bg-[#86198F]"
          >
            Home
          </Link>
          <Link
            to="/"
            className="text-[#86198F] border border-[#86198F] px-4 py-1.5 rounded-full text-xs font-semibold hover:bg-pink-50 transition-colors no-underline"
          >
            Administrator Login
          </Link>
        </div>
      </header>

      {/* Main Container with light pink organic gradient backdrop */}
      <main className="flex-1 w-full relative flex items-center justify-center p-4 sm:p-8 lg:p-12 overflow-hidden bg-gradient-to-br from-pink-50/50 via-white to-pink-50/40">
        {/* Soft decorative background curved wave shapes */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-pink-100/40 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-pink-100/50 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

        {/* Outer White Card Matching Image 2 */}
        <div className="w-full max-w-4xl bg-white/95 rounded-[2.5rem] shadow-[0_10px_40px_-15px_rgba(216,27,96,0.12)] border border-pink-100/70 overflow-hidden flex flex-col md:flex-row relative z-10 backdrop-blur-sm">
          
          {/* Left Hero Column */}
          <div className="w-full md:w-1/2 p-10 sm:p-14 flex flex-col justify-center items-center text-center bg-gradient-to-br from-pink-50/70 via-pink-50/30 to-white relative border-b md:border-b-0 md:border-r border-pink-100/60">
            {/* Subtle internal wave overlay */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-pink-100/30 via-transparent to-transparent pointer-events-none" />

            {/* Brand Logo Header */}
            <div className="relative mb-6">
              <h1 className="text-4xl sm:text-5xl font-extrabold text-[#0F172A] tracking-tight">
                Auto<span className="text-[#86198F]">Eval</span>
              </h1>
              {/* Pink subtle arch underline flourish */}
              <svg className="w-32 h-3.5 mx-auto mt-0.5 text-[#86198F]" viewBox="0 0 120 12" fill="none">
                <path d="M4 8C35 2 85 2 116 8" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
              </svg>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] mb-3 tracking-tight">
              Teacher Portal
            </h2>
            <p className="text-[#334155] text-sm max-w-xs leading-relaxed font-medium">
              Experience a smarter way to evaluate student answer sheets.
            </p>
          </div>

          {/* Right Login Form Column */}
          <div className="w-full md:w-1/2 p-8 sm:p-12 lg:p-14 flex flex-col justify-center bg-white">
            <div className="w-full max-w-sm mx-auto">
              <h2 className="text-2xl font-bold text-[#0F172A] text-center mb-1.5 tracking-tight">
                Login to Your Account
              </h2>
              <p className="text-gray-500 text-xs text-center mb-7">
                Please login with Google account or email and password.
              </p>

              {/* Error Alert */}
              {error && (
                <div className="mb-5 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-600 flex items-center gap-2 animate-fadeIn">
                  <svg className="w-4 h-4 flex-shrink-0 text-red-500" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              {/* Google Button */}
              <div className="w-full flex flex-col items-center">
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={googleLoading}
                  className="w-full h-11 border border-gray-300 rounded-xl bg-white hover:bg-gray-50/80 active:scale-[0.99] transition-all flex items-center justify-center gap-3 text-sm font-semibold text-gray-700 shadow-sm"
                >
                  {/* Official Google SVG */}
                  <svg className="h-4 w-4" viewBox="0 0 24 24">
                    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                  </svg>
                  <span>{googleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
                </button>
                {/* Fallback container for Google's native button render */}
                <div id="google-native-btn" className="mt-2 hidden" />
              </div>

              {/* OR Divider */}
              <div className="relative my-6">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-gray-200" />
                </div>
                <div className="relative flex justify-center text-xs uppercase">
                  <span className="bg-white px-3 text-gray-500 font-semibold text-[11px] tracking-widest">
                    OR
                  </span>
                </div>
              </div>

              {/* Email & Password Form */}
              <form onSubmit={handleEmailLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-800 mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter your email"
                      className="w-full pl-9 pr-3 py-2.5 text-xs text-gray-800 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#86198F]/20 focus:border-[#86198F] transition-colors placeholder-gray-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-800 mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                    </div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-9 pr-10 py-2.5 text-xs text-gray-800 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#86198F]/20 focus:border-[#86198F] transition-colors placeholder-gray-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 focus:outline-none"
                    >
                      {showPassword ? (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                        </svg>
                      ) : (
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-2 h-11 bg-[#FBD4FD] hover:bg-[#F5B8F9] active:scale-[0.99] text-[#4A0E4E] border border-[#F5B8F9] font-bold rounded-xl text-sm transition-all shadow-md shadow-pink-500/20 disabled:opacity-50"
                >
                  {loading ? 'Logging in...' : 'Login'}
                </button>
              </form>
            </div>
          </div>

        </div>
      </main>
    </div>
  );
}
