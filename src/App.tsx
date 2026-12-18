import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createFollowup, createLead, createProposal, deleteLead, discover, getBootstrap,
  getFollowups, getLeads, getProposals, getSocialPerformance, getAttributionDashboard,
  health, isLoggedIn, login, logout, updateFollowup, updateLead, updateProposal,
  getAutopilot, saveAutopilot, runAutopilotNow
} from './lib/api';
import type {
  Followup, Lead, LeadStatus, Proposal, AutopilotSettings, AutopilotRun,
  RevenueReelInput, PerformanceReport, AttributionDashboard, MsgLang
} from './lib/api';
import './App.css';
import Priority from './Priority';
import Growth from './Growth';
import Social from './Social';
import StrategyWorkspace from './StrategyWorkspace';
import PerformanceAnalytics from './PerformanceAnalytics';
import RevenueAttribution from './RevenueAttribution';
import RevenueOS from './RevenueOS';
import Outreach from './Outreach';
import SalesIntelligence from './SalesIntelligence';
import PublicGrowth from './PublicGrowth';

type Tab = 'dashboard' | 'strategy' | 'studio' | 'calendar' | 'performance' | 'leads' | 'revenue' | 'revenueos' | 'advisor' | 'more';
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
  { id: 'strategy', icon: 'compass', label: 'AI Content Strategy' },
  { id: 'studio', icon: 'video', label: 'Reel Studio' },
  { id: 'calendar', icon: 'calendar', label: 'Content Calendar' },
  { id: 'performance', icon: 'chart', label: 'Instagram Performance' },
  { id: 'leads', icon: 'users', label: 'Lead Management' },
  { id: 'revenue', icon: 'wallet', label: 'Revenue Analytics' },
  { id: 'revenueos', icon: 'spark', label: 'Revenue Autopilot' },
  { id: 'advisor', icon: 'spark', label: 'AI Growth Advisor' }
];

function NavIcon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></>,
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

export default function App() {
  if (typeof window !== 'undefined' && (window.location.pathname === '/start' || window.location.pathname === '/plans')) {
    return <PublicGrowth />;
  }
  return <FounderWorkspace />;
}

function FounderWorkspace() {
  const [authed, setAuthed] = useState(isLoggedIn());
  const [tab, setTab] = useState<Tab>('dashboard');
  const [leadTab, setLeadTab] = useState<LeadSubTab>('crm');
  const [studioPreset, setStudioPreset] = useState<Partial<RevenueReelInput> | null>(null);
  const [waLang, setWaLang] = useState<MsgLang>('en');

  const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  const [regEmail, setRegEmail] = useState(''); const [regPassword, setRegPassword] = useState('');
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

  const switchAuthView = (view: 'login' | 'register') => { setError(''); setNotice(''); setAuthView(view); };

  const registerAccount = async () => {
    const email = regEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Enter a valid email address.'); return; }
    if (regPassword.length < 8) { setError('Password must be at least 8 characters.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
      const response = await fetch(`${base}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: regPassword })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Registration failed (${response.status})`);
      setRegEmail(''); setRegPassword(''); setAuthView('login'); setNotice('Account created. Please sign in.');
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
      <div className="loginShell">
        <div className="loginVisual">
          <img className="loginBrandLogo" src="/shrikantai-growth-os-logo.png" alt="ShrikantAI Growth OS" />
          <h1>Turn content & enquiries<br /><em>into measurable revenue.</em></h1>
          <p>AI content strategy, commercial Reel production, WhatsApp customer acquisition, CRM pipeline, and revenue attribution for ShrikantAI Innovations Pune.</p>
          <div className="loginFoot">SHRIKANTAI INNOVATIONS · PUNE, INDIA</div>
        </div>
        <div className="loginPanel">
          {authView === 'login' ? (
          <div className="loginCard">
            <img className="loginCardLogo" src="/shrikantai-growth-symbol.png" alt="ShrikantAI" />
            <h2>Welcome back</h2>
            <p>Sign in to your ShrikantAI Business Growth workspace.</p>
            {error && <div className="alert error">{error}</div>}
            {notice && <div className="alert success">{notice}</div>}
            <label>Username<input value={username} onChange={e => setUsername(e.target.value)} autoComplete="username" placeholder="Admin username" /></label>
            <label>Password<input value={password} onChange={e => setPassword(e.target.value)} type="password" autoComplete="current-password" placeholder="Your password" onKeyDown={e => e.key === 'Enter' && signIn()} /></label>
            <button className="primary wide" disabled={busy || !username || !password} onClick={signIn}>{busy ? 'Signing in…' : 'Enter workspace'} <span>↗</span></button>
            <small>Don't have an account? <a href="#register" style={{ color: '#1f4fd8', fontWeight: 600, textDecoration: 'none' }} onClick={e => { e.preventDefault(); switchAuthView('register'); }}>Register</a></small>
            <small>Access is restricted to authorized workspace administrators.</small>
          </div>
          ) : (
          <div className="loginCard">
            <img className="loginCardLogo" src="/shrikantai-growth-symbol.png" alt="ShrikantAI" />
            <h2>Create your account</h2>
            <p>Register with your email and a password.</p>
            {error && <div className="alert error">{error}</div>}
            <label>Email<input value={regEmail} onChange={e => setRegEmail(e.target.value)} type="email" autoComplete="email" placeholder="you@example.com" /></label>
            <label>Password<input value={regPassword} onChange={e => setRegPassword(e.target.value)} type="password" autoComplete="new-password" placeholder="At least 8 characters" onKeyDown={e => e.key === 'Enter' && registerAccount()} /></label>
            <button className="primary wide" disabled={busy || !regEmail || !regPassword} onClick={registerAccount}>{busy ? 'Creating account…' : 'Register'} <span>↗</span></button>
            <small>Already have an account? <a href="#login" style={{ color: '#1f4fd8', fontWeight: 600, textDecoration: 'none' }} onClick={e => { e.preventDefault(); switchAuthView('login'); }}>Sign in</a></small>
          </div>
          )}
        </div>
      </div>
    );
  }

  const pageTitle = NAV.find(n => n.id === tab)?.label || 'More Tools';

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sideBrand">
          <img className="brandMarkImage" src="/shrikantai-growth-symbol.png" alt="ShrikantAI" />
          <div><b>ShrikantAI</b><small>GROWTH OS · PUNE</small></div>
        </div>
        <nav aria-label="Workspace navigation">
          {NAV.map(n => (
            <button key={n.id} className={tab === n.id ? 'active' : ''} onClick={() => setTab(n.id)}>
              <span className="navIcon"><NavIcon name={n.icon} /></span>
              {n.label}
              {n.id === 'leads' && counts?.followupsDue ? <i>{counts.followupsDue}</i> : null}
            </button>
          ))}
        </nav>
        <div className="sideBottom">
          <a className="logout" style={{ textDecoration: 'none' }} href="/start" target="_blank" rel="noreferrer">↗ Public enquiry page</a>
          <button className="logout" onClick={signOut}>↪ Sign out</button>
          <small>{apiOk === false ? 'Reconnecting to server…' : 'ShrikantAI Innovations Pune'}</small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div><h1>{pageTitle}</h1></div>
          <div className="topActions">
            <div className="today">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</div>
            <div className="avatar">S</div>
          </div>
        </header>

        {error && <div className="alert error">{error}<button onClick={() => setError('')}>×</button></div>}
        {notice && <div className="alert success">{notice}<button onClick={() => setNotice('')}>×</button></div>}

        {tab === 'dashboard' && <>
          <section className="simpleWelcome">
            <div>
              <h2>Content → Acquisition<br /><em>→ Measurable Revenue.</em></h2>
              <p>Plan high-intent Instagram Reels for Pune clinics and SMBs, convert DM & WhatsApp replies into CRM deals, and track collected revenue.</p>
              <div className="welcomeActions">
                <button className="primary" onClick={() => setTab('strategy')}>Plan AI Content Strategy ↗</button>
                <button className="secondary" onClick={() => setTab('studio')}>Open Reel Studio →</button>
              </div>
            </div>
          </section>

          <div className="simpleStats">
            <div><strong>{attr?.summary.totalReels ?? perf?.summary.totalReels ?? 0}</strong><span>Revenue Reels</span></div>
            <div><strong>{counts?.leads ?? 0}</strong><span>CRM Leads ({counts?.qualified ?? 0} qualified)</span></div>
            <div><strong>{attr?.summary.totalDemos ?? 0}</strong><span>Demos Booked</span></div>
            <div><strong>{inr(attr?.summary.collectedRevenue ?? 0)}</strong><span>Attributed Revenue</span></div>
          </div>

          {perf?.optimizationRecommendations?.length ? (
            <section className="panel">
              <div className="panelHead">
                <h3>Active Strategy Insights</h3>
                <button className="textButton" onClick={() => setTab('performance')}>View Performance →</button>
              </div>
              <p className="muted" style={{ marginTop: 4 }}>{perf.optimizationRecommendations[0]}</p>
            </section>
          ) : null}

          <Priority />

          <section className="panel simpleNext">
            <h3>Recommended Next Actions</h3>
            <button className="simpleAction" onClick={() => setTab('strategy')}>
              <span className="actionIcon"><NavIcon name="compass" /></span>
              <span><b>Analyze Buyer & Content Strategy</b><small>Pick Dental, Dermatology, Healthcare or SMB angle across 10 frameworks</small></span>
              <strong>→</strong>
            </button>
            <button className="simpleAction" onClick={() => setTab('studio')}>
              <span className="actionIcon"><NavIcon name="video" /></span>
              <span><b>Produce Commercial 9:16 Reel</b><small>5 creative styles · Devanagari & English · WhatsApp/CRM mockups</small></span>
              <strong>→</strong>
            </button>
            <button className="simpleAction" onClick={() => { setTab('leads'); setLeadTab('outreach'); }}>
              <span className="actionIcon"><NavIcon name="users" /></span>
              <span><b>Work Lead Pipeline & WhatsApp Queue</b><small>{counts?.followupsDue ?? 0} follow-ups due · Convert DMs & local businesses</small></span>
              <strong>→</strong>
            </button>
            <button className="simpleAction" onClick={() => setTab('revenue')}>
              <span className="actionIcon"><NavIcon name="wallet" /></span>
              <span><b>Track Revenue Attribution & Retainers</b><small>Log Reel-to-sale deals, invoices, and MRR subscriptions</small></span>
              <strong>→</strong>
            </button>
          </section>
        </>}

        {tab === 'strategy' && (
          <StrategyWorkspace onSendToStudio={(preset) => {
            setStudioPreset(preset);
            setTab('studio');
          }} />
        )}

        {tab === 'studio' && <Social mode="studio" preset={studioPreset} />}
        {tab === 'calendar' && <Social mode="calendar" />}
        {tab === 'performance' && <PerformanceAnalytics />}

        {tab === 'leads' && <>
          <section className="panel" style={{ padding: '14px 18px' }}>
            <div className="subTabs">
              <button className={leadTab === 'crm' ? 'active' : ''} onClick={() => setLeadTab('crm')}>CRM Pipeline ({leads.length})</button>
              <button className={leadTab === 'discover' ? 'active' : ''} onClick={() => setLeadTab('discover')}>Opportunity Hunter</button>
              <button className={leadTab === 'outreach' ? 'active' : ''} onClick={() => setLeadTab('outreach')}>WhatsApp Outreach</button>
              <button className={leadTab === 'sales_ai' ? 'active' : ''} onClick={() => setLeadTab('sales_ai')}>Sales Intelligence</button>
              <button className={leadTab === 'proposals' ? 'active' : ''} onClick={() => setLeadTab('proposals')}>Proposals ({proposals.length})</button>
              <button className={leadTab === 'followups' ? 'active' : ''} onClick={() => setLeadTab('followups')}>Follow-ups ({followups.filter(f => !f.done).length})</button>
              <button className={leadTab === 'autopilot' ? 'active' : ''} onClick={() => setLeadTab('autopilot')}>Autopilot</button>
            </div>
          </section>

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
                <div><h3>{filteredLeads.length} prospects in CRM</h3></div>
                <button className="secondary" onClick={() => setLeadTab('discover')}>+ Discover Leads</button>
              </div>
              {filteredLeads.length ? filteredLeads.map(l => (
                <LeadRow
                  key={l.id}
                  lead={l}
                  onStatus={s => act(() => updateLead(l.id, { status: s }), 'Status updated')}
                  onOpen={() => { setSelectedLead(l.id); setProposalService(bootstrap?.services?.[0] || 'AI Automation'); setLeadTab('proposals'); }}
                  onDelete={() => { if (window.confirm(`Delete ${l.name}? Its follow-ups are removed too.`)) act(() => deleteLead(l.id), 'Lead deleted'); }}
                />
              )) : <Empty title="No leads yet" text="Capture an Instagram/WhatsApp enquiry from Revenue Analytics or run Opportunity Hunter." />}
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
                Save Prospect ↗
              </button>
            </section>
          </>}

          {leadTab === 'discover' && <>
            <section className="panel formPanel">
              <h3>Opportunity Hunter (Public Business Discovery)</h3>
              <p className="muted">Finds live businesses from OpenStreetMap / configured SerpApi and saves verified listings to your CRM.</p>
              <div className="formGrid">
                <label>Target geography<input value={city} onChange={e => setCity(e.target.value)} placeholder="Pune, Maharashtra" /></label>
                <label>Service to sell<select value={service} onChange={e => setService(e.target.value)}>{(bootstrap?.services || [service]).map(s => <option key={s}>{s}</option>)}</select></label>
                <label className="span2">Target industries<input value={industry} onChange={e => setIndustry(e.target.value)} /></label>
              </div>
              <button className="primary" onClick={runDiscovery} disabled={busy || !city || !service}>{busy ? 'Verifying… 2–5 min' : 'Find Businesses ↗'}</button>
            </section>
            {found.length > 0 && (
              <section className="panel">
                <div className="panelHead"><h3>New opportunities saved</h3><span className="countPill">{found.length} added</span></div>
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
              <button className="primary" disabled={busy || !selectedLead || !proposalService} onClick={makeProposal}>{busy ? 'Drafting proposal…' : 'Create Proposal Draft ↗'}</button>
            </section>
            {proposalText && (
              <section className="panel">
                <div className="panelHead"><h3>Latest proposal draft</h3><button className="textButton" onClick={() => navigator.clipboard.writeText(proposalText)}>Copy text ↗</button></div>
                <textarea className="proposalEditor" value={proposalText} onChange={e => setProposalText(e.target.value)} />
                <div className="inlineActions">
                  <button className="secondary" onClick={() => act(() => updateProposal(proposalId, { content: proposalText }), 'Proposal draft saved', false)}>Save edits</button>
                  <button className="primary" onClick={() => act(() => updateProposal(proposalId, { content: proposalText, status: 'approved' }), 'Marked approved.', false)}>Approve draft</button>
                </div>
              </section>
            )}
            <section className="panel">
              <div className="panelHead"><h3>Saved Proposals</h3><span className="countPill">{proposals.length}</span></div>
              {proposals.length ? proposals.map(p => (
                <div className="proposalRow" key={p.id}>
                  <div className="proposalGlyph">▤</div>
                  <div className="grow"><b>{p.leadName}</b><small>{p.service} · {date(p.createdAt)}</small></div>
                  <span className={`status ${p.status}`}>{p.status}</span>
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
              <button className="primary" disabled={busy || !followLead || !followDate} onClick={() => act(() => createFollowup(followLead, new Date(followDate).toISOString(), followNote), 'Follow-up scheduled')}>Schedule Reminder ↗</button>
            </section>
            <section className="panel">
              <div className="panelHead"><h3>Follow-up queue</h3><span className="countPill">{followups.filter(f => !f.done).length} open</span></div>
              {followups.length ? followups.map(f => (
                <div className={`followRow ${f.done ? 'completed' : ''}`} key={f.id}>
                  <button className="checkCircle" onClick={() => act(() => updateFollowup(f.id, !f.done), f.done ? 'Reopened' : 'Completed')}>{f.done ? '✓' : ''}</button>
                  <div className="grow"><b>{f.leadName}</b><small>{f.note}</small></div>
                  <time>{new Date(f.dueAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</time>
                  <span className={`status ${f.done ? 'won' : new Date(f.dueAt) < new Date() ? 'lost' : 'new'}`}>{f.done ? 'Done' : new Date(f.dueAt) < new Date() ? 'Overdue' : 'Upcoming'}</span>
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
                <button className="primary" disabled={busy || autopilotRunning} onClick={executeAutopilot}>{autopilotRunning ? 'Running…' : 'Run Autopilot Now ↗'}</button>
              </div>
            </section>
            <section className="panel">
              <h3>Recent Runs</h3>
              {autopilotRuns.length ? autopilotRuns.map(run => (
                <div className="autopilotRunRow" key={run.id}>
                  <div className="runStatusDot" data-status={run.status} />
                  <div className="grow"><b>{new Date(run.startedAt).toLocaleString('en-IN')}</b><small>{run.report || `${run.added} leads added`}</small></div>
                  <span className="status">{run.status}</span>
                </div>
              )) : <p className="muted">No autopilot runs yet.</p>}
            </section>
          </>}
        </>}

        {tab === 'revenue' && <RevenueAttribution />}
        {tab === 'revenueos' && <RevenueOS />}
        {tab === 'advisor' && <Growth />}

        {tab === 'more' && (
          <section className="morePage">
            <h3>All Workspace Modules</h3>
            {NAV.map(item => (
              <button key={item.id} className="simpleAction" onClick={() => setTab(item.id)}>
                <span className="actionIcon"><NavIcon name={item.icon} /></span>
                <span><b>{item.label}</b><small>Open module</small></span>
                <strong>→</strong>
              </button>
            ))}
            <button className="simpleAction" onClick={signOut}>
              <span className="actionIcon">↪</span>
              <span><b>Sign out</b><small>Leave private workspace</small></span>
              <strong>→</strong>
            </button>
          </section>
        )}
      </main>

      <nav className="mobileNav" aria-label="Mobile navigation">
        {([
          { id: 'dashboard', icon: 'overview', label: 'Dashboard' },
          { id: 'strategy', icon: 'compass', label: 'Strategy' },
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
  return <div className="empty"><div>◎</div><b>{title}</b><p>{text}</p></div>;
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
          {lead.phone && <span>{lead.phone}</span>}
        </div>
        <div className="leadContactActions">
          <a className={`contactButton emailContact ${!lead.email ? 'disabled' : ''}`} href={lead.email ? `mailto:${lead.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}` : undefined}>✉ Email</a>
          <a className={`contactButton whatsappContact ${!waNumber ? 'disabled' : ''}`} href={waNumber ? `https://wa.me/${waNumber}?text=${encodeURIComponent(whatsappBody)}` : undefined} target="_blank" rel="noreferrer">◉ WhatsApp</a>
        </div>
      </div>
      <div className="leadActions">
        <select value={lead.status} onChange={e => onStatus(e.target.value as LeadStatus)}>
          {Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="textButton" onClick={onOpen}>Proposal ↗</button>
        {onDelete && <button className="dangerText" onClick={onDelete}>Delete</button>}
      </div>
    </div>
  );
}