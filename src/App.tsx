import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createFollowup, createLead, createProposal, deleteLead, discover, getBootstrap,
  getFollowups, getLeads, getProposals, getSocialPerformance, getAttributionDashboard,
  health, isLoggedIn, login, logout, register, updateFollowup, updateLead, updateProposal,
  getAutopilot, saveAutopilot, runAutopilotNow
} from './lib/api';
import type {
  Followup, Lead, LeadStatus, Proposal, AutopilotSettings, AutopilotRun,
  RevenueReelInput, PerformanceReport, AttributionDashboard, MsgLang
} from './lib/api';
import './App.css';
import './LoginGlass.css';
import './Dashboard.css';
import dashboardStudioImg from './assets/images/dashboard_studio_visual_1797572123922.jpg';
import Priority from './Priority';
import Growth from './Growth';
import Social from './Social';
import StrategyWorkspace from './StrategyWorkspace';
import PerformanceAnalytics from './PerformanceAnalytics';
import RevenueAttribution from './RevenueAttribution';
import RevenueOS from './RevenueOS';
import Outreach from './Outreach';
import SalesIntelligence from './SalesIntelligence';
import CoFounder from './CoFounder';
import PublicGrowth from './PublicGrowth';
import ErrorBoundary from './ErrorBoundary';
import VoiceAgent from './VoiceAgent';
import BusinessDevelopmentOS from './BusinessDevelopmentOS';

type Tab = 'dashboard' | 'voice' | 'cofounder' | 'strategy' | 'studio' | 'calendar' | 'performance' | 'leads' | 'revenue' | 'revenueos' | 'advisor' | 'bdos' | 'more';
type LeadSubTab = 'crm' | 'discover' | 'outreach' | 'sales_ai' | 'proposals' | 'followups' | 'autopilot';

type Bootstrap = {
  company: string; city: string; services: string[];
  counts: { leads: number; qualified: number; proposals: number; followupsDue: number; won: number; pipelineValue: number };
  activity: { id: string; event: string; at: string; name?: string; leadId?: string }[];
};

const date = (v: string) => v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const inr = (n: number) => `₹${(n || 0).toLocaleString('en-IN')}`;
const statusLabels: Record<LeadStatus, string> = { new: 'New', qualified: 'Qualified', contacted: 'Contacted', proposal: 'Proposal', negotiation: 'Negotiation', won: 'Won', lost: 'Lost' };

const NAV: { id: Tab; icon: string; label: string }[] = [
  { id: 'dashboard', icon: 'overview', label: 'Growth Dashboard' },
  { id: 'voice', icon: 'phone', label: 'Voice AI Calling' },
  { id: 'cofounder', icon: 'spark', label: 'AI Co-Founder' },
  { id: 'strategy', icon: 'compass', label: 'AI Content Strategy' },
  { id: 'studio', icon: 'video', label: 'Reel Studio' },
  { id: 'calendar', icon: 'calendar', label: 'Content Calendar' },
  { id: 'performance', icon: 'chart', label: 'Instagram Performance' },
  { id: 'leads', icon: 'users', label: 'Lead Management' },
  { id: 'bdos', icon: 'compass', label: 'Client Acquisition OS' },
  { id: 'revenue', icon: 'wallet', label: 'Revenue Analytics' },
  { id: 'revenueos', icon: 'spark', label: 'Revenue Autopilot' },
  { id: 'advisor', icon: 'spark', label: 'AI Growth Advisor' }
];

function NavIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
    phone: <><path d="M5 3h4l2 5-2.5 1.8a15 15 0 0 0 5.7 5.7L16 13l5 2v4c0 1.1-.9 2-2 2C10 21 3 14 3 5c0-1.1.9-2 2-2Z" /></>,
    compass: <><circle cx="12" cy="12" r="9" /><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" /></>,
    video: <><rect x="2" y="5" width="14" height="14" rx="2" /><path d="m16 10 6-3v10l-6-3Z" /></>,
    calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></>,
    chart: <><path d="M3 3v18h18" /><path d="m7 14 4-4 4 3 5-6" /></>,
    users: <><path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20" /><circle cx="9.5" cy="7" r="3.5" /><path d="M17 11a3.5 3.5 0 0 0 0-7M21 20v-1.5a4 4 0 0 0-3-3.87" /></>,
    wallet: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z" /><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z" /></>,
    more: <><circle cx="5" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><circle cx="19" cy="12" r="1.5" /></>
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name] || paths.overview}</svg>;
}

const isPublicPath = (p: string) => p === '/start' || p === '/plans';

export default function App() {
  const [path, setPath] = useState(() => (typeof window !== 'undefined' ? window.location.pathname : '/'));
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    // In the Android app there is no server page at /start, so a normal link opens a blank
    // screen. Open the public page inside the app instead of navigating away.
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.('a');
      if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
      let u: URL;
      try { u = new URL(a.href, window.location.href); } catch { return; }
      if (u.origin !== window.location.origin || !isPublicPath(u.pathname)) return;
      e.preventDefault();
      window.history.pushState({}, '', u.pathname);
      setInApp(true); setPath(u.pathname);
    };
    window.addEventListener('popstate', onPop);
    document.addEventListener('click', onClick);
    return () => { window.removeEventListener('popstate', onPop); document.removeEventListener('click', onClick); };
  }, []);

  const goHome = () => { window.history.pushState({}, '', '/'); setInApp(false); setPath('/'); };

  if (isPublicPath(path)) {
    return (
      <ErrorBoundary fullScreen onHome={goHome}>
        {inApp && <button type="button" className="publicBackBtn" onClick={goHome}>← Back to app</button>}
        <PublicGrowth />
      </ErrorBoundary>
    );
  }
  return <ErrorBoundary fullScreen><FounderWorkspace /></ErrorBoundary>;
}

function FounderWorkspace() {
  const [authed, setAuthed] = useState(isLoggedIn());
  const [tab, setTab] = useState<Tab>('dashboard');
  const [leadTab, setLeadTab] = useState<LeadSubTab>('crm');
  const [studioPreset, setStudioPreset] = useState<Partial<RevenueReelInput> | null>(null);
  const [waLang, setWaLang] = useState<MsgLang>('en');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [loginMode, setLoginMode] = useState<'signin' | 'forgot' | 'register'>('signin');
  const [regEmail, setRegEmail] = useState(''); const [regPassword, setRegPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [username, setUsername] = useState('name@shrikantai.in'); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null); const [leads, setLeads] = useState<Lead[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]); const [followups, setFollowups] = useState<Followup[]>([]);
  const [perf, setPerf] = useState<PerformanceReport | null>(null);
  const [attr, setAttr] = useState<AttributionDashboard | null>(null);
  const [apiOk, setApiOk] = useState<boolean | null>(null); const [query, setQuery] = useState(''); const [filter, setFilter] = useState('all');
  const [city, setCity] = useState('Pune, Maharashtra, India'); const [service, setService] = useState('AI Agents & Business Automation');
  const [industry, setIndustry] = useState('Dental clinics, dermatology clinics, healthcare, and local SMEs'); const [found, setFound] = useState<Lead[]>([]);
  const [selectedLead, setSelectedLead] = useState(''); const [proposalService, setProposalService] = useState('');
  const [offer, setOffer] = useState('Free 30-minute enquiry workflow audit and pilot proposal');
  const [proposalText, setProposalText] = useState(''); const [proposalId, setProposalId] = useState('');
  const [followLead, setFollowLead] = useState(''); const [followDate, setFollowDate] = useState(''); const [followNote, setFollowNote] = useState('Send a personalized follow-up');
  const [newLead, setNewLead] = useState({ name: '', website: '', industry: '', location: 'Pune', phone: '', email: '', need: '', sourceUrl: '' });
  const [autopilot, setAutopilot] = useState<AutopilotSettings | null>(null);
  const [autopilotRuns, setAutopilotRuns] = useState<AutopilotRun[]>([]);
  const [autopilotRunning, setAutopilotRunning] = useState(false);
  const [marketsText, setMarketsText] = useState('');

  const refresh = useCallback(async () => {
    const [b, l, p, f, h, a, pf, at] = await Promise.all([
      getBootstrap(), getLeads(), getProposals(), getFollowups(), health(), getAutopilot(),
      getSocialPerformance().catch(() => null), getAttributionDashboard().catch(() => null)
    ]);
    setBootstrap(b); setLeads(l.leads); setProposals(p.proposals); setFollowups(f.followups);
    setApiOk(h.ok); setAutopilot(a.settings); setAutopilotRuns(a.runs); setAutopilotRunning(a.running);
    setMarketsText(a.settings.markets.join('\n'));
    if (pf) setPerf(pf);
    if (at) setAttr(at);
    if (b.services?.length && !b.services.includes(service)) setService(b.services[0]);
    if (b.services?.length && !proposalService) setProposalService(b.services[0]);
  }, [service, proposalService]);

  useEffect(() => {
    if (authed) {
      refresh().catch(e => {
        setError(e.message);
        if (e.message.includes('Session expired')) { logout(); setAuthed(false); }
      });
    }
  }, [authed, refresh]);

  const counts = bootstrap?.counts;
  const filteredLeads = useMemo(
    () => leads.filter(l => (filter === 'all' || l.status === filter) && [l.name, l.industry, l.location, l.need].join(' ').toLowerCase().includes(query.toLowerCase())),
    [leads, filter, query]
  );

  const act = async (fn: () => Promise<unknown>, success: string, reload = true) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(success); if (reload) await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const signIn = async () => {
    setBusy(true); setError('');
    try { await login(username.trim(), password); setAuthed(true); setPassword(''); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const registerAccount = async () => {
    const email = regEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Enter a valid email address.'); return; }
    if (regPassword.length < 8) { setError('Password must be at least 8 characters.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      await register(email, regPassword);
      setUsername(email); setRegEmail(''); setRegPassword(''); setLoginMode('signin'); setNotice('Account created. Please sign in.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const runDiscovery = async () => {
    setBusy(true); setError(''); setNotice(''); setFound([]);
    try {
      const r = await discover({ city, service, industry, count: 50 });
      setFound(r.added);
      setNotice(`${r.added.length} new opportunities saved. Verify evidence before contacting.`);
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const makeProposal = async () => {
    setBusy(true); setError('');
    try {
      const r = await createProposal(selectedLead, proposalService, offer);
      setProposalId(r.proposal.id); setProposalText(r.proposal.content);
      setNotice('Proposal draft created. Review and edit before sending.');
      await refresh();
      setLeadTab('proposals');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const updateAutopilot = async (changes: Partial<AutopilotSettings>) => {
    if (!autopilot) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await saveAutopilot({ ...autopilot, ...changes });
      setAutopilot(r.settings); setMarketsText(r.settings.markets.join('\n'));
      setNotice('Autopilot settings saved.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const executeAutopilot = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await runAutopilotNow();
      setNotice(`Autopilot ${r.run.status}: ${r.run.added} new prospects added across ${r.run.markets.length} markets.`);
      await refresh();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const signOut = () => { logout(); setAuthed(false); setBootstrap(null); setLeads([]); setProposals([]); setFollowups([]); };

  if (!authed) {
    return (
      <div className="loginStage">
        <div className="loginMeshBackdrop" aria-hidden="true">
          <div className="loginMeshOrb loginMeshOrbPrimary" />
          <div className="loginMeshOrb loginMeshOrbSecondary" />
          <div className="loginMeshOrb loginMeshOrbAccent" />
          <div className="loginMeshVignette" />
        </div>

        <main className="loginCenterWrap">
          <div className="loginPerspective">
            <section className="loginCard" aria-label="Workspace sign in">
              <div className="loginCardSheen" aria-hidden="true" />

              <div className="loginGlassHeader">
                <div className="loginLogoMark3D" aria-hidden="true">
                  <svg viewBox="0 0 28 28" fill="none">
                    <defs>
                      <linearGradient id="shrikantMetalStroke" x1="4" y1="3" x2="24" y2="25" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="52%" stopColor="#cbd5e1" />
                        <stop offset="100%" stopColor="#93c5fd" />
                      </linearGradient>
                      <linearGradient id="shrikantMetalCore" x1="8" y1="6" x2="20" y2="22" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.95" />
                        <stop offset="100%" stopColor="#64748b" stopOpacity="0.65" />
                      </linearGradient>
                    </defs>
                    <path d="M6.5 19.2 14 5.5l7.5 13.7" stroke="url(#shrikantMetalStroke)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M9.6 15.6h8.8" stroke="url(#shrikantMetalCore)" strokeWidth="1.9" strokeLinecap="round" />
                    <circle cx="14" cy="21.4" r="1.55" fill="url(#shrikantMetalStroke)" />
                  </svg>
                </div>
                <span className="loginWordmark">ShrikantAI Growth OS</span>
              </div>

              {loginMode === 'signin' ? (
                <>
                  <div className="loginCardHead">
                    <h1>Sign in to workspace</h1>
                    <p>Enter your administrator credentials to manage content, leads, and revenue.</p>
                  </div>

                  {error && <div className="loginAlert error" role="alert">{error}</div>}
                  {notice && <div className="loginAlert" role="status" style={{ background: 'rgba(22, 163, 74, 0.16)', borderColor: 'rgba(74, 222, 128, 0.35)', color: '#bbf7d0' }}>{notice}</div>}

                  <form
                    className="loginFormStack"
                    onSubmit={e => {
                      e.preventDefault();
                      if (!busy && username.trim() && password) signIn();
                    }}
                  >
                    <label className="loginFieldLabel">
                      <span>Email</span>
                      <div className="loginFieldDepth">
                        <input
                          className="loginInput"
                          value={username}
                          onChange={e => setUsername(e.target.value)}
                          autoComplete="username"
                          placeholder="name@shrikantai.in"
                        />
                      </div>
                    </label>

                    <label className="loginFieldLabel">
                      <span>Password</span>
                      <div className="loginFieldDepth loginPasswordWrap">
                        <input
                          className="loginInput"
                          value={password}
                          onChange={e => setPassword(e.target.value)}
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          placeholder="Enter your password"
                        />
                        <button
                          type="button"
                          className="loginPeekBtn"
                          onClick={() => setShowPassword(v => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          title={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? (
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                              <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                              <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                              <line x1="2" y1="2" x2="22" y2="22" />
                            </svg>
                          ) : (
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </label>

                    <button
                      type="submit"
                      className="loginSubmitBtn"
                      disabled={busy || !username.trim() || !password}
                    >
                      <span>{busy ? 'Signing in…' : 'Sign in'}</span>
                      <span className="loginArrow" aria-hidden="true">→</span>
                    </button>
                  </form>

                  <div className="loginLinksRow" style={{ flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="loginTextLink"
                      onClick={() => { setError(''); setLoginMode('forgot'); }}
                    >
                      Forgot password
                    </button>
                    <span className="loginLinkDot" aria-hidden="true">·</span>
                    <button
                      type="button"
                      className="loginTextLink"
                      onClick={() => { setError(''); setNotice(''); setLoginMode('register'); }}
                    >
                      Register
                    </button>
                    <span className="loginLinkDot" aria-hidden="true">·</span>
                    <a className="loginTextLink" href="/start">Request access</a>
                  </div>
                </>
              ) : loginMode === 'register' ? (
                <>
                  <div className="loginCardHead">
                    <h1>Create your account</h1>
                    <p>Register with your email and a password.</p>
                  </div>

                  {error && <div className="loginAlert error" role="alert">{error}</div>}

                  <form
                    className="loginFormStack"
                    onSubmit={e => {
                      e.preventDefault();
                      if (!busy && regEmail.trim() && regPassword) registerAccount();
                    }}
                  >
                    <label className="loginFieldLabel">
                      <span>Email</span>
                      <div className="loginFieldDepth">
                        <input
                          className="loginInput"
                          value={regEmail}
                          onChange={e => setRegEmail(e.target.value)}
                          type="email"
                          autoComplete="email"
                          placeholder="name@shrikantai.in"
                        />
                      </div>
                    </label>

                    <label className="loginFieldLabel">
                      <span>Password</span>
                      <div className="loginFieldDepth loginPasswordWrap">
                        <input
                          className="loginInput"
                          value={regPassword}
                          onChange={e => setRegPassword(e.target.value)}
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder="At least 8 characters"
                        />
                        <button
                          type="button"
                          className="loginPeekBtn"
                          onClick={() => setShowPassword(v => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          title={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? (
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
                              <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
                              <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
                              <line x1="2" y1="2" x2="22" y2="22" />
                            </svg>
                          ) : (
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                          )}
                        </button>
                      </div>
                    </label>

                    <button
                      type="submit"
                      className="loginSubmitBtn"
                      disabled={busy || !regEmail.trim() || !regPassword}
                    >
                      <span>{busy ? 'Creating account…' : 'Create account'}</span>
                      <span className="loginArrow" aria-hidden="true">→</span>
                    </button>
                  </form>

                  <div className="loginLinksRow">
                    <button
                      type="button"
                      className="loginTextLink"
                      onClick={() => { setError(''); setNotice(''); setLoginMode('signin'); }}
                    >
                      Already have an account? Sign in
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="loginCardHead">
                    <h1>Reset administrator credentials</h1>
                    <p>Workspace credentials are secured with server-side scrypt hashing.</p>
                  </div>
                  <div className="loginRecoveryBox">
                    <p>Update <code>ADMIN_USER</code> and <code>ADMIN_HASH</code> in your deployment environment configuration and restart the server, or request credential assistance from your account owner.</p>
                  </div>
                  <button type="button" className="loginSubmitBtn" onClick={() => setLoginMode('signin')}>
                    <span>Back to sign in</span>
                  </button>
                </>
              )}
            </section>
          </div>
        </main>
      </div>
    );
  }

  const pageTitle = NAV.find(n => n.id === tab)?.label || 'Workspace Tools';
  const totalReels = attr?.summary.totalReels ?? perf?.summary.totalReels ?? 0;
  const totalDmWa = (perf?.summary.dmEnquiries ?? 0) + (perf?.summary.whatsappLeads ?? 0);
  const totalDemos = attr?.summary.totalDemos ?? perf?.summary.demoBookings ?? 0;
  const totalWon = attr?.summary.totalWon ?? counts?.won ?? 0;
  const funnelMax = Math.max(1, totalReels, counts?.leads ?? 0, totalDmWa, counts?.qualified ?? 0, totalDemos, totalWon);

  const funnelStages = [
    { label: 'Reels Created', count: totalReels, alt: false },
    { label: 'DM & WhatsApp Enquiries', count: totalDmWa, alt: false },
    { label: 'CRM Leads Captured', count: counts?.leads ?? 0, alt: false },
    { label: 'Qualified Opportunities', count: counts?.qualified ?? 0, alt: true },
    { label: 'Demos Booked', count: totalDemos, alt: true },
    { label: 'Clients Won', count: totalWon, alt: true }
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sideBrand">
          <img className="brandMarkImage" src="/shrikantai-growth-symbol.png" alt="ShrikantAI" />
          <div><b>ShrikantAI</b><small>Growth OS · Pune</small></div>
        </div>
        <nav aria-label="Workspace navigation">
          {NAV.map(n => (
            <button key={n.id} className={tab === n.id ? 'active' : ''} onClick={() => setTab(n.id)}>
              <span className="navIcon"><NavIcon name={n.icon} /></span>
              <span>{n.label}</span>
              {n.id === 'leads' && counts?.followupsDue ? <span className="navDueCount">{counts.followupsDue}</span> : null}
            </button>
          ))}
        </nav>
        <div className="sideBottom">
          <a className="logout" style={{ textDecoration: 'none' }} href="/start" target="_blank" rel="noreferrer">Public enquiry page ↗</a>
          <button className="logout" onClick={signOut}>Sign out</button>
          <small>{apiOk === false ? 'Reconnecting to server…' : 'ShrikantAI Innovations Pune'}</small>
        </div>
      </aside>

      <div className="mainWrap">
        <header className="topbar">
          <div className="topbarLeft">
            <span className="breadcrumbRoot">Workspace</span>
            <span className="breadcrumbSep" aria-hidden="true">/</span>
            <h1 className="topbarTitle">{pageTitle}</h1>
          </div>
          <div className="topActions">
            <span className="today">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</span>
            <button className="primary" onClick={() => setTab(tab === 'studio' ? 'strategy' : 'studio')}>
              {tab === 'studio' ? 'AI Strategy' : 'New Reel'}
            </button>
            <div className="avatar" title="Workspace Administrator">S</div>
          </div>
        </header>

        <main className="main">
          <ErrorBoundary resetKey={`${tab}:${leadTab}`} onHome={() => setTab('dashboard')}>
          {error && <div className="alert error">{error}<button onClick={() => setError('')} aria-label="Dismiss error">×</button></div>}
          {notice && <div className="alert success">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notice">×</button></div>}

          {tab === 'dashboard' && <>
            <section className="dashHeroSplit">
              <div className="dashHeroCopy">
                <span className="dashHeroKicker">Pune Customer Acquisition Engine</span>
                <h2>Content to WhatsApp to closed revenue.</h2>
                <p>Plan high-intent Instagram Reels for dental, dermatology, healthcare, and local SMB buyers, convert DM replies into CRM deals, and track collected revenue.</p>
                <div className="welcomeActions">
                  <button className="primary" onClick={() => setTab('strategy')}>Plan AI Content Strategy</button>
                  <button className="secondary" onClick={() => setTab('studio')}>Open Reel Studio</button>
                </div>
              </div>
              <div className="dashHeroMedia">
                {!heroImgFailed && (
                  <img
                    src={dashboardStudioImg}
                    alt="ShrikantAI Pune consultancy studio"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                  />
                )}
                <div className="dashHeroScrim">
                  <strong>{totalReels} Reels · {counts?.leads ?? 0} CRM Prospects</strong>
                  <span>{inr(counts?.pipelineValue ?? 0)} active pipeline value</span>
                </div>
              </div>
            </section>

            <section className="ledgerStrip" aria-label="Key growth metrics">
              <div className="ledgerCell">
                <span>Revenue Reels</span>
                <strong>{totalReels}</strong>
                <small>Active strategy assets</small>
              </div>
              <div className="ledgerCell">
                <span>CRM Prospects</span>
                <strong>{counts?.leads ?? 0}</strong>
                <small>{counts?.qualified ?? 0} qualified · {counts?.followupsDue ?? 0} due</small>
              </div>
              <div className="ledgerCell">
                <span>Demos Booked</span>
                <strong>{totalDemos}</strong>
                <small>{totalDmWa} DM & WhatsApp leads</small>
              </div>
              <div className="ledgerCell">
                <span>Attributed Revenue</span>
                <strong>{inr(attr?.summary.collectedRevenue ?? 0)}</strong>
                <small>{totalWon} closed clients</small>
              </div>
            </section>

            <div className="dashMidGrid">
              <section className="panel">
                <div className="panelHead">
                  <div>
                    <span className="eyebrow">Acquisition funnel</span>
                    <h3>Content-to-Revenue Progression</h3>
                  </div>
                  <button className="textButton" onClick={() => setTab('revenue')}>Full ledger →</button>
                </div>
                <div className="funnelList">
                  {funnelStages.map(stage => {
                    const ratio = Math.max(0.04, Math.min(1, stage.count / funnelMax));
                    return (
                      <div className="funnelRow" key={stage.label}>
                        <div className="funnelTop">
                          <span>{stage.label}</span>
                          <strong>{stage.count}</strong>
                        </div>
                        <div className="funnelTrack">
                          <div className={`funnelFill ${stage.alt ? 'alt' : ''}`} style={{ transform: `scaleX(${stage.count > 0 ? ratio : 0})` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {perf?.optimizationRecommendations?.[0] && (
                  <p className="muted" style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
                    <strong>Strategy note:</strong> {perf.optimizationRecommendations[0]}
                  </p>
                )}
              </section>

              <Priority />
            </div>

            <section className="workflowGrid" aria-label="Primary workflows">
              <button className="workflowCell" onClick={() => setTab('strategy')}>
                <span className="actionIcon"><NavIcon name="compass" /></span>
                <span>
                  <b>01. Buyer & Content Strategy</b>
                  <small>Diagnose Dental, Dermatology, Healthcare or SMB pain points across 10 creative frameworks.</small>
                </span>
              </button>
              <button className="workflowCell" onClick={() => setTab('studio')}>
                <span className="actionIcon"><NavIcon name="video" /></span>
                <span>
                  <b>02. Commercial 9:16 Reel Studio</b>
                  <small>5 distinct visual styles with Devanagari and English typography and WhatsApp/CRM UI mockups.</small>
                </span>
              </button>
              <button className="workflowCell" onClick={() => { setTab('leads'); setLeadTab('outreach'); }}>
                <span className="actionIcon"><NavIcon name="users" /></span>
                <span>
                  <b>03. Lead Pipeline & WhatsApp Queue</b>
                  <small>{counts?.followupsDue ?? 0} follow-ups due · Convert DMs and verified local businesses into demos.</small>
                </span>
              </button>
              <button className="workflowCell" onClick={() => setTab('revenue')}>
                <span className="actionIcon"><NavIcon name="wallet" /></span>
                <span>
                  <b>04. Revenue Attribution & Retainers</b>
                  <small>Log Reel-to-sale deals, payment receipts, and recurring monthly care plans.</small>
                </span>
              </button>
            </section>
          </>}

          {tab === 'voice' && <VoiceAgent />}

          {tab === 'strategy' && (
            <StrategyWorkspace onSendToStudio={(preset) => {
              setStudioPreset(preset);
              setTab('studio');
            }} />
          )}

          {tab === 'cofounder' && <CoFounder />}

          {tab === 'studio' && <Social mode="studio" preset={studioPreset} />}
          {tab === 'calendar' && <Social mode="calendar" />}
          {tab === 'performance' && <PerformanceAnalytics />}

          {tab === 'leads' && <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div className="subTabs">
                <button className={leadTab === 'crm' ? 'active' : ''} onClick={() => setLeadTab('crm')}>CRM Pipeline ({leads.length})</button>
                <button className={leadTab === 'discover' ? 'active' : ''} onClick={() => setLeadTab('discover')}>Opportunity Hunter</button>
                <button className={leadTab === 'outreach' ? 'active' : ''} onClick={() => setLeadTab('outreach')}>WhatsApp Outreach</button>
                <button className={leadTab === 'sales_ai' ? 'active' : ''} onClick={() => setLeadTab('sales_ai')}>Sales Intelligence</button>
                <button className={leadTab === 'proposals' ? 'active' : ''} onClick={() => setLeadTab('proposals')}>Proposals ({proposals.length})</button>
                <button className={leadTab === 'followups' ? 'active' : ''} onClick={() => setLeadTab('followups')}>Follow-ups ({followups.filter(f => !f.done).length})</button>
                <button className={leadTab === 'autopilot' ? 'active' : ''} onClick={() => setLeadTab('autopilot')}>Autopilot</button>
              </div>
            </div>

            {leadTab === 'crm' && <>
              <div className="toolbar">
                <div className="searchBox"><span>⌕</span><input placeholder="Search business, industry or need…" value={query} onChange={e => setQuery(e.target.value)} /></div>
                <select value={filter} onChange={e => setFilter(e.target.value)}>
                  <option value="all">All statuses</option>
                  {Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <section className="panel">
                <div className="panelHead">
                  <div>
                    <h3>{filteredLeads.length} prospects in CRM</h3>
                    <span className="metaInline">Sorted by updated activity</span>
                  </div>
                  <button className="secondary" onClick={() => setLeadTab('discover')}>Discover Leads</button>
                </div>
                {filteredLeads.length ? filteredLeads.map(l => (
                  <LeadRow
                    key={l.id}
                    lead={l}
                    onStatus={s => act(() => updateLead(l.id, { status: s }), 'Status updated')}
                    onOpen={() => { setSelectedLead(l.id); setProposalService(bootstrap?.services?.[0] || 'AI Automation'); setLeadTab('proposals'); }}
                    onDelete={() => { if (window.confirm(`Delete ${l.name}? Its follow-ups are removed too.`)) act(() => deleteLead(l.id), 'Lead deleted'); }}
                  />
                )) : <Empty title="No leads yet" text="Capture an Instagram or WhatsApp enquiry from Revenue Analytics or run Opportunity Hunter." />}
              </section>
              <section className="panel formPanel">
                <h3>Add Business Prospect Manually</h3>
                <div className="formGrid">
                  <label>Business name *<input value={newLead.name} onChange={e => setNewLead({ ...newLead, name: e.target.value })} /></label>
                  <label>Phone / WhatsApp<input value={newLead.phone} onChange={e => setNewLead({ ...newLead, phone: e.target.value })} placeholder="+91" /></label>
                  <label>Industry<input value={newLead.industry} onChange={e => setNewLead({ ...newLead, industry: e.target.value })} /></label>
                  <label>Location<input value={newLead.location} onChange={e => setNewLead({ ...newLead, location: e.target.value })} /></label>
                  <label>Website<input value={newLead.website} onChange={e => setNewLead({ ...newLead, website: e.target.value })} /></label>
                  <label>Email<input value={newLead.email} onChange={e => setNewLead({ ...newLead, email: e.target.value })} /></label>
                  <label className="span2">Potential need / notes<textarea value={newLead.need} onChange={e => setNewLead({ ...newLead, need: e.target.value })} /></label>
                </div>
                <button className="primary" disabled={busy || !newLead.name.trim()} onClick={() => act(async () => { await createLead(newLead); setNewLead({ name: '', website: '', industry: '', location: 'Pune', phone: '', email: '', need: '', sourceUrl: '' }); }, 'Prospect added to CRM')}>
                  Save Prospect
                </button>
              </section>
            </>}

            {leadTab === 'discover' && <>
              <section className="panel formPanel">
                <h3>Opportunity Hunter</h3>
                <p className="muted">Finds live businesses from OpenStreetMap or configured SerpApi and saves verified listings to your CRM.</p>
                <div className="formGrid">
                  <label>Target geography<input value={city} onChange={e => setCity(e.target.value)} placeholder="Pune, Maharashtra" /></label>
                  <label>Service to sell<select value={service} onChange={e => setService(e.target.value)}>{(bootstrap?.services || [service]).map(s => <option key={s}>{s}</option>)}</select></label>
                  <label className="span2">Target industries<input value={industry} onChange={e => setIndustry(e.target.value)} /></label>
                </div>
                <button className="primary" onClick={runDiscovery} disabled={busy || !city || !service}>{busy ? 'Verifying listings…' : 'Find Businesses'}</button>
              </section>
              {found.length > 0 && (
                <section className="panel">
                  <div className="panelHead"><h3>New opportunities saved</h3><span className="metaInline">{found.length} added</span></div>
                  {found.map(l => <LeadRow key={l.id} lead={l} onStatus={s => act(() => updateLead(l.id, { status: s }), 'Status updated')} onOpen={() => { setSelectedLead(l.id); setLeadTab('proposals'); }} />)}
                </section>
              )}
            </>}

            {leadTab === 'outreach' && <Outreach lang={waLang} setLang={setWaLang} onChanged={() => { void refresh(); }} />}
            {leadTab === 'sales_ai' && <SalesIntelligence />}

            {leadTab === 'proposals' && <>
              <section className="panel formPanel">
                <h3>Build Tailored Proposal Draft</h3>
                <div className="formGrid">
                  <label>Prospect<select value={selectedLead} onChange={e => setSelectedLead(e.target.value)}><option value="">Select a lead</option>{leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
                  <label>Service<select value={proposalService} onChange={e => setProposalService(e.target.value)}>{(bootstrap?.services || []).map(s => <option key={s}>{s}</option>)}</select></label>
                  <label className="span2">Introductory offer<input value={offer} onChange={e => setOffer(e.target.value)} /></label>
                </div>
                <button className="primary" disabled={busy || !selectedLead || !proposalService} onClick={makeProposal}>{busy ? 'Drafting proposal…' : 'Create Proposal Draft'}</button>
              </section>
              {proposalText && (
                <section className="panel">
                  <div className="panelHead"><h3>Latest proposal draft</h3><button className="textButton" onClick={() => navigator.clipboard.writeText(proposalText)}>Copy text</button></div>
                  <textarea className="proposalEditor" value={proposalText} onChange={e => setProposalText(e.target.value)} />
                  <div className="inlineActions">
                    <button className="secondary" onClick={() => act(() => updateProposal(proposalId, { content: proposalText }), 'Proposal draft saved', false)}>Save edits</button>
                    <button className="primary" onClick={() => act(() => updateProposal(proposalId, { content: proposalText, status: 'approved' }), 'Marked approved.', false)}>Approve draft</button>
                  </div>
                </section>
              )}
              <section className="panel">
                <div className="panelHead"><h3>Saved Proposals</h3><span className="metaInline">{proposals.length} drafts</span></div>
                {proposals.length ? proposals.map(p => (
                  <div className="proposalRow" key={p.id}>
                    <div className="proposalGlyph">P</div>
                    <div className="grow"><b>{p.leadName}</b><small>{p.service} · {date(p.createdAt)}</small></div>
                    <span className={`statusText ${p.status}`}>{p.status}</span>
                    <button className="textButton" onClick={() => { setProposalId(p.id); setProposalText(p.content); }}>Open</button>
                  </div>
                )) : <Empty title="No proposals created" text="Generate your first personalized proposal above." />}
              </section>
            </>}

            {leadTab === 'followups' && <>
              <section className="panel formPanel">
                <h3>Schedule Follow-Up Reminder</h3>
                <div className="formGrid">
                  <label>Prospect<select value={followLead} onChange={e => setFollowLead(e.target.value)}><option value="">Select a lead</option>{leads.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
                  <label>Due date & time<input type="datetime-local" value={followDate} onChange={e => setFollowDate(e.target.value)} /></label>
                  <label className="span2">Next action<input value={followNote} onChange={e => setFollowNote(e.target.value)} /></label>
                </div>
                <button className="primary" disabled={busy || !followLead || !followDate} onClick={() => act(() => createFollowup(followLead, new Date(followDate).toISOString(), followNote), 'Follow-up scheduled')}>Schedule Reminder</button>
              </section>
              <section className="panel">
                <div className="panelHead"><h3>Follow-up queue</h3><span className="metaInline">{followups.filter(f => !f.done).length} open</span></div>
                {followups.length ? followups.map(f => (
                  <div className={`followRow ${f.done ? 'completed' : ''}`} key={f.id}>
                    <button className="checkCircle" onClick={() => act(() => updateFollowup(f.id, !f.done), f.done ? 'Reopened' : 'Completed')}>{f.done ? '✓' : ''}</button>
                    <div className="grow"><b>{f.leadName}</b><small>{f.note}</small></div>
                    <time className="metaInline">{new Date(f.dueAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                    <span className={`statusText ${f.done ? 'won' : new Date(f.dueAt) < new Date() ? 'lost' : ''}`}>{f.done ? 'Done' : new Date(f.dueAt) < new Date() ? 'Overdue' : 'Upcoming'}</span>
                  </div>
                )) : <Empty title="No follow-ups scheduled" text="Add a reminder so promising prospects never go cold." />}
              </section>
            </>}

            {leadTab === 'autopilot' && autopilot && <>
              <section className="panel formPanel">
                <div className="panelHead">
                  <div><h3>Daily Discovery Autopilot</h3><p className="muted">Runs research only; never sends automated messages.</p></div>
                  <label className="toggleLabel"><input type="checkbox" checked={autopilot.enabled} onChange={e => updateAutopilot({ enabled: e.target.checked })} /> Enable daily scan</label>
                </div>
                <div className="formGrid">
                  <label>Run time (IST)<input type="time" value={autopilot.runAt} onChange={e => setAutopilot({ ...autopilot, runAt: e.target.value })} /></label>
                  <label>Markets per run<select value={autopilot.dailyTargets} onChange={e => setAutopilot({ ...autopilot, dailyTargets: Number(e.target.value) })}><option value={1}>1</option><option value={2}>2</option><option value={3}>3</option><option value={4}>4</option><option value={5}>5</option></select></label>
                  <label>Service<select value={autopilot.service} onChange={e => setAutopilot({ ...autopilot, service: e.target.value })}>{(bootstrap?.services || [autopilot.service]).map(s => <option key={s}>{s}</option>)}</select></label>
                  <label>Industries<input value={autopilot.industry} onChange={e => setAutopilot({ ...autopilot, industry: e.target.value })} /></label>
                  <label className="span2">Markets (one per line)<textarea rows={4} value={marketsText} onChange={e => setMarketsText(e.target.value)} /></label>
                </div>
                <div className="inlineActions">
                  <button className="secondary" disabled={busy} onClick={() => updateAutopilot({ runAt: autopilot.runAt, dailyTargets: autopilot.dailyTargets, service: autopilot.service, industry: autopilot.industry, markets: marketsText.split('\n').map(x => x.trim()).filter(Boolean) })}>Save Settings</button>
                  <button className="primary" disabled={busy || autopilotRunning} onClick={executeAutopilot}>{autopilotRunning ? 'Running…' : 'Run Autopilot Now'}</button>
                </div>
              </section>
              <section className="panel">
                <h3>Recent Runs</h3>
                {autopilotRuns.length ? autopilotRuns.map(run => (
                  <div className="autopilotRunRow" key={run.id}>
                    <div className="grow"><b>{new Date(run.startedAt).toLocaleString('en-IN')}</b><small>{run.report || `${run.added} leads added`}</small></div>
                    <span className={`statusText ${run.status === 'failed' ? 'lost' : 'won'}`}>{run.status}</span>
                  </div>
                )) : <p className="muted">No autopilot runs yet.</p>}
              </section>
            </>}
          </>}

          {tab === 'revenue' && <RevenueAttribution />}
          {tab === 'revenueos' && <RevenueOS />}
          {tab === 'advisor' && <Growth />}
          {tab === 'bdos' && <BusinessDevelopmentOS />}

          {tab === 'more' && (
            <section className="morePage">
              <h3>All Workspace Modules</h3>
              <div className="workflowGrid" style={{ marginTop: 12 }}>
                {NAV.map(item => (
                  <button key={item.id} className="workflowCell" onClick={() => setTab(item.id)}>
                    <span className="actionIcon"><NavIcon name={item.icon} /></span>
                    <span><b>{item.label}</b><small>Open module</small></span>
                  </button>
                ))}
              </div>
              <div className="inlineActions">
                <button className="secondary" onClick={signOut}>Sign out</button>
              </div>
            </section>
          )}
        </ErrorBoundary>
        </main>
      </div>

      <nav className="mobileNav" aria-label="Mobile navigation">
        {([
          { id: 'dashboard', icon: 'overview', label: 'Dashboard' },
          { id: 'cofounder', icon: 'spark', label: 'Co-Founder' },
          { id: 'studio', icon: 'video', label: 'Studio' },
          { id: 'leads', icon: 'users', label: 'Leads' },
          { id: 'more', icon: 'more', label: 'More' }
        ] as { id: Tab; icon: string; label: string }[]).map(item => (
          <button
            key={item.id}
            className={`mobileNavItem ${tab === item.id ? 'active' : ''}`}
            aria-current={tab === item.id ? 'page' : undefined}
            onClick={() => setTab(item.id)}
          >
            <span className="mobileNavIcon"><NavIcon name={item.icon} /></span>
            <small>{item.label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}

function Empty({ title, text }: { title: string; text: string }) {
  return <div className="empty"><b>{title}</b><p>{text}</p></div>;
}

function LeadRow({ lead, onStatus, onOpen, onDelete }: { lead: Lead; onStatus: (s: LeadStatus) => void; onOpen: () => void; onDelete?: () => void }) {
  const phone = (lead.phone || '').replace(/\D/g, '');
  const waNumber = phone.length === 10 ? `91${phone}` : phone;
  const subject = `A business growth idea for ${lead.name}`;
  const details = [lead.industry ? `Industry: ${lead.industry}` : '', lead.need ? `Potential requirement: ${lead.need}` : ''].filter(Boolean).join('\n');
  const emailBody = `Hello ${lead.name} team,\n\nGreetings from ShrikantAI Innovations Pune.\n\n${details ? `${details}\n\n` : ''}Would you be available for a brief 20-minute workflow discussion?\n\nRegards,\nShrikantAI Innovations`;
  const whatsappBody = `Hello ${lead.name} team! Greetings from ShrikantAI Innovations Pune.\n\n${details ? `${details}\n\n` : ''}Would you be open to a quick discussion on automating enquiries and follow-ups?`;

  return (
    <div className="leadRow">
      <div className="leadAvatar">{lead.name.slice(0, 1).toUpperCase()}</div>
      <div className="leadMain">
        <div className="leadTitle">
          <b>{lead.name}</b>
          <span className="metaInline">· {lead.fitScore}% fit{lead.verifiedAt ? ' · Verified website' : ''}{lead.ctaUsed ? ` · Reel CTA ${lead.ctaUsed}` : ''}</span>
        </div>
        <small>{[lead.industry, lead.location].filter(Boolean).join(' · ') || 'Business prospect'}</small>
        <p>{lead.need || lead.evidence || 'No need or evidence added yet.'}</p>
        <div className="leadLinks">
          {lead.website && <a href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer">Website ↗</a>}
          {lead.sourceUrl && <a href={lead.sourceUrl} target="_blank" rel="noreferrer">Evidence ↗</a>}
          {lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>}
          {lead.phone && <span className="mono">{lead.phone}</span>}
        </div>
        <div className="leadContactActions">
          <a className={`contactButton emailContact ${!lead.email ? 'disabled' : ''}`} href={lead.email ? `mailto:${lead.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}` : undefined}>Email</a>
          <a className={`contactButton whatsappContact ${!waNumber ? 'disabled' : ''}`} href={waNumber ? `https://wa.me/${waNumber}?text=${encodeURIComponent(whatsappBody)}` : undefined} target="_blank" rel="noreferrer">WhatsApp</a>
        </div>
      </div>
      <div className="leadActions">
        <select value={lead.status} onChange={e => onStatus(e.target.value as LeadStatus)}>
          {Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="textButton" onClick={onOpen}>Proposal</button>
        {onDelete && <button className="dangerText" onClick={onDelete}>Delete</button>}
      </div>
    </div>
  );
}