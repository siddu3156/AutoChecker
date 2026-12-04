import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import api from '../api/client';
import { initTasteKit } from '../lib/tasteKit';

const ARROW_ICON = (
  <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
    <path className="m-arrow__stem" d="M1 6h8" />
    <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
  </svg>
);

export default function PublicHome() {
  const navigate = useNavigate();
  const adminIdRef = useRef<HTMLInputElement>(null);

  const [adminId, setAdminId] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState('');
  const [idError, setIdError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    initTasteKit().then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, []);

  const saveAuth = (
    token: string,
    role: string,
    userEmail: string,
    userId: number,
    userName?: string
  ) => {
    localStorage.setItem('ae_token', token);
    localStorage.setItem('ae_role', role);
    localStorage.setItem('ae_user', JSON.stringify({ email: userEmail, userId, name: userName }));
  };

  const focusAdminLogin = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const section = document.getElementById('admin-login');
    if (section) {
      section.scrollIntoView({ behavior: 'auto' });
    }
    setTimeout(() => adminIdRef.current?.focus(), 60);
  };

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError('');
    setIdError('');
    setPasswordError('');

    let hasErr = false;
    if (!adminId.trim()) {
      setIdError('Write your administrator Unique ID or email.');
      hasErr = true;
    }
    if (!adminPassword) {
      setPasswordError('Write your administrator password.');
      hasErr = true;
    }
    if (hasErr) {
      if (!adminId.trim()) adminIdRef.current?.focus();
      return;
    }

    setAdminLoading(true);
    try {
      const res = await api.post('/auth/admin/login', {
        email: adminId.trim(),
        password: adminPassword,
      });
      saveAuth(res.data.access_token, res.data.role, res.data.email, res.data.user_id, res.data.name);
      navigate('/dashboard');
    } catch (err: any) {
      setAdminError(err.response?.data?.detail || 'Administrator sign-in failed. Check credentials.');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <>
      {/* type: software
           deal: hero collage, nav nav-cards, close close-word, footer footer-columns, rhythm surface-pairs, buttons pill, mark stack
           moments: line-carries-colour on #workflow */}

      {/* ── NAV (nav-cards) ─────────────────────────────────────────────────────── */}
      <header className="nav">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">Skip to content</a>
          <a className="nav__logo" href="#top">
            <span className="mark" data-mark="stack" aria-hidden="true" />
            AutoEval
          </a>

          <nav className="nav__links" aria-label="Main">
            <div className="nav__item">
              <a className="nav__link" href="#workspace">
                Workspace
                <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
                  <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
              <div className="nav__menu">
                <div className="wrap grid">
                  <a className="menu-card span-4" href="#workspace">
                    <div className="panel">
                      <div className="stage stage--fade-br">
                        <div className="at-corner">
                          <div className="ui ui-panel ui-win ui-win--compact" data-ui="window">
                            <div className="ui-win__bar">
                              <span className="ui-dots" aria-hidden="true"><i /><i /><i /></span>
                              <span className="ui-win__crumb">Evaluation <i>/</i> <b>Queue</b></span>
                              <span className="ui-spacer" />
                            </div>
                            <div className="ui-win__body">
                              <div className="ui-win__main">
                                <ul className="ui-win__rows">
                                  <li className="ui-win__row">
                                    <span className="ui-avatar" data-tone="1">CS</span>
                                    <span className="ui-win__who">1RV22CS014</span>
                                    <span className="ui-win__sub">Data Structures · 41 / 50</span>
                                    <span className="ui-win__st is-done">Approved</span>
                                  </li>
                                  <li className="ui-win__row">
                                    <span className="ui-avatar" data-tone="3">OS</span>
                                    <span className="ui-win__who">1RV22CS019</span>
                                    <span className="ui-win__sub">Operating Systems · 36 / 50</span>
                                    <span className="ui-win__st is-you">Review</span>
                                  </li>
                                </ul>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                    <span className="t-card">Evaluation queue</span>
                    <span className="t-small muted">Inspect OCR lines and suggested marks side by side.</span>
                  </a>

                  <a className="menu-card span-4" href="#features">
                    <div className="panel">
                      <div className="stage stage--fade-br">
                        <div className="at-corner">
                          <div className="ui ui-panel ui-toggles" data-ui="toggles">
                            <div className="ui-head">
                              <div className="ui-title">Batch setup locks</div>
                              <span className="ui-spacer" />
                              <div className="ui-meta">4 of 5 set</div>
                            </div>
                            <ul className="ui-toggles__list">
                              <li className="ui-tg">
                                <span className="ui-tg__text">
                                  <span className="ui-tg__label">Question paper retained</span>
                                  <span className="ui-tg__sub">Data Structures · 50 marks</span>
                                </span>
                                <span className="ui-switch is-on" aria-hidden="true"><i /></span>
                              </li>
                              <li className="ui-tg">
                                <span className="ui-tg__text">
                                  <span className="ui-tg__label">Key rubric locked</span>
                                  <span className="ui-tg__sub">Reused across scripts</span>
                                </span>
                                <span className="ui-switch is-on" aria-hidden="true"><i /></span>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                    <span className="t-card">Batch setup locks</span>
                    <span className="t-small muted">Keep subject, marks, and rubric set between students.</span>
                  </a>

                  <a className="menu-card span-4" href="#workflow">
                    <div className="panel">
                      <div className="stage stage--fade-br">
                        <div className="at-corner">
                          <div className="ui ui-panel ui-checks" data-ui="checklist">
                            <div className="ui-checks__head">
                              <div className="ui-title">Evaluation run</div>
                              <span className="ui-spacer" />
                              <div className="ui-meta">4 of 4</div>
                            </div>
                            <div className="ui-checks__bar"><i style={{ '--k': 1 } as React.CSSProperties} /></div>
                            <ul className="ui-checks__list">
                              <li className="ui-check is-done"><span className="ui-check__box" /><span className="ui-check__label">Handwriting OCR complete</span></li>
                              <li className="ui-check is-done"><span className="ui-check__box" /><span className="ui-check__label">SBERT and OpenCLIP scored</span></li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                    <span className="t-card">Evaluation workflow</span>
                    <span className="t-small muted">From scanned sheet upload to Excel export and share.</span>
                  </a>
                </div>
              </div>
            </div>

            <div className="nav__item"><a className="nav__link" href="#features">Tools</a></div>
            <div className="nav__item"><a className="nav__link" href="#workflow">Workflow</a></div>
            <div className="nav__item"><a className="nav__link" href="#faq">Questions</a></div>
            <div className="nav__item"><Link className="nav__link" to="/about">About</Link></div>
            <div className="nav__item"><Link className="nav__link" to="/contact">Contact</Link></div>
          </nav>

          <div className="nav__actions">
            <a className="btn btn--primary" href="#admin-login" onClick={focusAdminLogin}>
              Open admin login
            </a>
          </div>

          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        {/* ── SCREEN 1: HERO (collage + silk-folds on sage lit ground) ───────────── */}
        <section className="hero hero--collage" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                <h1 id="hero-h">Handwritten exam evaluation for university teams</h1>
                <p className="hero__lead">
                  Upload question papers, rubrics, and scanned scripts. AutoEval reads handwriting and diagrams for educator mark approval.
                </p>
                <a className="btn btn--primary" href="#admin-login" onClick={focusAdminLogin}>
                  Open admin login
                  {ARROW_ICON}
                </a>
              </div>

              <div
                className="hero__art span-6 start-7"
                data-fx="silk-folds"
                data-fx-seed="17"
                role="img"
                aria-label="AutoEval evaluation queue listing student scripts alongside a question-wise score summary card"
              >
                <div className="ly-piece ly-piece--main" aria-hidden="true">
                  <div className="ui ui-panel ui-win" data-ui="window" data-open="Pending" data-work="Scoring" data-done="Approved">
                    <div className="ui-win__bar">
                      <span className="ui-dots" aria-hidden="true"><i /><i /><i /></span>
                      <span className="ui-win__crumb">
                        AutoEval <i>/</i> <b>Semester 5</b>
                      </span>
                      <span className="ui-spacer" />
                      <span className="ui-win__search" aria-hidden="true">
                        <svg className="ui-icon" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
                        <span className="ui-win__ph">Search</span>
                        <span className="ui-kbd">/</span>
                      </span>
                    </div>
                    <div className="ui-win__body">
                      <nav className="ui-win__side" aria-hidden="true">
                        <span className="ui-win__nav is-on">Evaluation<em>12</em></span>
                        <span className="ui-win__nav">History<em>148</em></span>
                        <span className="ui-win__nav">Folders<em>6</em></span>
                        <span className="ui-win__nav">Shared<em>24</em></span>
                        <span className="ui-win__label">Subjects</span>
                        <span className="ui-win__nav"><span className="ui-win__hash">#</span>Data Struct</span>
                        <span className="ui-win__nav"><span className="ui-win__hash">#</span>Networks</span>
                      </nav>
                      <div className="ui-win__main" style={{ paddingRight: 'var(--ly-cut-room, 48px)' }}>
                        <div className="ui-win__cols" aria-hidden="true">
                          <span>Student</span><span>Subject</span><span>Status</span><span>Score</span>
                        </div>
                        <ul className="ui-win__rows">
                          <li className="ui-win__row is-sel" data-row>
                            <span className="ui-avatar" data-tone="1">14</span>
                            <span className="ui-win__who">1RV22CS014</span>
                            <span className="ui-win__sub">Data Structures · Q1–Q5</span>
                            <span className="ui-win__st is-you" data-st>Review</span>
                            <span className="ui-win__age">42/50</span>
                          </li>
                          <li className="ui-win__row" data-row>
                            <span className="ui-avatar" data-tone="3">19</span>
                            <span className="ui-win__who">1RV22CS019</span>
                            <span className="ui-win__sub">Operating Systems · Q1–Q5</span>
                            <span className="ui-win__st is-work" data-st>Scoring</span>
                            <span className="ui-win__age">38/50</span>
                          </li>
                          <li className="ui-win__row" data-row>
                            <span className="ui-avatar" data-tone="4">23</span>
                            <span className="ui-win__who">1RV22CS023</span>
                            <span className="ui-win__sub">Database Systems · Q1–Q5</span>
                            <span className="ui-win__st is-done" data-st>Approved</span>
                            <span className="ui-win__age">45/50</span>
                          </li>
                          <li className="ui-win__row" data-row>
                            <span className="ui-avatar" data-tone="2">27</span>
                            <span className="ui-win__who">1RV22CS027</span>
                            <span className="ui-win__sub">Computer Networks · Q1–Q5</span>
                            <span className="ui-win__st is-done" data-st>Approved</span>
                            <span className="ui-win__age">39/50</span>
                          </li>
                          <li className="ui-win__row" data-row>
                            <span className="ui-avatar" data-tone="5">31</span>
                            <span className="ui-win__who">1RV22CS031</span>
                            <span className="ui-win__sub">Algorithms · Q1–Q5</span>
                            <span className="ui-win__st is-done" data-st>Approved</span>
                            <span className="ui-win__age">44/50</span>
                          </li>
                          <li className="ui-win__row" data-row>
                            <span className="ui-avatar" data-tone="1">35</span>
                            <span className="ui-win__who">1RV22CS035</span>
                            <span className="ui-win__sub">Machine Learning · Q1–Q5</span>
                            <span className="ui-win__st" data-st>Pending</span>
                            <span className="ui-win__age">40/50</span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="ly-piece ly-piece--note ae-note-card" aria-hidden="true" data-ly-steps="700">
                  <div className="ae-note-card__head">
                    <span className="ae-note-card__title">Script 1RV22CS014 · Q3</span>
                    <span className="ae-note-card__badge" data-step data-step-at="4">14.5 / 20</span>
                  </div>
                  <div className="ae-note-card__line" data-step>
                    <i className="ae-note-card__dot">✓</i>
                    <span>Handwriting extracted across 4 pages</span>
                  </div>
                  <div className="ae-note-card__line" data-step>
                    <i className="ae-note-card__dot">✓</i>
                    <span>Text similarity 88% via SBERT</span>
                  </div>
                  <div className="ae-note-card__line" data-step>
                    <i className="ae-note-card__dot">✓</i>
                    <span>Diagram match 82% via OpenCLIP</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── SCREEN 2: ADMINISTRATOR LOGIN ─────────────────────────────────────── */}
        <section className="section" id="admin-login" aria-labelledby="login-h">
          <div className="wrap">
            <div className="grid grid--top">
              <div className="span-5">
                <div className="section-head">
                  <h2 id="login-h">
                    Sign in to the evaluation workspace. <span className="muted">Open exam scoring, folders, and exports.</span>
                  </h2>
                </div>
                <p className="t-lead">
                  Manage answer sheet uploads, question-wise scoring, folder exports, and student result links from one authenticated workspace.
                </p>

                <div style={{ marginTop: 'var(--s-6)' }}>
                  <div className="ui ui-panel ui-checks ae-checks-static" data-ui="checklist" role="img" aria-label="Authenticated workspace modules unlocked after sign in">
                    <div className="ui-checks__head">
                      <div className="ui-title">Workspace modules</div>
                      <span className="ui-spacer" />
                      <div className="ui-meta" data-checks-count>4 of 4</div>
                    </div>
                    <div className="ui-checks__bar"><i data-checks-bar style={{ '--k': 1 } as React.CSSProperties} /></div>
                    <ul className="ui-checks__list">
                      <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Examination evaluation &amp; batch locks</span></li>
                      <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Evaluation history &amp; CSV export</span></li>
                      <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Folders &amp; Excel workbooks</span></li>
                      <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Expiring student share links</span></li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="span-6 start-7">
                <div className="panel ae-login-frame" data-fx="painterly-landscape" data-fx-seed="19">
                  <div className="ae-login-panel">
                    <h3>Administrator evaluation login</h3>
                    <p className="t-small muted" style={{ marginTop: '6px', marginBottom: '24px' }}>
                      Enter your administrator Unique ID or email and password to continue.
                    </p>

                  <form
                    className="form"
                    onSubmit={handleAdminSignIn}
                    noValidate
                  >
                    <div className="field">
                      <label htmlFor="admin-id">Unique ID</label>
                      <input
                        ref={adminIdRef}
                        id="admin-id"
                        name="email"
                        type="text"
                        autoComplete="username"
                        required
                        aria-invalid={idError ? 'true' : undefined}
                        aria-describedby={idError ? 'admin-id-err' : undefined}
                        value={adminId}
                        onChange={(e) => {
                          setAdminId(e.target.value);
                          if (idError) setIdError('');
                        }}
                        placeholder="admin@autoeval.in"
                      />
                      {idError && (
                        <p id="admin-id-err" className="field__error">
                          {idError}
                        </p>
                      )}
                    </div>

                    <div className="field">
                      <label htmlFor="admin-password">Password</label>
                      <div style={{ position: 'relative' }}>
                        <input
                          id="admin-password"
                          className="ae-pwd-input"
                          name="password"
                          type={showAdminPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          aria-invalid={passwordError ? 'true' : undefined}
                          aria-describedby={passwordError ? 'admin-password-err' : undefined}
                          value={adminPassword}
                          onChange={(e) => {
                            setAdminPassword(e.target.value);
                            if (passwordError) setPasswordError('');
                          }}
                          placeholder="Enter password"
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPassword(!showAdminPassword)}
                          aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                          style={{
                            position: 'absolute',
                            right: '6px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            minHeight: '36px',
                            padding: '0 10px',
                            background: 'transparent',
                            border: '0',
                            fontSize: '13px',
                            fontWeight: 500,
                            color: 'var(--muted)',
                            cursor: 'pointer',
                          }}
                        >
                          {showAdminPassword ? 'Hide' : 'Show'}
                        </button>
                      </div>
                      {passwordError && (
                        <p id="admin-password-err" className="field__error">
                          {passwordError}
                        </p>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={adminLoading}
                      className="btn btn--primary"
                      style={{ width: '100%' }}
                    >
                      {adminLoading ? 'Signing in...' : 'Sign in to workspace'}
                    </button>

                    <p
                      className="form__status"
                      role="status"
                      data-form-status
                      style={adminError ? { color: '#b91c1c' } : undefined}
                    >
                      {adminError || (adminLoading ? 'Checking administrator credentials...' : '')}
                    </p>
                  </form>

                  <p className="t-small" style={{ marginTop: '16px' }}>
                    Need institutional onboarding? <Link className="link" to="/contact">Contact our team</Link>
                  </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── SCREEN 3: APP-FRAME (Product UI across .wrap) ─────────────────────── */}
        <section className="section" id="workspace" aria-labelledby="workspace-h">
          <div className="wrap">
            <div className="grid grid--top">
              <div className="span-5">
                <h2 id="workspace-h">Review answer sheets and evaluation marks</h2>
              </div>
              <div className="span-6 start-7">
                <p className="t-lead">
                  Inspect student USNs, question-wise AI scores, extracted diagram matches, and rubric feedback side by side before saving the approved total.
                </p>
                <p style={{ marginTop: 'var(--s-4)' }}>
                  <a className="link" href="#admin-login" onClick={focusAdminLogin}>
                    Open admin login
                  </a>
                </p>
              </div>
            </div>

            <div
              className="ui app fill"
              role="img"
              aria-label="AutoEval workspace window showing student submission queue beside a question-wise answer evaluation review"
              data-ui-pause-host
            >
              <div className="app__pane app__pane--list">
                <div className="ui ui-panel ui-win" data-ui="window" data-open="Pending" data-work="Scoring" data-done="Approved">
                  <div className="ui-win__bar">
                    <span className="ui-dots" aria-hidden="true"><i /><i /><i /></span>
                    <span className="ui-win__crumb">History <i>/</i> <b>Semester 5</b></span>
                    <span className="ui-spacer" />
                    <span className="ui-win__search" aria-hidden="true">
                      <svg className="ui-icon" viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
                      <span className="ui-win__ph">Search</span>
                      <span className="ui-kbd">/</span>
                    </span>
                  </div>
                  <div className="ui-win__body">
                    <nav className="ui-win__side" aria-hidden="true">
                      <span className="ui-win__nav is-on">All scripts<em>148</em></span>
                      <span className="ui-win__nav">Pending<em>12</em></span>
                      <span className="ui-win__nav">Approved<em>136</em></span>
                      <span className="ui-win__label">Folders</span>
                      <span className="ui-win__nav"><span className="ui-win__hash">#</span>CS-Batch-A</span>
                      <span className="ui-win__nav"><span className="ui-win__hash">#</span>OS-Lab</span>
                    </nav>
                    <div className="ui-win__main">
                      <div className="ui-win__cols" aria-hidden="true">
                        <span>Student</span><span>Subject</span><span>Status</span><span>Marks</span>
                      </div>
                      <ul className="ui-win__rows">
                        <li className="ui-win__row is-sel"><span className="ui-avatar" data-tone="1">14</span><span className="ui-win__who">1RV22CS014</span><span className="ui-win__sub">Data Structures</span><span className="ui-win__st is-you">Review</span><span className="ui-win__age">42/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="3">19</span><span className="ui-win__who">1RV22CS019</span><span className="ui-win__sub">Operating Systems</span><span className="ui-win__st is-done">Approved</span><span className="ui-win__age">38/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="4">23</span><span className="ui-win__who">1RV22CS023</span><span className="ui-win__sub">Database Systems</span><span className="ui-win__st is-done">Approved</span><span className="ui-win__age">45/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="2">27</span><span className="ui-win__who">1RV22CS027</span><span className="ui-win__sub">Computer Networks</span><span className="ui-win__st is-done">Approved</span><span className="ui-win__age">39/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="5">31</span><span className="ui-win__who">1RV22CS031</span><span className="ui-win__sub">Algorithms</span><span className="ui-win__st is-done">Approved</span><span className="ui-win__age">44/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="1">35</span><span className="ui-win__who">1RV22CS035</span><span className="ui-win__sub">Machine Learning</span><span className="ui-win__st">Pending</span><span className="ui-win__age">40/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="3">39</span><span className="ui-win__who">1RV22CS039</span><span className="ui-win__sub">Software Engg</span><span className="ui-win__st is-done">Approved</span><span className="ui-win__age">41/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="4">42</span><span className="ui-win__who">1RV22CS042</span><span className="ui-win__sub">Artificial Intel</span><span className="ui-win__st is-done">Approved</span><span className="ui-win__age">46/50</span></li>
                        <li className="ui-win__row"><span className="ui-avatar" data-tone="2">48</span><span className="ui-win__who">1RV22CS048</span><span className="ui-win__sub">Data Structures</span><span className="ui-win__st is-done">Approved</span><span className="ui-win__age">37/50</span></li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>

              <div className="app__pane app__pane--open" data-ui-loop>
                <div className="ui ui-doc" data-ui="doc">
                  <article className="ui-doc__page">
                    <div className="ui-doc__label">1RV22CS014 · Data Structures · Semester 5</div>
                    <div className="ui-doc__title">Q3. AVL tree balance &amp; rotations</div>
                    <div className="ui-doc__text">
                      An AVL tree maintains a <mark className="ui-doc__mark is-on">balance factor of -1, 0, or +1</mark> at every node after insertion or deletion.
                    </div>
                    <div className="ui-doc__text">
                      When left-heavy imbalance occurs, a <mark className="ui-doc__mark" data-kind="Diagram match" data-msg="OpenCLIP matched student rotation tree against rubric diagram at 82%." data-where="Page 2 · Extracted diagram">single right rotation restores height balance</mark> in constant time.
                    </div>
                    <div className="ui-doc__text">
                      For left-right imbalance, perform a left rotation on the child followed by a right rotation on the ancestor node.
                    </div>
                    <div className="ui-doc__text">
                      Time complexity remains O(log n) for lookup, insertion, and deletion across balanced trees.
                    </div>
                  </article>
                  <aside className="ui-doc__note ui-panel is-on" aria-live="polite">
                    <div className="ui-doc__kind"><span className="ui-doc__dot" /><span data-doc-kind>Text match 88%</span></div>
                    <div className="ui-doc__msg" data-doc-msg>Suggested 14.5 / 20 marks. Educator may edit before saving.</div>
                    <div className="ui-doc__where" data-doc-where>Question 3 · Rubric verified</div>
                  </aside>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── SCREEN 4-5: FEATURES 2x2 (painterly-landscape card grounds) ───────── */}
        <section className="section g2" id="features" aria-labelledby="features-h">
          <div className="wrap">
            <div className="group">
              <div className="section-head">
                <h2 id="features-h">
                  Four features for handwritten examination evaluation. <span className="muted">Papers, rubrics, scripts, and student reports.</span>
                </h2>
              </div>

              <div className="grid">
                <article className="card card--row card--open m-nolift span-6">
                  <h3>Handwritten answer and diagram evaluation</h3>
                  <p>OCR reads scanned pages while SBERT compares text answers and OpenCLIP evaluates student diagrams.</p>
                  <div className="panel" data-fx="painterly-landscape" data-fx-seed="21" role="img" aria-label="AutoEval evaluation breakdown showing OCR extraction, 88 percent SBERT text similarity, and 82 percent OpenCLIP diagram match">
                    <div className="stage stage--fade-b">
                      <div className="at-rise fit" style={{ '--fit-max': '400px', '--ax': 'max(24px, 50% - 200px)', '--ay': '36px', '--ay-sm': '20px' } as React.CSSProperties}>
                        <div className="ui ui-panel ae-score-card">
                          <div className="ae-score-card__head">
                            <span className="ui-title">Question 3 · 1RV22CS014</span>
                            <span className="ui-meta">14.5 / 20 marks</span>
                          </div>
                          <div className="ae-score-card__rows">
                            <div className="ae-score-card__row">
                              <span><strong>Handwriting OCR</strong> · Tesseract + TrOCR</span>
                              <span className="ae-score-card__val">4 pages</span>
                            </div>
                            <div className="ae-score-card__row">
                              <span><strong>Answer comparison</strong> · SBERT semantic</span>
                              <span className="ae-score-card__val">88% match</span>
                            </div>
                            <div className="ae-score-card__row">
                              <span><strong>Diagram scoring</strong> · OpenCLIP visual</span>
                              <span className="ae-score-card__val">82% match</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>

                <article className="card card--row card--open m-nolift span-6">
                  <h3>Examination papers and rubric batch locks</h3>
                  <p>Keep subject, semester, max marks, question paper, and rubric set between student answer scripts.</p>
                  <div className="panel" data-fx="painterly-landscape" data-fx-seed="22">
                    <div className="stage stage--fade-b">
                      <div className="at-right to-edge" style={{ '--ax': '32px', '--ay': '48px' } as React.CSSProperties} data-ui-loop>
                        <div className="ui ui-panel ui-toggles" data-ui="toggles">
                          <div className="ui-head">
                            <svg className="ui-icon ui-toggles__ico" viewBox="0 0 16 16" aria-hidden="true">
                              <path d="M8 1.8 13 4v3.6c0 3-2.1 5.4-5 6.6-2.9-1.2-5-3.6-5-6.6V4z" />
                              <path d="m5.8 8 1.6 1.6 3-3.2" />
                            </svg>
                            <div className="ui-title">Batch setup locks</div>
                            <span className="ui-spacer" />
                            <div className="ui-meta" data-tg-count>4 of 5 set</div>
                          </div>
                          <ul className="ui-toggles__list">
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">Subject locked</span>
                                <span className="ui-tg__sub">Data Structures</span>
                              </span>
                              <button className="ui-switch is-on" type="button" role="switch" aria-checked="true" aria-label="Lock subject">
                                <i />
                              </button>
                            </li>
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">Max marks locked</span>
                                <span className="ui-tg__sub">50 total marks</span>
                              </span>
                              <button className="ui-switch is-on" type="button" role="switch" aria-checked="true" aria-label="Lock max marks">
                                <i />
                              </button>
                            </li>
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">Question paper retained</span>
                                <span className="ui-tg__sub">CS501_QP.pdf</span>
                              </span>
                              <button className="ui-switch is-on" type="button" role="switch" aria-checked="true" aria-label="Lock question paper">
                                <i />
                              </button>
                            </li>
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">Key rubric retained</span>
                                <span className="ui-tg__sub">CS501_Rubric.docx</span>
                              </span>
                              <button className="ui-switch is-on" type="button" role="switch" aria-checked="true" aria-label="Lock key rubric">
                                <i />
                              </button>
                            </li>
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">Student script resets</span>
                                <span className="ui-tg__sub">Cleared after approval</span>
                              </span>
                              <button className="ui-switch" type="button" role="switch" aria-checked="false" aria-label="Reset student script">
                                <i />
                              </button>
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </div>

            <div className="grid">
              <article className="card card--row card--open m-nolift span-6">
                <h3>Upload handwritten scripts and rubric docs</h3>
                <p>Upload question papers, key answers, and multi-page student answer sheets in standard exam formats.</p>
                <div className="panel" data-fx="painterly-landscape" data-fx-seed="23">
                  <div className="stage stage--fade-br">
                    <div className="at-corner wide" style={{ '--ax': '32px', '--ay': '40px', '--w': '680px' } as React.CSSProperties}>
                      <div className="ui ui-files" data-ui="files" data-reading="Reading {n} of {total}">
                        <div className="ui-files__status"><span className="ui-dot" /><span data-files-status>6 files read</span></div>
                        <ul className="ui-files__grid">
                          <li className="ui-file is-done">
                            <span className="ui-file__icon"><img src="/assets/icons/pdf.svg" alt="" width="20" height="20" loading="lazy" /></span>
                            <span className="ui-file__name">CS501_QP.pdf</span>
                            <span className="ui-file__kind">Question paper</span>
                            <span className="ui-file__bar"><i /></span>
                            <span className="ui-file__check"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 8.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                          </li>
                          <li className="ui-file is-done">
                            <span className="ui-file__icon"><img src="/assets/icons/docx.svg" alt="" width="20" height="20" loading="lazy" /></span>
                            <span className="ui-file__name">Key_Rubric.docx</span>
                            <span className="ui-file__kind">Key answer</span>
                            <span className="ui-file__bar"><i /></span>
                            <span className="ui-file__check"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 8.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                          </li>
                          <li className="ui-file is-done">
                            <span className="ui-file__icon"><img src="/assets/icons/pdf.svg" alt="" width="20" height="20" loading="lazy" /></span>
                            <span className="ui-file__name">1RV22CS014.pdf</span>
                            <span className="ui-file__kind">Answer sheet</span>
                            <span className="ui-file__bar"><i /></span>
                            <span className="ui-file__check"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 8.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                          </li>
                          <li className="ui-file is-done">
                            <span className="ui-file__icon"><img src="/assets/icons/xlsx.svg" alt="" width="20" height="20" loading="lazy" /></span>
                            <span className="ui-file__name">Sem5_Marks.xlsx</span>
                            <span className="ui-file__kind">Folder export</span>
                            <span className="ui-file__bar"><i /></span>
                            <span className="ui-file__check"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 8.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                          </li>
                          <li className="ui-file is-done">
                            <span className="ui-file__icon"><svg className="ui-file__glyph" viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2" /><circle cx="9" cy="9" r="2" /><path d="m21 15-3-3-6 6" /></svg></span>
                            <span className="ui-file__name">Diagram_Q3.png</span>
                            <span className="ui-file__kind">Extracted figure</span>
                            <span className="ui-file__bar"><i /></span>
                            <span className="ui-file__check"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 8.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                          </li>
                          <li className="ui-file is-done">
                            <span className="ui-file__icon"><svg className="ui-file__glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.25 2.75h8L18.75 7.25v14H6.25z" /><path d="M14 2.75v4.75h4.75M9 12.5h6.5M9 15.5h6.5" /></svg></span>
                            <span className="ui-file__name">History_Log.csv</span>
                            <span className="ui-file__kind">CSV export</span>
                            <span className="ui-file__bar"><i /></span>
                            <span className="ui-file__check"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 8.2 2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              </article>

              <article className="card card--row card--open m-nolift span-6">
                <h3>Share evaluation reports with students</h3>
                <p>Send expiring result links with approved marks, teacher remarks, diagrams, and original sheet downloads.</p>
                <div className="panel" data-fx="painterly-landscape" data-fx-seed="24">
                  <div className="stage stage--fade-b">
                    <div className="at-rise fit" style={{ '--fit-max': '400px', '--ax': 'max(24px, 50% - 200px)', '--ay': 'calc(100% - 196px)', '--ay-sm': '24px' } as React.CSSProperties}>
                      <div className="ui ui-notify" data-ui="notify">
                        <ul className="ui-notify__list" data-notify-list>
                          <li className="ui-note">
                            <span className="ui-agent ui-note__av" aria-hidden="true" />
                            <span className="ui-note__text">
                              <span className="ui-note__title">Marks approved · 1RV22CS014<time>now</time></span>
                              <span className="ui-note__body">Final score 43 / 50 saved to Sem 5</span>
                            </span>
                            <span className="ui-btn ui-btn--sm ui-note__btn">Share</span>
                          </li>
                          <li className="ui-note">
                            <span className="ui-avatar ui-note__av" data-tone="5">23</span>
                            <span className="ui-note__text">
                              <span className="ui-note__title">Result link sent<time>4m</time></span>
                              <span className="ui-note__body">Expires in 30 days · read-only PDF</span>
                            </span>
                          </li>
                          <li className="ui-note">
                            <span className="ui-note__ico"><svg className="ui-icon" viewBox="0 0 16 16"><path d="m3.5 8.4 2.8 2.8 6.2-6.4" /></svg></span>
                            <span className="ui-note__text">
                              <span className="ui-note__title">Batch workbook exported<time>12m</time></span>
                              <span className="ui-note__body">CS501_Sem5.xlsx downloaded</span>
                            </span>
                          </li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ── SCREEN 6: WORKFLOW TABS + DEALT MOMENT (line-carries-colour) ──────── */}
        <section
          className="section ground-surface"
          id="workflow"
          data-moment="line-carries-colour"
          data-moment-opts='{"from":"base"}'
          aria-labelledby="workflow-h"
        >
          <div className="wrap">
            <div className="grid grid--top">
              <div className="span-5">
                <div className="section-head">
                  <h2 id="workflow-h">Evaluation workflow in four steps</h2>
                  <p>AI-suggested marks and rubric notes stay editable before final saving.</p>
                </div>

                <div className="tabs" role="tablist" aria-label="Evaluation workflow stages">
                  <button className="tab" type="button" role="tab" aria-selected="true" aria-controls="wf-panel-1 wf-screen-1" id="wf-tab-1">
                    Upload
                  </button>
                  <button className="tab" type="button" role="tab" aria-selected="false" aria-controls="wf-panel-2 wf-screen-2" id="wf-tab-2">
                    Score
                  </button>
                  <button className="tab" type="button" role="tab" aria-selected="false" aria-controls="wf-panel-3 wf-screen-3" id="wf-tab-3">
                    Approve
                  </button>
                  <button className="tab" type="button" role="tab" aria-selected="false" aria-controls="wf-panel-4 wf-screen-4" id="wf-tab-4">
                    Export
                  </button>
                </div>

                <div className="tabs__panel" role="tabpanel" id="wf-panel-1" aria-labelledby="wf-tab-1">
                  <p className="t-body">
                    Set the subject, semester, maximum marks, question paper, and rubric once. AutoEval retains locked exam files across every student script in the batch.
                  </p>
                  <p style={{ marginTop: 'var(--s-4)' }}>
                    <a className="link" href="#admin-login" onClick={focusAdminLogin}>Open admin login</a>
                  </p>
                </div>

                <div className="tabs__panel" role="tabpanel" id="wf-panel-2" aria-labelledby="wf-tab-2" hidden>
                  <p className="t-body">
                    Upload the student USN and scanned script pages. Background jobs extract handwriting via OCR, score answers via SBERT, and compare diagrams via OpenCLIP.
                  </p>
                  <p style={{ marginTop: 'var(--s-4)' }}>
                    <a className="link" href="#admin-login" onClick={focusAdminLogin}>Open admin login</a>
                  </p>
                </div>

                <div className="tabs__panel" role="tabpanel" id="wf-panel-3" aria-labelledby="wf-tab-3" hidden>
                  <p className="t-body">
                    Inspect question-by-question feedback, edit the final mark if needed, add teacher remarks, and click approve to save the official record.
                  </p>
                  <p style={{ marginTop: 'var(--s-4)' }}>
                    <a className="link" href="#admin-login" onClick={focusAdminLogin}>Open admin login</a>
                  </p>
                </div>

                <div className="tabs__panel" role="tabpanel" id="wf-panel-4" aria-labelledby="wf-tab-4" hidden>
                  <p className="t-body">
                    Assign evaluations into custom folders, export batch Excel or CSV sheets, and send expiring read-only result links directly to students.
                  </p>
                  <p style={{ marginTop: 'var(--s-4)' }}>
                    <a className="link" href="#admin-login" onClick={focusAdminLogin}>Open admin login</a>
                  </p>
                </div>

                <ul className="rows" style={{ marginTop: 'var(--s-6)' }}>
                  <li><span className="rows__name">OCR stage</span><span className="rows__value">Tesseract + TrOCR</span></li>
                  <li><span className="rows__name">Scoring stage</span><span className="rows__value">SBERT + OpenCLIP</span></li>
                  <li><span className="rows__name">Approval stage</span><span className="rows__value">Educator final sign-off</span></li>
                </ul>
              </div>

              <div className="frame frame--split frame--lit span-6 start-7">
                <div className="stage">
                  <div id="wf-screen-1" className="at-center" style={{ '--w': '340px' } as React.CSSProperties}>
                    <div className="ui ui-panel ui-checks ae-checks-static" data-ui="checklist">
                      <div className="ui-checks__head">
                        <div className="ui-title">Batch setup · CS501</div>
                        <span className="ui-spacer" />
                        <div className="ui-meta" data-checks-count>5 of 5</div>
                      </div>
                      <div className="ui-checks__bar"><i data-checks-bar style={{ '--k': 1 } as React.CSSProperties} /></div>
                      <ul className="ui-checks__list">
                        <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Subject: Data Structures</span></li>
                        <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Semester 5 · 50 max marks</span></li>
                        <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Question paper locked</span></li>
                        <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Key answer rubric locked</span></li>
                        <li className="ui-check is-done"><span className="ui-check__box"><svg viewBox="0 0 16 16"><path d="m4.5 8.2 2.3 2.3 4.7-5" /></svg></span><span className="ui-check__label">Ready for student USN</span></li>
                      </ul>
                    </div>
                  </div>

                  <div id="wf-screen-2" className="at-rise to-edge" style={{ '--w': '400px', '--ax': 'max(24px, 50% - 200px)', '--ay': '56px' } as React.CSSProperties} hidden>
                    <div className="ui ui-panel ui-search" data-ui="search">
                      <div className="ui-search__field">
                        <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
                        <span className="ui-search__q"><span data-search-q>1RV22CS014</span><i className="ui-search__caret" /></span>
                        <kbd className="ui-search__kbd">Job</kbd>
                      </div>
                      <div className="ui-search__group">Pipeline stages</div>
                      <ul className="ui-search__list" data-search-list>
                        <li className="ui-search__row is-sel"><span className="ui-search__t"><b>TrOCR</b> handwritten extraction</span><span className="ui-search__m">100%</span></li>
                        <li className="ui-search__row"><span className="ui-search__t"><b>SBERT</b> semantic answer score</span><span className="ui-search__m">88%</span></li>
                        <li className="ui-search__row"><span className="ui-search__t"><b>OpenCLIP</b> diagram comparison</span><span className="ui-search__m">82%</span></li>
                      </ul>
                      <div className="ui-search__foot"><span>Async job polling</span><span>Saved to database</span></div>
                    </div>
                  </div>

                  <div id="wf-screen-3" className="at-rise to-edge" style={{ '--w': '420px', '--ax': 'max(24px, 50% - 210px)', '--ay': '56px' } as React.CSSProperties} hidden>
                    <div className="ui ui-doc" data-ui="doc">
                      <article className="ui-doc__page">
                        <div className="ui-doc__label">Educator review · 1RV22CS014</div>
                        <div className="ui-doc__title">Final mark &amp; remarks</div>
                        <div className="ui-doc__text">
                          AI suggested total: <mark className="ui-doc__mark is-on">42.0 / 50 marks (84%)</mark> across five evaluated questions.
                        </div>
                        <div className="ui-doc__text">
                          Teacher adjusted Q3 diagram clarity bonus and approved <mark className="ui-doc__mark">43.0 / 50 final marks</mark>.
                        </div>
                      </article>
                    </div>
                  </div>

                  <div id="wf-screen-4" className="at-corner wide" style={{ '--ax': '40px', '--ay': '56px', '--w': '520px' } as React.CSSProperties} hidden>
                    <div className="ui ui-files" data-ui="files">
                      <div className="ui-files__status"><span className="ui-dot" /><span>Batch exports ready</span></div>
                      <ul className="ui-files__grid">
                        <li className="ui-file is-done">
                          <span className="ui-file__icon"><img src="/assets/icons/xlsx.svg" alt="" width="20" height="20" loading="lazy" /></span>
                          <span className="ui-file__name">Sem5_CS501.xlsx</span>
                          <span className="ui-file__kind">Folder workbook</span>
                        </li>
                        <li className="ui-file is-done">
                          <span className="ui-file__icon"><img src="/assets/icons/pdf.svg" alt="" width="20" height="20" loading="lazy" /></span>
                          <span className="ui-file__name">Student_Report.pdf</span>
                          <span className="ui-file__kind">Printable sheet</span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── SCREEN 7: FAQ ────────────────────────────────────────────────────── */}
        <section className="section" id="faq" aria-labelledby="faq-h">
          <div className="wrap">
            <div className="grid grid--top">
              <div className="span-5">
                <h2 id="faq-h">Questions on examination evaluation</h2>
                <p className="t-lead" style={{ marginTop: 'var(--s-4)' }}>
                  Answers on supported files, evaluation control, and student result sharing.
                </p>
                <p style={{ marginTop: 'var(--s-5)' }}>
                  <Link className="link" to="/contact">Contact our team</Link>
                </p>
                <div className="ic-row" style={{ marginTop: 'var(--s-6)' }}>
                  <span className="ic-tile"><img className="ic ic-24" src="/assets/icons/pdf.svg" alt="PDF" width="24" height="24" loading="lazy" /></span>
                  <span className="ic-tile"><img className="ic ic-24" src="/assets/icons/docx.svg" alt="Word document" width="24" height="24" loading="lazy" /></span>
                  <span className="ic-tile"><img className="ic ic-24" src="/assets/icons/xlsx.svg" alt="Excel workbook" width="24" height="24" loading="lazy" /></span>
                </div>
              </div>

              <div className="span-6 start-7">
                <div className="faq">
                  <div className="faq__item">
                    <h3>Which formats work for evaluation uploads?</h3>
                    <p>Question papers, key rubrics, and multi-page student answer sheets accept PDF, PNG, JPG, JPEG, DOC, and DOCX files.</p>
                  </div>
                  <div className="faq__item">
                    <h3>Do educators keep control over evaluation marks?</h3>
                    <p>Yes. AutoEval generates suggested question-wise marks and feedback, and the educator can edit the final total and remarks before approving.</p>
                  </div>
                  <div className="faq__item">
                    <h3>How does AutoEval handle diagrams inside answer sheets?</h3>
                    <p>Diagram regions are extracted separately from handwritten text and compared against the reference diagram using OpenCLIP visual similarity.</p>
                  </div>
                  <div className="faq__item">
                    <h3>Can rubrics stay locked across an evaluation batch?</h3>
                    <p>Yes. Toggle the status lock beside subject, semester, maximum marks, question paper, or rubric so only the student USN and script reset after approval.</p>
                  </div>
                  <div className="faq__item">
                    <h3>How are evaluation results exported or shared?</h3>
                    <p>Evaluations can be filtered and exported to CSV, filed into folders for Excel workbook export, or sent via expiring read-only share links.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ── SCREEN 8: FOOTER ───────────────────────────────────────────────── */}
      <footer className="footer" id="contact" aria-label="Footer">
        <div className="wrap">
          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-5">
                <a className="nav__logo" href="#top">
                  <span className="mark" data-mark="stack" aria-hidden="true" />
                  AutoEval
                </a>
                <p className="footer__lede">Handwritten examination evaluation software.</p>
              </div>

              <div className="span-2 footer__col">
                <h4>Workspace</h4>
                <ul>
                  <li><a href="#workspace">Evaluation queue</a></li>
                  <li><a href="#features">Batch controls</a></li>
                  <li><a href="#features">Diagram scoring</a></li>
                </ul>
              </div>

              <div className="span-2 footer__col">
                <h4>Workflow</h4>
                <ul>
                  <li><a href="#workflow">Upload &amp; lock</a></li>
                  <li><a href="#workflow">Approve marks</a></li>
                  <li><a href="#workflow">Folders &amp; export</a></li>
                </ul>
              </div>

              <div className="span-2 footer__col">
                <h4>Company</h4>
                <ul>
                  <li><Link to="/about">About</Link></li>
                  <li><Link to="/contact">Contact</Link></li>
                  <li><a href="#faq">Questions</a></li>
                </ul>
              </div>

              <div className="span-2 footer__col">
                <h4>Account</h4>
                <ul>
                  <li><a href="#admin-login" onClick={focusAdminLogin}>Admin login</a></li>
                  <li><Link to="/reset-password">Reset password</Link></li>
                </ul>
              </div>
            </div>

            <div className="footer__legal">
              <div className="grid" style={{ width: '100%' }}>
                <span className="span-4">&copy; 2026 AutoEval</span>
                <div className="span-2 start-9"><Link to="/privacy">Privacy</Link></div>
                <div className="span-2 start-11"><Link to="/terms">Terms</Link></div>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {typeof document !== 'undefined' &&
        createPortal(
          <nav className="actionbar" aria-label="Quick action">
            <a className="btn btn--primary" href="#admin-login" onClick={focusAdminLogin}>
              Open admin login
            </a>
          </nav>,
          document.body
        )}
    </>
  );
}
