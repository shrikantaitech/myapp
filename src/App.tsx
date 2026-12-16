import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createFollowup, createLead, createProposal, deleteLead, discover, getBootstrap,
  getFollowups, getLeads, getProposals, health, isLoggedIn,
  login, logout, updateFollowup, updateLead, updateProposal, getAutopilot, saveAutopilot, runAutopilotNow, recordOutreach
} from './lib/api';
import type { Followup, Lead, LeadStatus, Proposal, AutopilotSettings, AutopilotRun, MarketPreset, MsgLang, OutreachAction, OutreachSummary, DiscoverResult } from './lib/api';
import './App.css';
import Priority from './Priority';
import Growth from './Growth';
import Social from './Social';
import Outreach, { WaBadge, WaActions } from './Outreach';
import RevenueDesk from './RevenueDesk';
import { getRevenue, type RevenueData } from './lib/api';
import PublicGrowth from './PublicGrowth';
import SalesIntelligence from './SalesIntelligence';

type Tab = 'overview' | 'discover' | 'leads' | 'sales' | 'insights' | 'outreach' | 'social' | 'more' | 'autopilot' | 'proposals' | 'followups' | 'revenue';
type Bootstrap = { company: string; city: string; services: string[]; counts: { leads: number; qualified: number; proposals: number; followupsDue: number; won: number; pipelineValue: number }; activity: { id: string; event: string; at: string; name?: string; leadId?: string }[]; outreach?: OutreachSummary; marketPresets?: MarketPreset[] };
const date = (v: string) => v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const statusLabels: Record<LeadStatus, string> = { new: 'New', qualified: 'Qualified', contacted: 'Contacted', proposal: 'Proposal', negotiation: 'Negotiation', won: 'Won', lost: 'Lost' };
const nav: { id: Tab; icon: string; label: string }[] = [
  { id: 'overview', icon: 'overview', label: 'Home' }, { id: 'revenue', icon: 'file', label: 'Revenue' }, { id: 'discover', icon: 'search', label: 'Discover' }, { id: 'leads', icon: 'users', label: 'Leads' }, { id: 'outreach', icon: 'chat', label: 'WhatsApp' }, { id: 'insights', icon: 'spark', label: 'Insights' }, { id: 'sales', icon: 'spark', label: 'Sales AI' }, { id: 'proposals', icon: 'file', label: 'Proposals' }, { id: 'followups', icon: 'clock', label: 'Follow-ups' }, { id: 'autopilot', icon: 'search', label: 'Autopilot' }, { id: 'social', icon: 'spark', label: 'Marketing' }, { id: 'more', icon: 'overview', label: 'More' }
];

function NavIcon({name}:{name:string}) {
  const paths: Record<string, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    users: <><path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7" r="3.5"/><path d="M17 11a3.5 3.5 0 0 0 0-7M21 20v-1.5a4 4 0 0 0-3-3.87"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
    chat: <><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M9 10h6M9 13.5h4"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></>
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true">{paths[name]||paths.overview}</svg>;
}

export default function App() {
  const [authed, setAuthed] = useState(isLoggedIn());
  const [tab, setTab] = useState<Tab>('overview');
  const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null); const [leads, setLeads] = useState<Lead[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]); const [followups, setFollowups] = useState<Followup[]>([]);
  const [apiOk, setApiOk] = useState<boolean | null>(null); const [revenueData, setRevenueData] = useState<RevenueData | null>(null); const [query, setQuery] = useState(''); const [filter, setFilter] = useState('all');
  const [citiesText, setCitiesText] = useState('Pune, Maharashtra, India\nMumbai, Maharashtra, India'); const [waOnly, setWaOnly] = useState(true); const [discoverCount, setDiscoverCount] = useState(20); const [discoverStep, setDiscoverStep] = useState(''); const [discoverResult, setDiscoverResult] = useState<DiscoverResult | null>(null); const [waLang, setWaLang] = useState<MsgLang>('mr'); const [waFilter, setWaFilter] = useState('all'); const [presets, setPresets] = useState<MarketPreset[]>([]); const [service, setService] = useState('AI Agents & Business Automation');
  const [industry, setIndustry] = useState('Dental clinics, skin clinics, laundries and dry cleaners, salons, coaching classes, NGOs and local service businesses'); const [found, setFound] = useState<Lead[]>([]);
  const [selectedLead, setSelectedLead] = useState(''); const [proposalService, setProposalService] = useState('');
  const [offer, setOffer] = useState('Free 20-minute discovery call and a tailored solution outline');
  const [proposalText, setProposalText] = useState(''); const [proposalId, setProposalId] = useState('');
  const [followLead, setFollowLead] = useState(''); const [followDate, setFollowDate] = useState(''); const [followNote, setFollowNote] = useState('Send a personalized follow-up');
  const [newLead, setNewLead] = useState({ name: '', website: '', industry: '', location: 'Pune', email: '', need: '', sourceUrl: '' });
  const [autopilot, setAutopilot] = useState<AutopilotSettings | null>(null);
  const [autopilotRuns, setAutopilotRuns] = useState<AutopilotRun[]>([]);
  const [autopilotRunning, setAutopilotRunning] = useState(false);
  const [marketsText, setMarketsText] = useState('');

  const refresh = useCallback(async () => {
    const [b, l, p, f, h, a, r] = await Promise.all([getBootstrap(), getLeads('', 'all', waLang), getProposals(), getFollowups(), health(), getAutopilot(), getRevenue()]);
    setRevenueData(r); setBootstrap(b); setLeads(l.leads); setProposals(p.proposals); setFollowups(f.followups); setApiOk(h.ok); setAutopilot(a.settings); setAutopilotRuns(a.runs); setAutopilotRunning(a.running); setMarketsText(a.settings.markets.join('\n')); setPresets(a.presets || b.marketPresets || []);
    if (b.services?.length && !b.services.includes(service)) setService(b.services[0]);
    if (b.services?.length && !proposalService) setProposalService(b.services[0]);
  }, [service, proposalService, waLang]);
  useEffect(() => { if (authed) refresh().catch(e => { setError(e.message); if (e.message.includes('Session expired')) { logout(); setAuthed(false); } }); }, [authed, refresh]);
  useEffect(() => { const onUnauthorized = () => { setAuthed(false); setBootstrap(null); setLeads([]); setProposals([]); setFollowups([]); setError('Your session expired. Please sign in again.'); }; window.addEventListener('shrikantai:unauthorized', onUnauthorized); return () => window.removeEventListener('shrikantai:unauthorized', onUnauthorized); }, []);
  const counts = bootstrap?.counts;
  if (window.location.pathname === '/start' || window.location.pathname === '/plans') return <PublicGrowth />;
  const filteredLeads = useMemo(() => leads.filter(l => (filter === 'all' || l.status === filter) && (waFilter === 'all' || (waFilter === 'ready' ? (l.wa?.status === 'confirmed' || l.wa?.status === 'likely') : waFilter === 'none' ? !(l.wa?.status === 'confirmed' || l.wa?.status === 'likely') : l.wa?.stage === waFilter)) && [l.name,l.industry,l.location,l.need].join(' ').toLowerCase().includes(query.toLowerCase())), [leads, filter, query, waFilter]);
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
  const runDiscovery = async () => {
    setBusy(true); setError(''); setNotice(''); setFound([]); setDiscoverResult(null); setDiscoverStep('Starting…');
    try {
      const cities = citiesText.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 5);
      const r = await discover({ cities, service, industry, count: discoverCount, contact: waOnly ? 'whatsapp' : 'any' }, setDiscoverStep);
      setFound(r.added); setDiscoverResult(r);
      setNotice(`${r.added.length} new leads saved${waOnly ? ` (${r.whatsappReady} WhatsApp-ready)` : ''}. Open the WhatsApp tab to start messaging.`);
      await refresh();
    }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); setDiscoverStep(''); }
  };
  const waAct = (l: Lead, a: OutreachAction) => act(() => recordOutreach(l.id, a, waLang), a === 'sent' ? 'Marked as sent. Next step scheduled.' : 'Updated');
  const makeProposal = async () => {
    setBusy(true); setError('');
    try { const r = await createProposal(selectedLead, proposalService, offer); setProposalId(r.proposal.id); setProposalText(r.proposal.content); setNotice('Proposal draft created. Review and edit before sending.'); await refresh(); setTab('proposals'); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const updateAutopilot = async (changes: Partial<AutopilotSettings>) => {
    if (!autopilot) return;
    setBusy(true); setError(''); setNotice('');
    try { const r = await saveAutopilot({ ...autopilot, ...changes }); setAutopilot(r.settings); setMarketsText(r.settings.markets.join('\n')); setNotice('Autopilot settings saved to your persistent database.'); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const executeAutopilot = async () => {
    setBusy(true); setError(''); setNotice('');
    try { const r = await runAutopilotNow(); setNotice(`Autopilot ${r.run.status}: ${r.run.added} new prospects added across ${r.run.markets.length} markets.`); await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const signOut = () => { logout(); setAuthed(false); setBootstrap(null); setLeads([]); setProposals([]); setFollowups([]); };

  if (!authed) return <div className="loginShell"><div className="loginVisual"><img className="loginBrandLogo" src="/shrikantai-growth-os-logo.png" alt="ShrikantAI Growth OS"/><div className="eyebrow">FOUNDER WORKSPACE · PUNE</div><h1>Turn opportunities<br/><em>into business.</em></h1><p>Your free business growth workspace for public-data lead research, proposals, pipeline and follow-through.</p><div className="loginFoot">SHRIKANTAI INNOVATION <span>·</span> BUSINESS GROWTH OS</div></div><div className="loginPanel"><div className="loginCard"><img className="loginCardLogo" src="/shrikantai-growth-symbol.png" alt="ShrikantAI"/><div className="eyebrow">PRIVATE WORKSPACE</div><h2>Welcome back</h2><p>Sign in to your founder dashboard.</p>{error && <div className="alert error">{error}</div>}<label>Username<input value={username} onChange={e=>setUsername(e.target.value)} autoComplete="username" placeholder="Admin username"/></label><label>Password<input value={password} onChange={e=>setPassword(e.target.value)} type="password" autoComplete="current-password" placeholder="Your password" onKeyDown={e=>e.key==='Enter'&&signIn()}/></label><button className="primary wide" disabled={busy||!username||!password} onClick={signIn}>{busy?'Signing in…':'Enter workspace'} <span>↗</span></button><small>Access is restricted to your organization administrator.</small></div></div></div>;

  return <div className="shell">
    <aside className="sidebar"><div className="sideBrand"><img className="brandMarkImage" src="/shrikantai-growth-symbol.png" alt=""/><div><b>ShrikantAI</b><small>GROWTH OS · PUNE</small></div></div><div className="workspaceTag"><span className="liveDot"/> Founder workspace</div><div className="navCaption">WORKSPACE</div><nav>{nav.filter(n=>n.id!=='more').map(n=><button key={n.id} className={tab===n.id?'active':''} onClick={()=>setTab(n.id)}><span className="navIcon"><NavIcon name={n.icon}/></span>{n.label}{n.id==='followups'&&counts?.followupsDue? <i>{counts.followupsDue}</i>:null}</button>)}</nav><div className="sideBottom"><div className="sideStatus"><span className={apiOk?'liveDot':'warnDot'}/>{apiOk?'API connected':'API unavailable'}</div><button className="logout" onClick={signOut}>↪ Sign out</button><small>Private · Admin access</small></div></aside>
    <main className="main"><header className="topbar"><div><div className="crumb">SHRIKANTAI INNOVATION <span>/</span> {(nav.find(n=>n.id===tab)?.label || (tab==='autopilot'?'AUTOPILOT':tab==='proposals'?'PROPOSALS':'FOLLOW-UPS')).toUpperCase()}</div><h1>{tab==='overview'?'Founder Home':tab==='more'?'More tools':tab==='insights'?'Insights':tab==='sales'?'Sales Intelligence':tab==='outreach'?'WhatsApp outreach':tab==='social'?'Viral Growth Studio':tab==='autopilot'?'Autopilot':tab==='discover'?'Discover businesses':tab==='leads'?'Your leads':tab==='proposals'?'Proposals':'Follow-ups'}</h1></div><div className="topActions"><div className="today">{new Date().toLocaleDateString('en-IN',{weekday:'short',day:'2-digit',month:'short'})}</div><div className="avatar">S</div></div></header>
      {error&&<div className="alert error">{error}<button onClick={()=>setError('')}>×</button></div>}{notice&&<div className="alert success">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
      {tab==='overview'&&<>
        <section className="founderHero">
          <div className="founderHeroCopy"><div className="eyebrow">SHRIKANTAI INNOVATION · PUNE</div><h2>Your business,<br/><em>always moving forward.</em></h2><p>A practical command centre to attract prospects, convert enquiries and deliver your digital services — even when you are away from your desk.</p><div className="founderHeroActions"><button className="primary" onClick={()=>setTab('discover')}>Find new customers <span>↗</span></button><button className="heroSecondary" onClick={()=>setTab('autopilot')}>Configure daily autopilot</button></div></div>
          <div className="heroSignal"><span className="signalLabel">OPEN SALES PIPELINE</span><strong>{(counts?.pipelineValue??0).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0})}</strong><small>Estimated open opportunity value</small><div className="signalDivider"/><div className="signalMini"><span>Active prospects</span><b>{counts?.leads??0}</b></div><div className="signalMini"><span>Deals won</span><b>{counts?.won??0}</b></div><div className="signalMini"><span>Active monthly retainers</span><b>{revenueData?.summary.subscriptions??0}</b></div></div>
        </section>
        <div className="founderMetrics">
          <div><span>Cash collected</span><strong>{(revenueData?.summary.paid??0).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0})}</strong><small>Payments recorded as received</small></div>
          <div><span>Monthly recurring revenue</span><strong>{(revenueData?.summary.activeMrr??0).toLocaleString('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0})}</strong><small>Active client subscriptions</small></div>
          <div><span>CRM prospects</span><strong>{counts?.leads??0}</strong><small>Businesses in your pipeline</small></div>
          <div><span>Qualified leads</span><strong>{counts?.qualified??0}</strong><small>Ready for a sales conversation</small></div>
          <div><span>Proposal drafts</span><strong>{counts?.proposals??0}</strong><small>Offers prepared for prospects</small></div>
          <div className={(counts?.followupsDue??0)>0?'metricAttention':''}><span>Follow-ups due</span><strong>{counts?.followupsDue??0}</strong><small>Conversations needing attention</small></div>
        </div>
        <section className="servicePortfolio">
          <div className="sectionHeading"><div><div className="eyebrow">WHAT WE TAKE TO MARKET</div><h3>Services built to solve real business problems</h3><p>Choose a service to find matching businesses and start a sales pipeline.</p></div><span className="portfolioTag">6 service lines</span></div>
          <div className="serviceCards">
            {[
              {name:'Website Development',desc:'Conversion-focused websites for local brands and growing companies.',tag:'Web presence',icon:'W',target:'Website Development'},
              {name:'WhatsApp Automation',desc:'Enquiry handling, reminders and customer conversations that scale.',tag:'Customer operations',icon:'WA',target:'WhatsApp Automation'},
              {name:'CRM Software',desc:'Organise leads, sales activity and customer relationships in one place.',tag:'Sales systems',icon:'C',target:'CRM Software'},
              {name:'Laundry App',desc:'Digital booking, order tracking and repeat-customer workflows.',tag:'Industry solution',icon:'L',target:'Laundry App'},
              {name:'Illaj Sathi AI App',desc:'A healthcare technology concept for easier patient-facing journeys.',tag:'Healthcare technology',icon:'I',target:'Illaj Sathi AI App'},
              {name:'Digital Marketing',desc:'Build visibility, attract relevant enquiries and measure campaign outcomes.',tag:'Demand generation',icon:'M',target:'Digital Marketing'}
            ].map(item=><button className="serviceCard" key={item.name} onClick={()=>{setService(item.target);setTab('discover');}}><span className="serviceIcon">{item.icon}</span><span className="serviceTag">{item.tag}</span><b>{item.name}</b><small>{item.desc}</small><span className="serviceCta">Find customers <i>↗</i></span></button>)}
          </div>
        </section>
        <div className="founderLowerGrid">
          <section className="panel founderWorkflow"><div className="eyebrow">THE REVENUE WORKFLOW</div><h3>From first touch to signed project</h3><div className="workflowSteps"><div><i>01</i><span><b>Discover</b><small>Research potential customers by city and industry.</small></span></div><div><i>02</i><span><b>Qualify & contact</b><small>Review fit, start WhatsApp conversations and record replies.</small></span></div><div><i>03</i><span><b>Propose</b><small>Prepare a tailored proposal and agree on the next step.</small></span></div><div><i>04</i><span><b>Follow through</b><small>Track reminders, deal status and won opportunities.</small></span></div></div><button className="secondary" onClick={()=>setTab('leads')}>Open sales pipeline →</button></section>
          <section className="panel founderActions"><div className="eyebrow">YOUR OPERATING RHYTHM</div><h3>Keep the business moving</h3><button className="founderAction" onClick={()=>setTab('outreach')}><span>01</span><b>Reply to WhatsApp leads</b><i>→</i></button><button className="founderAction" onClick={()=>setTab('followups')}><span>02</span><b>Clear due follow-ups</b><i>→</i></button><button className="founderAction" onClick={()=>setTab('proposals')}><span>03</span><b>Prepare client proposals</b><i>→</i></button><button className="founderAction" onClick={()=>setTab('sales')}><span>04</span><b>Get AI sales priorities</b><i>→</i></button><button className="founderAction" onClick={()=>setTab('insights')}><span>05</span><b>Review growth insights</b><i>→</i></button><p className="founderFootnote">Automation assists your workflow; review prospects and approve every customer-facing message or offer.</p></section>
        </div>
        <Priority />
      </>}
      {tab==='revenue'&&<RevenueDesk/>}
      {tab==='insights'&&<Growth />}
      {tab==='sales'&&<SalesIntelligence />}
      {tab==='outreach'&&<Outreach lang={waLang} setLang={setWaLang} onChanged={()=>{refresh().catch(e=>setError(e.message));}}/>}
      {tab==='social'&&<Social />}
      {tab==='more'&&<section className="morePage"><div className="eyebrow">WORKSPACE TOOLS</div><h2>More tools</h2><p className="muted">Open a tool only when you need it.</p><button className="simpleAction" onClick={()=>setTab('revenue')}><span className="actionIcon"><NavIcon name="file"/></span><span><b>Revenue desk</b><small>Payments, recurring plans and sales assistant</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('insights')}><span className="actionIcon"><NavIcon name="spark"/></span><span><b>Insights</b><small>Growth ideas and priorities</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('proposals')}><span className="actionIcon"><NavIcon name="file"/></span><span><b>Proposals</b><small>Create and manage proposal drafts</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('followups')}><span className="actionIcon"><NavIcon name="clock"/></span><span><b>Follow-ups</b><small>Manage reminders and next actions</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('autopilot')}><span className="actionIcon"><NavIcon name="spark"/></span><span><b>Autopilot</b><small>Find WhatsApp-ready leads in many cities</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('social')}><span className="actionIcon"><NavIcon name="spark"/></span><span><b>Marketing workspace</b><small>Manage your existing social content tools</small></span><strong>→</strong></button><button className="simpleAction" onClick={signOut}><span className="actionIcon">↪</span><span><b>Sign out</b><small>Leave your private workspace</small></span><strong>→</strong></button></section>}
      {tab==='autopilot'&&autopilot&&<>
        <section className="welcome autopilotWelcome"><div><div className="eyebrow">AUTONOMOUS GROWTH ENGINE</div><h2>Discover while<br/><em>you focus on delivery.</em></h2><p>Daily business discovery across India (and other markets). By default it keeps only leads with a WhatsApp-ready mobile number, saves them to your CRM, and queues the messages in the WhatsApp tab.</p><div className="welcomeActions"><button className="primary" onClick={executeAutopilot} disabled={busy||autopilotRunning}>{busy||autopilotRunning?'Running research…':'Run autopilot now ↗'}</button><span className={`autopilotState ${autopilot.enabled?'isOn':''}`}>{autopilot.enabled?'Scheduled autopilot enabled':'Scheduled autopilot paused'}</span></div></div><div className="welcomeOrb"><div className="orbCore">S<span>AI</span></div><div className="orbRing ring1"/><div className="orbRing ring2"/><div className="orbLabel">DAILY<br/>MARKET SCAN</div></div></section>
        <div className="metricGrid"><Metric label="Markets in rotation" value={autopilot.markets.length} hint="Cities, rotated daily" icon="◎"/><Metric label="Markets per run" value={autopilot.dailyTargets} hint="Rotating daily selection" icon="↻"/><Metric label="New leads last run" value={autopilotRuns[0]?.added??0} hint={autopilotRuns[0]?.status||'No run yet'} icon="＋"/><Metric label="WhatsApp-ready last run" value={autopilotRuns[0]?.whatsappReady??0} hint={`${bootstrap?.outreach?.ready??0} waiting to be messaged`} icon="◉"/></div>
        <section className="panel formPanel"><div className="panelHead"><div><div className="eyebrow">SCHEDULE & GUARDRAILS</div><h3>Autopilot settings</h3></div><label className="toggleLabel"><input type="checkbox" checked={autopilot.enabled} onChange={e=>updateAutopilot({enabled:e.target.checked})}/> Enable daily autopilot</label></div><p className="muted">Autopilot only researches. It never sends WhatsApp messages, emails, calls or proposals by itself — you send each message from the WhatsApp tab (one tap), and the next follow-up is scheduled for you.</p><div className="formGrid"><label>Daily run time (India time)<input type="time" value={autopilot.runAt} onChange={e=>setAutopilot({...autopilot,runAt:e.target.value})}/></label><label>Markets per daily run<select value={autopilot.dailyTargets} onChange={e=>setAutopilot({...autopilot,dailyTargets:Number(e.target.value)})}><option value={1}>1 market</option><option value={2}>2 markets</option><option value={3}>3 markets</option><option value={4}>4 markets</option><option value={5}>5 markets</option><option value={7}>7 markets</option><option value={10}>10 markets</option></select></label><label>Leads to research per market<select value={autopilot.countPerMarket} onChange={e=>setAutopilot({...autopilot,countPerMarket:Number(e.target.value)})}><option value={3}>3 prospects</option><option value={4}>4 prospects</option><option value={5}>5 prospects</option><option value={7}>7 prospects</option><option value={10}>10 prospects</option></select></label><label>Which leads to keep<select value={autopilot.contactMode||'whatsapp'} onChange={e=>setAutopilot({...autopilot,contactMode:e.target.value as 'whatsapp'|'any'})}><option value="whatsapp">WhatsApp-ready only (recommended)</option><option value="any">Any contact (email, landline too)</option></select></label><label>Service to promote<select value={autopilot.service} onChange={e=>setAutopilot({...autopilot,service:e.target.value})}>{(bootstrap?.services||[autopilot.service]).map(s=><option key={s}>{s}</option>)}</select></label><label className="span2">Ideal customer industries<input value={autopilot.industry} onChange={e=>setAutopilot({...autopilot,industry:e.target.value})}/></label><div className="span2 presetRow"><small>Fill the rotation with:</small>{presets.map(pr=><button key={pr.id} type="button" className="secondary smallButton" onClick={()=>setMarketsText(pr.cities.join('\n'))}>{pr.label}</button>)}</div><label className="span2">Market rotation (one location per line)<textarea rows={6} value={marketsText} onChange={e=>setMarketsText(e.target.value)} placeholder={'Pune, India\nLondon, United Kingdom'}/></label></div><div className="inlineActions"><button className="secondary" disabled={busy} onClick={()=>updateAutopilot({runAt:autopilot.runAt,dailyTargets:autopilot.dailyTargets,countPerMarket:autopilot.countPerMarket,contactMode:autopilot.contactMode||'whatsapp',service:autopilot.service,industry:autopilot.industry,markets:marketsText.split('\n').map(x=>x.trim()).filter(Boolean)})}>Save settings</button><button className="primary" disabled={busy||autopilotRunning} onClick={executeAutopilot}>Run now ↗</button></div><div className="autopilotNote">Next scheduled scan: {autopilot.enabled?`${autopilot.runAt} ${autopilot.timezone} (best effort while the Render service is awake)`:'Enable the scheduler to activate daily scans.'} · Last run: {autopilot.lastRunAt?new Date(autopilot.lastRunAt).toLocaleString('en-IN'):'Never'}</div></section>
        <section className="panel"><div className="panelHead"><div><div className="eyebrow">EXECUTION LOG</div><h3>Recent autopilot runs</h3></div><span className="countPill">{autopilotRuns.length} runs</span></div>{autopilotRuns.length?autopilotRuns.map(run=><div className="autopilotRunRow" key={run.id}><div className="runStatusDot" data-status={run.status}/><div className="grow"><b>{new Date(run.startedAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</b><small>{run.report||run.markets.map(m=>`${m.city}: ${m.added} added`).join(' · ')||'No market details'}{run.errors.length?` · ${run.errors.length} issue(s)`:''}</small></div><span className={`status ${run.status==='completed'?'won':run.status==='failed'?'lost':'new'}`}>{run.status}</span><strong>{run.added} leads{typeof run.whatsappReady==='number'?<small> · {run.whatsappReady} WA-ready</small>:null}</strong></div>):<Empty title="No autopilot runs yet" text="Save your market rotation and run the first research cycle."/>}</section>
        <div className="disclaimer">Research signals are not confirmed buying intent. "WhatsApp-ready" means a mobile number or a number the business itself links to WhatsApp — WhatsApp registration cannot be verified without messaging. Data © OpenStreetMap contributors. Daily scheduling on free hosting is best-effort: Render may sleep when idle, so a missed run starts when the service wakes again. Uses public OpenStreetMap data. No AI API key or paid billing is required. Public data may be incomplete; verify every prospect.</div>
      </>}
      {tab==='discover'&&<><section className="introStrip"><div className="introIcon">⌕</div><div><b>Find businesses with a WhatsApp-ready number, in any city.</b><p>Searches Google Maps (if SERPAPI_KEY is set) or OpenStreetMap, checks each business's website and keeps leads you can message on WhatsApp. Landline-only and no-phone businesses are skipped.</p></div></section><section className="panel formPanel"><div className="eyebrow">LEAD DISCOVERY AGENT</div><h3>Opportunity Hunter</h3><div className="formGrid"><label className="span2">Cities (one per line, up to 5)<textarea rows={4} value={citiesText} onChange={e=>setCitiesText(e.target.value)} placeholder={'Pune, Maharashtra, India\nNashik, Maharashtra, India'}/></label><div className="span2 presetRow"><small>Quick fill:</small>{presets.map(pr=><button key={pr.id} type="button" className="secondary smallButton" onClick={()=>setCitiesText(pr.cities.slice(0,5).join('\n'))}>{pr.label}</button>)}</div><label>Service to sell<select value={service} onChange={e=>setService(e.target.value)}>{[...new Set([...(bootstrap?.services||[]), 'Website Development','WhatsApp Automation','CRM Software','Laundry App','Illaj Sathi AI App','Digital Marketing'])].map(s=><option key={s}>{s}</option>)}</select></label><label>Leads to find<select value={discoverCount} onChange={e=>setDiscoverCount(Number(e.target.value))}><option value={10}>10 leads</option><option value={20}>20 leads</option><option value={30}>30 leads</option><option value={50}>50 leads</option></select></label><label className="span2">Target industries / ideal customer<input value={industry} onChange={e=>setIndustry(e.target.value)} placeholder="Dental clinics, salons, coaching classes…"/></label><label className="toggleLabel span2"><input type="checkbox" checked={waOnly} onChange={e=>setWaOnly(e.target.checked)}/> WhatsApp-ready leads only (mobile number or WhatsApp link on their site)</label></div><div className="agentRun"><div><b>Find up to {discoverCount} {waOnly?'WhatsApp-ready ':''}businesses</b><small>{busy&&discoverStep?discoverStep:'Duplicates filtered · saved to your CRM · more cities use more SerpApi credits'}</small></div><button className="primary" onClick={runDiscovery} disabled={busy||!citiesText.trim()||!service}>{busy?'Working… 2–6 min':'Find businesses ↗'}</button></div></section>{discoverResult&&<section className="panel"><div className="panelHead"><div><div className="eyebrow">LAST SEARCH</div><h3>{discoverResult.added.length} saved · {discoverResult.whatsappReady} WhatsApp-ready</h3></div><span className="countPill">{discoverResult.skippedNoWhatsapp} skipped (no WhatsApp number)</span></div><p className="muted">{discoverResult.note}</p>{discoverResult.perCity.map(c=><div className="waLine" key={c.city}><b>{c.city}</b><span>{c.added} added · {c.whatsappReady} WhatsApp-ready · {c.skipped} skipped</span></div>)}{discoverResult.errors.map((e,i)=><div className="alert error" key={i}>{e.city}: {e.message}</div>)}<button className="primary" onClick={()=>setTab('outreach')}>Start messaging on WhatsApp →</button></section>}{found.length>0&&<section className="panel"><div className="panelHead"><h3>New leads saved</h3><span className="countPill">{found.length} added</span></div>{found.map(l=>{const fl=leads.find(x=>x.id===l.id)||l;return <LeadRow key={l.id} lead={fl} busy={busy} onWa={a=>waAct(fl,a)} onStatus={s=>act(()=>updateLead(l.id,{status:s}),'Status updated')} onOpen={()=>{setSelectedLead(l.id);setTab('leads');}}/>;})}</section>}<div className="disclaimer">Research results are potential-fit signals, not confirmed buying intent. Verify each source and contact detail independently.</div></>}
      {tab==='leads'&&<><div className="toolbar"><div className="searchBox"><span>⌕</span><input placeholder="Search business, industry or need…" value={query} onChange={e=>setQuery(e.target.value)}/></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select><select value={waFilter} onChange={e=>setWaFilter(e.target.value)} aria-label="WhatsApp filter"><option value="all">All numbers</option><option value="ready">WhatsApp-ready</option><option value="none">No WhatsApp number</option><option value="not_started">Not messaged yet</option><option value="sent1">Message 1 sent</option><option value="sent2">Message 2 sent</option><option value="sent3">Message 3 sent</option><option value="replied">Replied</option><option value="call_booked">Call booked</option></select></div><section className="panel"><div className="panelHead"><div><div className="eyebrow">YOUR SALES PIPELINE</div><h3>{filteredLeads.length} prospects</h3></div><button className="secondary smallButton" onClick={()=>setTab('discover')}>+ Discover leads</button></div>{filteredLeads.length?filteredLeads.map(l=><LeadRow key={l.id} lead={l} busy={busy} onWa={a=>waAct(l,a)} onStatus={s=>act(()=>updateLead(l.id,{status:s}),'Status updated')} onOpen={()=>{setSelectedLead(l.id);setProposalService(bootstrap?.services?.[0]||'AI Automation');setTab('proposals');}} onDelete={()=>{if(window.confirm(`Delete ${l.name}? Its follow-ups are removed too.`))act(()=>deleteLead(l.id),'Lead deleted');}}/>):<Empty title="No leads yet" text="Run Opportunity Hunter or add your first prospect manually."/>}</section><section className="panel formPanel"><div className="eyebrow">MANUAL CRM ENTRY</div><h3>Add a business prospect</h3><div className="formGrid"><label>Business name *<input value={newLead.name} onChange={e=>setNewLead({...newLead,name:e.target.value})}/></label><label>Website<input value={newLead.website} onChange={e=>setNewLead({...newLead,website:e.target.value})}/></label><label>Industry<input value={newLead.industry} onChange={e=>setNewLead({...newLead,industry:e.target.value})}/></label><label>Location<input value={newLead.location} onChange={e=>setNewLead({...newLead,location:e.target.value})}/></label><label>Email<input value={newLead.email} onChange={e=>setNewLead({...newLead,email:e.target.value})}/></label><label>Source URL<input value={newLead.sourceUrl} onChange={e=>setNewLead({...newLead,sourceUrl:e.target.value})}/></label><label className="span2">Potential need / notes<textarea value={newLead.need} onChange={e=>setNewLead({...newLead,need:e.target.value})}/></label></div><button className="primary" disabled={busy||!newLead.name.trim()} onClick={()=>act(async()=>{await createLead(newLead);setNewLead({name:'',website:'',industry:'',location:'Pune',email:'',need:'',sourceUrl:''});},'Prospect added to CRM')}>Save prospect ↗</button></section></>}
      {tab==='proposals'&&<><section className="panel formPanel"><div className="eyebrow">PROPOSAL STUDIO · FREE TEMPLATE</div><h3>Build a tailored proposal</h3><p className="muted">Choose a saved prospect and service. A local template creates an editable draft with unknowns clearly left for your review. No API is used.</p><div className="formGrid"><label>Prospect<select value={selectedLead} onChange={e=>setSelectedLead(e.target.value)}><option value="">Select a lead</option>{leads.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Service<select value={proposalService} onChange={e=>setProposalService(e.target.value)}>{(bootstrap?.services||[]).map(s=><option key={s}>{s}</option>)}</select></label><label className="span2">Introductory offer<input value={offer} onChange={e=>setOffer(e.target.value)}/></label></div><button className="primary" disabled={busy||!selectedLead||!proposalService} onClick={makeProposal}>{busy?'Drafting proposal…':'Create proposal draft ↗'}</button></section>{proposalText&&<section className="panel"><div className="panelHead"><h3>Latest proposal draft</h3><button className="textButton" onClick={()=>navigator.clipboard.writeText(proposalText)}>Copy text ↗</button></div><textarea className="proposalEditor" value={proposalText} onChange={e=>setProposalText(e.target.value)}/><div className="inlineActions"><button className="secondary" onClick={()=>act(()=>updateProposal(proposalId,{content:proposalText}),'Proposal draft saved',false)}>Save edits</button><button className="primary" onClick={()=>act(()=>updateProposal(proposalId,{content:proposalText,status:'approved'}),'Marked approved. Send it yourself after final checks.',false)}>Approve draft</button></div></section>}<section className="panel"><div className="panelHead"><div><div className="eyebrow">PROPOSAL LIBRARY</div><h3>Saved proposals</h3></div><span className="countPill">{proposals.length}</span></div>{proposals.length?proposals.map(p=><div className="proposalRow" key={p.id}><div className="proposalGlyph">▤</div><div className="grow"><b>{p.leadName}</b><small>{p.service} · {date(p.createdAt)}</small></div><span className={`status ${p.status}`}>{p.status}</span><button className="textButton" onClick={()=>{setProposalId(p.id);setProposalText(p.content);}}>Open</button></div>):<Empty title="No proposals created" text="Generate your first personalized proposal above."/>}</section></>}
      {tab==='followups'&&<><section className="panel formPanel"><div className="eyebrow">NEVER DROP A CONVERSATION</div><h3>Schedule a follow-up</h3><div className="formGrid"><label>Prospect<select value={followLead} onChange={e=>setFollowLead(e.target.value)}><option value="">Select a lead</option>{leads.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Due date & time<input type="datetime-local" value={followDate} onChange={e=>setFollowDate(e.target.value)}/></label><label className="span2">Next action<input value={followNote} onChange={e=>setFollowNote(e.target.value)}/></label></div><button className="primary" disabled={busy||!followLead||!followDate} onClick={()=>act(()=>createFollowup(followLead,new Date(followDate).toISOString(),followNote),'Follow-up scheduled')}>Schedule reminder ↗</button></section><section className="panel"><div className="panelHead"><h3>Follow-up queue</h3><span className="countPill">{followups.filter(f=>!f.done).length} open</span></div>{followups.length?followups.map(f=><div className={`followRow ${f.done?'completed':''}`} key={f.id}><button className="checkCircle" onClick={()=>act(()=>updateFollowup(f.id,!f.done),f.done?'Reopened follow-up':'Follow-up completed')}>{f.done?'✓':''}</button><div className="grow"><b>{f.leadName}</b><small>{f.note}</small></div><time>{new Date(f.dueAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</time><span className={`status ${f.done?'won':new Date(f.dueAt)<new Date()?'lost':'new'}`}>{f.done?'Done':new Date(f.dueAt)<new Date()?'Overdue':'Upcoming'}</span></div>):<Empty title="No follow-ups scheduled" text="Add a reminder so promising prospects don't go cold."/>}</section></>}
      <footer className="footer">SHRIKANTAI INNOVATION · PUNE <span>Built for focused, human-led growth.</span></footer>
    </main>
    <nav className="mobileNav" aria-label="Main navigation">
      {(['overview','leads','discover','outreach','more'] as Tab[]).map(id=>{const n=nav.find(item=>item.id===id)!;return <button key={n.id} className={`mobileNavItem ${tab===n.id?'active':''} ${id==='discover'?'discoverNav':''}`} aria-current={tab===n.id?'page':undefined} onClick={()=>setTab(n.id)}><span className="mobileNavIcon"><NavIcon name={n.icon}/></span><small>{n.label}</small></button>;})}
    </nav>
  </div>;
}

function Metric({label,value,hint,icon}:{label:string;value:string|number;hint:string;icon:string}){return <div className="metric"><div className="metricTop"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{hint}</small></div>}
function Empty({title,text}:{title:string;text:string}){return <div className="empty"><div>◎</div><b>{title}</b><p>{text}</p></div>}

function LeadRow({lead,busy,onWa,onStatus,onOpen,onDelete}:{lead:Lead;busy:boolean;onWa:(a:OutreachAction)=>void;onStatus:(s:LeadStatus)=>void;onOpen:()=>void;onDelete?:()=>void}) {
  const subject = `A business growth idea for ${lead.name}`;
  const details = [
    lead.industry ? `Industry: ${lead.industry}` : '',
    lead.need ? `Your potential requirement: ${lead.need}` : ''
  ].filter(Boolean).join('\n');
  const emailBody = `Hello ${lead.name} team,\n\nGreetings from ShrikantAI Innovation.\n\nWe help businesses improve their digital presence and streamline operations through technology solutions.\n\n${details ? `${details}\n\n` : ''}I would love to understand your requirements and explore whether we can help your business grow.\n\nWould you be available for a brief discussion?\n\nRegards,\nShrikantAI Innovation\nhello.shrikantai@gmail.com\nWhatsApp: +91 7066100748`;
  const emailUrl = `mailto:${lead.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`;

  return (
    <div className="leadRow">
      <div className="leadAvatar">{lead.name.slice(0,1).toUpperCase()}</div>
      <div className="leadMain">
        <div className="leadTitle">
          <b>{lead.name}</b>
          <span className="fit">{lead.fitScore}% fit</span>
          {lead.verifiedAt && <span className="fit">✓ Website verified</span>}
          <WaBadge lead={lead}/>
        </div>
        <small>{[lead.industry,lead.location].filter(Boolean).join(' · ') || 'Business prospect'}</small>
        <p>{lead.need || lead.evidence || 'No need or evidence added yet.'}</p>
        <div className="leadLinks">
          {lead.website && <a href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer">Website ↗</a>}
          {lead.sourceUrl && <a href={lead.sourceUrl} target="_blank" rel="noreferrer">Evidence ↗</a>}
          {lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>}
          {lead.phone && <span>{lead.wa?.display || lead.phone}</span>}
        </div>
        {lead.wa && <WaActions lead={lead} busy={busy} onAction={onWa} compact/>}
        <div className="leadContactActions">
          <a className={`contactButton emailContact ${!lead.email ? 'disabled' : ''}`} href={lead.email ? emailUrl : undefined}><span>✉</span> Email</a>
        </div>
      </div>
      <div className="leadActions">
        <select value={lead.status} onChange={e=>onStatus(e.target.value as LeadStatus)}>
          {Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
        </select>
        <button className="textButton" onClick={onOpen}>Proposal ↗</button>
        {onDelete && <button className="dangerText" onClick={onDelete}>Delete</button>}
      </div>
    </div>
  );
}

