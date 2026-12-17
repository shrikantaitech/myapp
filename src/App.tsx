import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createFollowup, createLead, createProposal, deleteLead, discover, getBootstrap,
  getFollowups, getLeads, getProposals, health, isLoggedIn,
  login, logout, updateFollowup, updateLead, updateProposal, getAutopilot, saveAutopilot, runAutopilotNow
} from './lib/api';
import type { Followup, Lead, LeadStatus, Proposal, AutopilotSettings, AutopilotRun } from './lib/api';
import './App.css';
import Priority from './Priority';
import Growth from './Growth';
import Social from './Social';

type Tab = 'overview' | 'discover' | 'leads' | 'insights' | 'social' | 'more' | 'autopilot' | 'proposals' | 'followups';
type Bootstrap = { company: string; city: string; services: string[]; counts: { leads: number; qualified: number; proposals: number; followupsDue: number; won: number; pipelineValue: number }; activity: { id: string; event: string; at: string; name?: string; leadId?: string }[] };
const date = (v: string) => v ? new Date(v).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
const statusLabels: Record<LeadStatus, string> = { new: 'New', qualified: 'Qualified', contacted: 'Contacted', proposal: 'Proposal', negotiation: 'Negotiation', won: 'Won', lost: 'Lost' };
const nav: { id: Tab; icon: string; label: string }[] = [
  { id: 'overview', icon: 'overview', label: 'Home' }, { id: 'discover', icon: 'search', label: 'Discover' }, { id: 'leads', icon: 'users', label: 'Leads' }, { id: 'insights', icon: 'spark', label: 'Insights' }, { id: 'proposals', icon: 'file', label: 'Proposals' }, { id: 'followups', icon: 'clock', label: 'Follow-ups' }, { id: 'autopilot', icon: 'search', label: 'Autopilot' }, { id: 'social', icon: 'spark', label: 'Instagram' }, { id: 'more', icon: 'overview', label: 'More' }
];

function NavIcon({name}:{name:string}) {
  const paths: Record<string, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
    spark: <><path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    users: <><path d="M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20"/><circle cx="9.5" cy="7" r="3.5"/><path d="M17 11a3.5 3.5 0 0 0 0-7M21 20v-1.5a4 4 0 0 0-3-3.87"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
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
  const [apiOk, setApiOk] = useState<boolean | null>(null); const [query, setQuery] = useState(''); const [filter, setFilter] = useState('all');
  const [city, setCity] = useState('Pune, Maharashtra, India'); const [service, setService] = useState('AI Agents & Business Automation');
  const [industry, setIndustry] = useState('Clinics, hospitals, real estate, local businesses and SMEs'); const [found, setFound] = useState<Lead[]>([]);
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
    const [b, l, p, f, h, a] = await Promise.all([getBootstrap(), getLeads(), getProposals(), getFollowups(), health(), getAutopilot()]);
    setBootstrap(b); setLeads(l.leads); setProposals(p.proposals); setFollowups(f.followups); setApiOk(h.ok); setAutopilot(a.settings); setAutopilotRuns(a.runs); setAutopilotRunning(a.running); setMarketsText(a.settings.markets.join('\n'));
    if (b.services?.length && !b.services.includes(service)) setService(b.services[0]);
    if (b.services?.length && !proposalService) setProposalService(b.services[0]);
  }, [service, proposalService]);
  useEffect(() => { if (authed) refresh().catch(e => { setError(e.message); if (e.message.includes('Session expired')) { logout(); setAuthed(false); } }); }, [authed, refresh]);
  const counts = bootstrap?.counts;
  const filteredLeads = useMemo(() => leads.filter(l => (filter === 'all' || l.status === filter) && [l.name,l.industry,l.location,l.need].join(' ').toLowerCase().includes(query.toLowerCase())), [leads, filter, query]);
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
    setBusy(true); setError(''); setNotice(''); setFound([]);
    try { const r = await discover({ city, service, industry, count: 50 }); setFound(r.added); setNotice(`${r.added.length} new opportunities saved. Verify evidence before contacting.`); await refresh(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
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
    <main className="main"><header className="topbar"><div><div className="crumb">SHRIKANTAI INNOVATION <span>/</span> {(nav.find(n=>n.id===tab)?.label || (tab==='autopilot'?'AUTOPILOT':tab==='proposals'?'PROPOSALS':'FOLLOW-UPS')).toUpperCase()}</div><h1>{tab==='overview'?'Home':tab==='more'?'More tools':tab==='insights'?'Insights':tab==='social'?'Instagram agent':tab==='autopilot'?'Autopilot':tab==='discover'?'Discover businesses':tab==='leads'?'Your leads':tab==='proposals'?'Proposals':'Follow-ups'}</h1></div><div className="topActions"><div className="today">{new Date().toLocaleDateString('en-IN',{weekday:'short',day:'2-digit',month:'short'})}</div><div className="avatar">S</div></div></header>
      {error&&<div className="alert error">{error}<button onClick={()=>setError('')}>×</button></div>}{notice&&<div className="alert success">{notice}<button onClick={()=>setNotice('')}>×</button></div>}
      {tab==='overview'&&<>
        <section className="simpleWelcome"><div><div className="eyebrow">YOUR WORKSPACE</div><h2>Grow your business.<br/><em>One step at a time.</em></h2><p>Find potential customers, track conversations and follow up.</p><button className="primary" onClick={()=>setTab('discover')}>Find businesses <span>→</span></button></div></section>
        <div className="simpleStats"><div><strong>{counts?.leads??0}</strong><span>Leads</span></div><div><strong>{counts?.proposals??0}</strong><span>Proposals</span></div><div><strong>{counts?.followupsDue??0}</strong><span>Due follow-ups</span></div></div>
        <Priority />
        <section className="panel simpleNext"><div><div className="eyebrow">NEXT STEP</div><h3>What would you like to do?</h3></div><button className="simpleAction" onClick={()=>setTab('discover')}><span className="actionIcon"><NavIcon name="search"/></span><span><b>Find new businesses</b><small>Discover potential customers</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('leads')}><span className="actionIcon"><NavIcon name="users"/></span><span><b>View my leads</b><small>Manage your sales pipeline</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('more')}><span className="actionIcon"><NavIcon name="file"/></span><span><b>More tools</b><small>Proposals, reminders and autopilot</small></span><strong>→</strong></button></section>
      </>}
      {tab==='insights'&&<Growth />}
      {tab==='social'&&<Social />}
      {tab==='more'&&<section className="morePage"><div className="eyebrow">WORKSPACE TOOLS</div><h2>More tools</h2><p className="muted">Open a tool only when you need it.</p><button className="simpleAction" onClick={()=>setTab('proposals')}><span className="actionIcon"><NavIcon name="file"/></span><span><b>Proposals</b><small>Create and manage proposal drafts</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('followups')}><span className="actionIcon"><NavIcon name="clock"/></span><span><b>Follow-ups</b><small>Manage reminders and next actions</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('autopilot')}><span className="actionIcon"><NavIcon name="spark"/></span><span><b>Autopilot</b><small>Configure free business discovery</small></span><strong>→</strong></button><button className="simpleAction" onClick={()=>setTab('social')}><span className="actionIcon"><NavIcon name="spark"/></span><span><b>Instagram agent</b><small>Plan, approve and auto publish</small></span><strong>→</strong></button><button className="simpleAction" onClick={signOut}><span className="actionIcon">↪</span><span><b>Sign out</b><small>Leave your private workspace</small></span><strong>→</strong></button></section>}
      {tab==='autopilot'&&autopilot&&<>
        <section className="welcome autopilotWelcome"><div><div className="eyebrow">AUTONOMOUS GROWTH ENGINE</div><h2>Discover while<br/><em>you focus on delivery.</em></h2><p>Daily public-data business discovery across India and international markets. Every finding is saved to your CRM for review.</p><div className="welcomeActions"><button className="primary" onClick={executeAutopilot} disabled={busy||autopilotRunning}>{busy||autopilotRunning?'Running research…':'Run autopilot now ↗'}</button><span className={`autopilotState ${autopilot.enabled?'isOn':''}`}>{autopilot.enabled?'Scheduled autopilot enabled':'Scheduled autopilot paused'}</span></div></div><div className="welcomeOrb"><div className="orbCore">S<span>AI</span></div><div className="orbRing ring1"/><div className="orbRing ring2"/><div className="orbLabel">DAILY<br/>MARKET SCAN</div></div></section>
        <div className="metricGrid"><Metric label="Markets in rotation" value={autopilot.markets.length} hint="India + international" icon="◎"/><Metric label="Markets per run" value={autopilot.dailyTargets} hint="Rotating daily selection" icon="↻"/><Metric label="New leads last run" value={autopilotRuns[0]?.added??0} hint={autopilotRuns[0]?.status||'No run yet'} icon="＋"/><Metric label="Run history" value={autopilotRuns.length} hint="Most recent 30 runs" icon="◷"/></div>
        <section className="panel formPanel"><div className="panelHead"><div><div className="eyebrow">SCHEDULE & GUARDRAILS</div><h3>Autopilot settings</h3></div><label className="toggleLabel"><input type="checkbox" checked={autopilot.enabled} onChange={e=>updateAutopilot({enabled:e.target.checked})}/> Enable daily autopilot</label></div><p className="muted">Runs research only. It never sends emails, WhatsApp messages, calls, or proposals automatically.</p><div className="formGrid"><label>Daily run time (India time)<input type="time" value={autopilot.runAt} onChange={e=>setAutopilot({...autopilot,runAt:e.target.value})}/></label><label>Markets per daily run<select value={autopilot.dailyTargets} onChange={e=>setAutopilot({...autopilot,dailyTargets:Number(e.target.value)})}><option value={1}>1 market</option><option value={2}>2 markets</option><option value={3}>3 markets</option><option value={4}>4 markets</option><option value={5}>5 markets</option></select></label><label>Leads to research per market<select value={autopilot.countPerMarket} onChange={e=>setAutopilot({...autopilot,countPerMarket:Number(e.target.value)})}><option value={3}>3 prospects</option><option value={4}>4 prospects</option><option value={5}>5 prospects</option></select></label><label>Service to promote<select value={autopilot.service} onChange={e=>setAutopilot({...autopilot,service:e.target.value})}>{(bootstrap?.services||[autopilot.service]).map(s=><option key={s}>{s}</option>)}</select></label><label className="span2">Ideal customer industries<input value={autopilot.industry} onChange={e=>setAutopilot({...autopilot,industry:e.target.value})}/></label><label className="span2">Market rotation (one location per line)<textarea rows={6} value={marketsText} onChange={e=>setMarketsText(e.target.value)} placeholder={'Pune, India\nLondon, United Kingdom'}/></label></div><div className="inlineActions"><button className="secondary" disabled={busy} onClick={()=>updateAutopilot({runAt:autopilot.runAt,dailyTargets:autopilot.dailyTargets,countPerMarket:autopilot.countPerMarket,service:autopilot.service,industry:autopilot.industry,markets:marketsText.split('\n').map(x=>x.trim()).filter(Boolean)})}>Save settings</button><button className="primary" disabled={busy||autopilotRunning} onClick={executeAutopilot}>Run now ↗</button></div><div className="autopilotNote">Next scheduled scan: {autopilot.enabled?`${autopilot.runAt} ${autopilot.timezone} (best effort while the Render service is awake)`:'Enable the scheduler to activate daily scans.'} · Last run: {autopilot.lastRunAt?new Date(autopilot.lastRunAt).toLocaleString('en-IN'):'Never'}</div></section>
        <section className="panel"><div className="panelHead"><div><div className="eyebrow">EXECUTION LOG</div><h3>Recent autopilot runs</h3></div><span className="countPill">{autopilotRuns.length} runs</span></div>{autopilotRuns.length?autopilotRuns.map(run=><div className="autopilotRunRow" key={run.id}><div className="runStatusDot" data-status={run.status}/><div className="grow"><b>{new Date(run.startedAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</b><small>{run.report||run.markets.map(m=>`${m.city}: ${m.added} added`).join(' · ')||'No market details'}{run.errors.length?` · ${run.errors.length} issue(s)`:''}</small></div><span className={`status ${run.status==='completed'?'won':run.status==='failed'?'lost':'new'}`}>{run.status}</span><strong>{run.added} leads</strong></div>):<Empty title="No autopilot runs yet" text="Save your market rotation and run the first research cycle."/>}</section>
        <div className="disclaimer">Research signals are not confirmed buying intent. Verify each company, source, contact and need before outreach. Data © OpenStreetMap contributors. Daily scheduling on free hosting is best-effort: Render may sleep when idle, so a missed run starts when the service wakes again. Uses public OpenStreetMap data. No AI API key or paid billing is required. Public data may be incomplete; verify every prospect.</div>
      </>}
      {tab==='discover'&&<><section className="introStrip"><div className="introIcon">⌕</div><div><b>Find real businesses that may need your services.</b><p>Searches public OpenStreetMap business listings to find potential prospects. New findings are saved to your CRM; verify evidence before outreach.</p></div></section><section className="panel formPanel"><div className="eyebrow">FREE DISCOVERY SETTINGS</div><h3>Opportunity Hunter</h3><div className="formGrid"><label>Target geography<input value={city} onChange={e=>setCity(e.target.value)} placeholder="Pune, Maharashtra"/></label><label>Service to sell<select value={service} onChange={e=>setService(e.target.value)}>{(bootstrap?.services||[service]).map(s=><option key={s}>{s}</option>)}</select></label><label className="span2">Target industries / ideal customer<input value={industry} onChange={e=>setIndustry(e.target.value)} placeholder="Clinics, real estate firms, manufacturers…"/></label></div><div className="agentRun"><div><b>Find up to 50 verified businesses</b><small>OpenStreetMap data · duplicates filtered · CRM save</small></div><button className="primary" onClick={runDiscovery} disabled={busy||!city||!service}>{busy?'Verifying… 2–5 min':'Find businesses ↗'}</button></div></section>{found.length>0&&<section className="panel"><div className="panelHead"><h3>New opportunities saved</h3><span className="countPill">{found.length} added</span></div>{found.map(l=><LeadRow key={l.id} lead={l} onStatus={s=>act(()=>updateLead(l.id,{status:s}),'Status updated')} onOpen={()=>{setSelectedLead(l.id);setTab('leads');}}/>)}</section>}<div className="disclaimer">Research results are potential-fit signals, not confirmed buying intent. Verify each source and contact detail independently.</div></>}
      {tab==='leads'&&<><div className="toolbar"><div className="searchBox"><span>⌕</span><input placeholder="Search business, industry or need…" value={query} onChange={e=>setQuery(e.target.value)}/></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All statuses</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div><section className="panel"><div className="panelHead"><div><div className="eyebrow">YOUR SALES PIPELINE</div><h3>{filteredLeads.length} prospects</h3></div><button className="secondary smallButton" onClick={()=>setTab('discover')}>+ Discover leads</button></div>{filteredLeads.length?filteredLeads.map(l=><LeadRow key={l.id} lead={l} onStatus={s=>act(()=>updateLead(l.id,{status:s}),'Status updated')} onOpen={()=>{setSelectedLead(l.id);setProposalService(bootstrap?.services?.[0]||'AI Automation');setTab('proposals');}} onDelete={()=>{if(window.confirm(`Delete ${l.name}? Its follow-ups are removed too.`))act(()=>deleteLead(l.id),'Lead deleted');}}/>):<Empty title="No leads yet" text="Run Opportunity Hunter or add your first prospect manually."/>}</section><section className="panel formPanel"><div className="eyebrow">MANUAL CRM ENTRY</div><h3>Add a business prospect</h3><div className="formGrid"><label>Business name *<input value={newLead.name} onChange={e=>setNewLead({...newLead,name:e.target.value})}/></label><label>Website<input value={newLead.website} onChange={e=>setNewLead({...newLead,website:e.target.value})}/></label><label>Industry<input value={newLead.industry} onChange={e=>setNewLead({...newLead,industry:e.target.value})}/></label><label>Location<input value={newLead.location} onChange={e=>setNewLead({...newLead,location:e.target.value})}/></label><label>Email<input value={newLead.email} onChange={e=>setNewLead({...newLead,email:e.target.value})}/></label><label>Source URL<input value={newLead.sourceUrl} onChange={e=>setNewLead({...newLead,sourceUrl:e.target.value})}/></label><label className="span2">Potential need / notes<textarea value={newLead.need} onChange={e=>setNewLead({...newLead,need:e.target.value})}/></label></div><button className="primary" disabled={busy||!newLead.name.trim()} onClick={()=>act(async()=>{await createLead(newLead);setNewLead({name:'',website:'',industry:'',location:'Pune',email:'',need:'',sourceUrl:''});},'Prospect added to CRM')}>Save prospect ↗</button></section></>}
      {tab==='proposals'&&<><section className="panel formPanel"><div className="eyebrow">PROPOSAL STUDIO · FREE TEMPLATE</div><h3>Build a tailored proposal</h3><p className="muted">Choose a saved prospect and service. A local template creates an editable draft with unknowns clearly left for your review. No API is used.</p><div className="formGrid"><label>Prospect<select value={selectedLead} onChange={e=>setSelectedLead(e.target.value)}><option value="">Select a lead</option>{leads.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Service<select value={proposalService} onChange={e=>setProposalService(e.target.value)}>{(bootstrap?.services||[]).map(s=><option key={s}>{s}</option>)}</select></label><label className="span2">Introductory offer<input value={offer} onChange={e=>setOffer(e.target.value)}/></label></div><button className="primary" disabled={busy||!selectedLead||!proposalService} onClick={makeProposal}>{busy?'Drafting proposal…':'Create proposal draft ↗'}</button></section>{proposalText&&<section className="panel"><div className="panelHead"><h3>Latest proposal draft</h3><button className="textButton" onClick={()=>navigator.clipboard.writeText(proposalText)}>Copy text ↗</button></div><textarea className="proposalEditor" value={proposalText} onChange={e=>setProposalText(e.target.value)}/><div className="inlineActions"><button className="secondary" onClick={()=>act(()=>updateProposal(proposalId,{content:proposalText}),'Proposal draft saved',false)}>Save edits</button><button className="primary" onClick={()=>act(()=>updateProposal(proposalId,{content:proposalText,status:'approved'}),'Marked approved. Send it yourself after final checks.',false)}>Approve draft</button></div></section>}<section className="panel"><div className="panelHead"><div><div className="eyebrow">PROPOSAL LIBRARY</div><h3>Saved proposals</h3></div><span className="countPill">{proposals.length}</span></div>{proposals.length?proposals.map(p=><div className="proposalRow" key={p.id}><div className="proposalGlyph">▤</div><div className="grow"><b>{p.leadName}</b><small>{p.service} · {date(p.createdAt)}</small></div><span className={`status ${p.status}`}>{p.status}</span><button className="textButton" onClick={()=>{setProposalId(p.id);setProposalText(p.content);}}>Open</button></div>):<Empty title="No proposals created" text="Generate your first personalized proposal above."/>}</section></>}
      {tab==='followups'&&<><section className="panel formPanel"><div className="eyebrow">NEVER DROP A CONVERSATION</div><h3>Schedule a follow-up</h3><div className="formGrid"><label>Prospect<select value={followLead} onChange={e=>setFollowLead(e.target.value)}><option value="">Select a lead</option>{leads.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select></label><label>Due date & time<input type="datetime-local" value={followDate} onChange={e=>setFollowDate(e.target.value)}/></label><label className="span2">Next action<input value={followNote} onChange={e=>setFollowNote(e.target.value)}/></label></div><button className="primary" disabled={busy||!followLead||!followDate} onClick={()=>act(()=>createFollowup(followLead,new Date(followDate).toISOString(),followNote),'Follow-up scheduled')}>Schedule reminder ↗</button></section><section className="panel"><div className="panelHead"><h3>Follow-up queue</h3><span className="countPill">{followups.filter(f=>!f.done).length} open</span></div>{followups.length?followups.map(f=><div className={`followRow ${f.done?'completed':''}`} key={f.id}><button className="checkCircle" onClick={()=>act(()=>updateFollowup(f.id,!f.done),f.done?'Reopened follow-up':'Follow-up completed')}>{f.done?'✓':''}</button><div className="grow"><b>{f.leadName}</b><small>{f.note}</small></div><time>{new Date(f.dueAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</time><span className={`status ${f.done?'won':new Date(f.dueAt)<new Date()?'lost':'new'}`}>{f.done?'Done':new Date(f.dueAt)<new Date()?'Overdue':'Upcoming'}</span></div>):<Empty title="No follow-ups scheduled" text="Add a reminder so promising prospects don't go cold."/>}</section></>}
      <footer className="footer">SHRIKANTAI INNOVATION · PUNE <span>Built for focused, human-led growth.</span></footer>
    </main>
    <nav className="mobileNav" aria-label="Main navigation">
      {(['overview','leads','discover','insights','more'] as Tab[]).map(id=>{const n=nav.find(item=>item.id===id)!;return <button key={n.id} className={`mobileNavItem ${tab===n.id?'active':''} ${id==='discover'?'discoverNav':''}`} aria-current={tab===n.id?'page':undefined} onClick={()=>setTab(n.id)}><span className="mobileNavIcon"><NavIcon name={n.icon}/></span><small>{n.label}</small></button>;})}
    </nav>
  </div>;
}

function Metric({label,value,hint,icon}:{label:string;value:string|number;hint:string;icon:string}){return <div className="metric"><div className="metricTop"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{hint}</small></div>}
function Empty({title,text}:{title:string;text:string}){return <div className="empty"><div>◎</div><b>{title}</b><p>{text}</p></div>}

function LeadRow({lead,onStatus,onOpen,onDelete}:{lead:Lead;onStatus:(s:LeadStatus)=>void;onOpen:()=>void;onDelete?:()=>void}) {
  const phone = (lead.phone || '').replace(/\D/g, '');
  const waNumber = phone.length === 10 ? `91${phone}` : phone;
  const subject = `A business growth idea for ${lead.name}`;

  const details = [
    lead.industry ? `Industry: ${lead.industry}` : '',
    lead.need ? `Your potential requirement: ${lead.need}` : ''
  ].filter(Boolean).join('\n');

  const emailBody = `Hello ${lead.name} team,

Greetings from ShrikantAI Innovation.

We help businesses improve their digital presence and streamline operations through technology solutions.

${details ? `${details}\n\n` : ''}I would love to understand your requirements and explore whether we can help your business grow.

Would you be available for a brief discussion?

Regards,
ShrikantAI Innovation
hello.shrikantai@gmail.com
WhatsApp: +91 7066100748`;

  const whatsappBody = `Hello ${lead.name} team! 

Greetings from ShrikantAI Innovation.

We help businesses with digital growth, software development and AI automation.

${details ? `${details}\n\n` : ''}Would you be open to a brief discussion about your business requirements?

Regards,
ShrikantAI Innovation`;

  const emailUrl = `mailto:${lead.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`;
  const whatsappUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(whatsappBody)}`;

  return (
    <div className="leadRow">
      <div className="leadAvatar">{lead.name.slice(0,1).toUpperCase()}</div>

      <div className="leadMain">
        <div className="leadTitle">
          <b>{lead.name}</b>
          <span className="fit">{lead.fitScore}% fit</span>
          {lead.verifiedAt && <span className="fit">✓ Website verified</span>}
        </div>

        <small>{[lead.industry,lead.location].filter(Boolean).join(' · ') || 'Business prospect'}</small>
        <p>{lead.need || lead.evidence || 'No need or evidence added yet.'}</p>

        <div className="leadLinks">
          {lead.website && <a href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer">Website ↗</a>}
          {lead.sourceUrl && <a href={lead.sourceUrl} target="_blank" rel="noreferrer">Evidence ↗</a>}
          {lead.email && <a href={`mailto:${lead.email}`}>{lead.email}</a>}
          {lead.phone && <span>{lead.phone}</span>}
        </div>

        <div className="leadContactActions">
          <a className={`contactButton emailContact ${!lead.email ? 'disabled' : ''}`}
             href={lead.email ? emailUrl : undefined}>
            <span>✉</span> Email
          </a>

          <a className={`contactButton whatsappContact ${!waNumber ? 'disabled' : ''}`}
             href={waNumber ? whatsappUrl : undefined}
             target="_blank"
             rel="noreferrer">
            <span>◉</span> WhatsApp
          </a>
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
