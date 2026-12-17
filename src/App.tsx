import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createFollowup, createLead, createProposal, deleteLead, getBootstrap,
  getFollowups, getLeads, getProposals, health, isLoggedIn,
  login, logout, updateFollowup, updateLead, updateProposal, getAutopilot, saveAutopilot, runAutopilotNow
} from './lib/api';
import type { Followup, Lead, LeadStatus, Proposal, AutopilotSettings, AutopilotRun } from './lib/api';
import './App.css';
import './DesignSystem.css';
import DiscoverChat from './DiscoverChat';
import './Home.css';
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

const dockIcons: Record<string, string> = {
  overview: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h4.5v-5.5h4v5.5h4.5V10',
  leads: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c0-3.6 2.9-6 6.5-6s6.500 2.400 6.500 6M16 4.500a3.200 3.200 0 0 1 0 6.200M18 14.500c2.100.800 3.500 2.800 3.500 5.500',
  discover: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l4.500 4.500M11 8v6M8 11h6',
  insights: 'M4 20V11M10 20V4M16 20v-6M22 20H2',
  more: 'M4 7h16M4 12h16M4 17h10',
};

export default function App() {
  const [authed, setAuthed] = useState(isLoggedIn());
  const [tab, setTab] = useState<Tab>('overview');
  const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null); const [leads, setLeads] = useState<Lead[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]); const [followups, setFollowups] = useState<Followup[]>([]);
  const [limit, setLimit] = useState(15);
  const [apiOk, setApiOk] = useState<boolean | null>(null); const [query, setQuery] = useState(''); const [filter, setFilter] = useState('all');
  const [service, setService] = useState('AI Agents & Business Automation');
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
      {tab==='overview'&&<div className="home">
        <div className="summary"><p>{counts?.followupsDue?`${counts.followupsDue} follow-up${counts.followupsDue===1?'':'s'} due today`:'No follow-ups due today'}</p><button className="primary" onClick={()=>setTab(counts?.followupsDue?'followups':'discover')}>{counts?.followupsDue?'See follow-ups':'Find businesses'}</button></div>
        <dl className="tally"><div><dt>Prospects</dt><dd>{counts?.leads??0}</dd></div><div><dt>Proposals</dt><dd>{counts?.proposals??0}</dd></div><div><dt>Deals won</dt><dd>{counts?.won??0}</dd></div><div><dt>Follow-ups</dt><dd>{counts?.followupsDue??0}</dd></div></dl>
        <div className="homePriority"><Priority leads={leads} /></div>
      </div>}
      {tab==='insights'&&<Growth />}
      {tab==='social'&&<Social />}
      {tab==='more'&&<section className="morePage"><button className="simpleAction" onClick={()=>setTab('proposals')}><span className="actionIcon"><NavIcon name="file"/></span><span><b>Proposals</b><small>{proposals.length} drafts</small></span><strong>›</strong></button><button className="simpleAction" onClick={()=>setTab('followups')}><span className="actionIcon"><NavIcon name="clock"/></span><span><b>Follow-ups</b><small>{counts?.followupsDue?`${counts.followupsDue} due today`:'Nothing due today'}</small></span><strong>›</strong></button><button className="simpleAction" onClick={()=>setTab('autopilot')}><span className="actionIcon"><NavIcon name="spark"/></span><span><b>Autopilot</b><small>{autopilot?.enabled?`Runs daily at ${autopilot.runAt}`:'Paused'}</small></span><strong>›</strong></button><button className="simpleAction" onClick={()=>setTab('social')}><span className="actionIcon"><NavIcon name="spark"/></span><span><b>Instagram agent</b><small>Plan, approve and auto publish</small></span><strong>›</strong></button><button className="simpleAction signOut" onClick={signOut}><span className="actionIcon">↪</span><span><b>Sign out</b></span><strong>›</strong></button></section>}
      {tab==='autopilot'&&autopilot&&<>
        <section className="panel pilot">
          <label className="pilotSwitch"><span><b>{autopilot.enabled?'Autopilot is on':'Autopilot is off'}</b><small>{autopilot.enabled?`Finds new businesses daily at ${autopilot.runAt}`:'Turn on to find new businesses daily'}</small></span><input type="checkbox" role="switch" checked={autopilot.enabled} disabled={busy} onChange={e=>updateAutopilot({enabled:e.target.checked})}/></label>
          <p>{autopilotRuns.length?`Last run added ${autopilotRuns[0].added} leads (${autopilotRuns[0].status}).`:'No runs yet.'}</p>
          <button className="primary" onClick={executeAutopilot} disabled={busy||autopilotRunning}>{busy||autopilotRunning?'Running…':'Run now'}</button>
          <small>Research only. It never sends messages or proposals.</small>
        </section>
        <details className="panel pilotMore"><summary>Settings</summary><div className="formGrid"><label>Daily run time (India time)<input type="time" value={autopilot.runAt} onChange={e=>setAutopilot({...autopilot,runAt:e.target.value})}/></label><label>Markets per daily run<select value={autopilot.dailyTargets} onChange={e=>setAutopilot({...autopilot,dailyTargets:Number(e.target.value)})}><option value={1}>1 market</option><option value={2}>2 markets</option><option value={3}>3 markets</option><option value={4}>4 markets</option><option value={5}>5 markets</option></select></label><label>Leads to research per market<select value={autopilot.countPerMarket} onChange={e=>setAutopilot({...autopilot,countPerMarket:Number(e.target.value)})}><option value={3}>3 prospects</option><option value={4}>4 prospects</option><option value={5}>5 prospects</option></select></label><label>Service to promote<select value={autopilot.service} onChange={e=>setAutopilot({...autopilot,service:e.target.value})}>{(bootstrap?.services||[autopilot.service]).map(s=><option key={s}>{s}</option>)}</select></label><label className="span2">Ideal customer industries<input value={autopilot.industry} onChange={e=>setAutopilot({...autopilot,industry:e.target.value})}/></label><label className="span2">Market rotation (one location per line)<textarea rows={6} value={marketsText} onChange={e=>setMarketsText(e.target.value)} placeholder={'Pune, India\nLondon, United Kingdom'}/></label></div><div className="inlineActions"><button className="secondary" disabled={busy} onClick={()=>updateAutopilot({runAt:autopilot.runAt,dailyTargets:autopilot.dailyTargets,countPerMarket:autopilot.countPerMarket,service:autopilot.service,industry:autopilot.industry,markets:marketsText.split('\n').map(x=>x.trim()).filter(Boolean)})}>Save settings</button></div><div className="autopilotNote">Next scheduled scan: {autopilot.enabled?`${autopilot.runAt} ${autopilot.timezone} (best effort while the Render service is awake)`:'Enable the scheduler to activate daily scans.'} · Last run: {autopilot.lastRunAt?new Date(autopilot.lastRunAt).toLocaleString('en-IN'):'Never'}</div></details>
        <details className="panel pilotMore"><summary>Past runs ({autopilotRuns.length})</summary>{autopilotRuns.length?autopilotRuns.map(run=><div className="autopilotRunRow" key={run.id}><div className="runStatusDot" data-status={run.status}/><div className="grow"><b>{new Date(run.startedAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</b><small>{run.report||run.markets.map(m=>`${m.city}: ${m.added} added`).join(' · ')||'No market details'}{run.errors.length?` · ${run.errors.length} issue(s)`:''}</small></div><span className={`status ${run.status==='completed'?'won':run.status==='failed'?'lost':'new'}`}>{run.status}</span><strong>{run.added} leads</strong></div>):<Empty title="No autopilot runs yet" text="Save your market rotation and run the first research cycle."/>}</details>
        <div className="disclaimer">Research signals are not confirmed buying intent. Verify each company, source, contact and need before outreach. Data © OpenStreetMap contributors. Daily scheduling on free hosting is best-effort: Render may sleep when idle, so a missed run starts when the service wakes again. Uses public OpenStreetMap data. No AI API key or paid billing is required. Public data may be incomplete; verify every prospect.</div>
      </>}
      <div hidden={tab!=='discover'}><DiscoverChat services={bootstrap?.services||[]} service={service} setService={setService} onDone={refresh} onView={()=>setTab('leads')}/></div>
      {tab==='leads'&&<><div className="toolbar"><div className="searchBox"><span>⌕</span><input placeholder="Search business, industry or need…" value={query} onChange={e=>{setQuery(e.target.value);setLimit(15)}}/></div><select value={filter} onChange={e=>{setFilter(e.target.value);setLimit(15)}}><option value="all">All statuses</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></div><details className="panel addLead"><summary>+ Add business</summary><div className="formGrid"><label>Business name *<input value={newLead.name} onChange={e=>setNewLead({...newLead,name:e.target.value})}/></label><label>Website<input value={newLead.website} onChange={e=>setNewLead({...newLead,website:e.target.value})}/></label><label>Industry<input value={newLead.industry} onChange={e=>setNewLead({...newLead,industry:e.target.value})}/></label><label>Location<input value={newLead.location} onChange={e=>setNewLead({...newLead,location:e.target.value})}/></label><label>Email<input value={newLead.email} onChange={e=>setNewLead({...newLead,email:e.target.value})}/></label><label>Source URL<input value={newLead.sourceUrl} onChange={e=>setNewLead({...newLead,sourceUrl:e.target.value})}/></label><label className="span2">Potential need / notes<textarea value={newLead.need} onChange={e=>setNewLead({...newLead,need:e.target.value})}/></label></div><button className="primary" disabled={busy||!newLead.name.trim()} onClick={()=>act(async()=>{await createLead(newLead);setNewLead({name:'',website:'',industry:'',location:'Pune',email:'',need:'',sourceUrl:''});},'Prospect added to CRM')}>Save prospect</button></details><section className="panel"><div className="panelHead"><div><div className="eyebrow">YOUR SALES PIPELINE</div><h3>{filteredLeads.length} prospects</h3></div><button className="secondary smallButton" onClick={()=>setTab('discover')}>+ Discover leads</button></div>{filteredLeads.length?filteredLeads.slice(0,limit).map(l=><LeadRow key={l.id} lead={l} onStatus={s=>act(()=>updateLead(l.id,{status:s}),'Status updated')} onOpen={()=>{setSelectedLead(l.id);setProposalService(bootstrap?.services?.[0]||'AI Automation');setTab('proposals');}} onDelete={()=>{if(window.confirm(`Delete ${l.name}? Its follow-ups are removed too.`))act(()=>deleteLead(l.id),'Lead deleted');}}/>):<Empty title="No leads yet" text="Run Opportunity Hunter or add your first prospect manually."/>}{filteredLeads.length>limit&&<button className="secondary showMore" onClick={()=>setLimit(n=>n+15)}>Show more ({filteredLeads.length-limit} left)</button>}</section></>}
      {tab==='proposals'&&<div className="follow">
        <section className="panel prop"><div className="followForm">
          <select aria-label="Lead" value={selectedLead} onChange={e=>setSelectedLead(e.target.value)}><option value="">Who is this proposal for?</option>{leads.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <details className="propMore"><summary>Change service or offer</summary><div className="followForm">
            <select aria-label="Service" value={proposalService} onChange={e=>setProposalService(e.target.value)}>{(bootstrap?.services||[]).map(x=><option key={x}>{x}</option>)}</select>
            <input aria-label="Offer" value={offer} onChange={e=>setOffer(e.target.value)}/>
          </div></details>
          <button className="primary" disabled={busy||!selectedLead||!proposalService} onClick={makeProposal}>{busy?'Writing…':'Create proposal'}</button>
        </div></section>
        {proposalText&&<section className="panel prop">
          <textarea className="propText" aria-label="Proposal draft" value={proposalText} onChange={e=>setProposalText(e.target.value)}/>
          <div className="rowActions">
            {(()=>{const lead=leads.find(l=>l.id===proposals.find(x=>x.id===proposalId)?.leadId);const n=(lead?.phone||'').replace(/\D/g,'');return n?<a className="go" target="_blank" rel="noreferrer" href={`https://wa.me/${n.length===10?`91${n}`:n}?text=${encodeURIComponent(proposalText)}`}>Send on WhatsApp</a>:null;})()}
            <button onClick={()=>act(()=>navigator.clipboard.writeText(proposalText),'Copied',false)}>Copy</button>
            <button disabled={busy} onClick={()=>act(()=>updateProposal(proposalId,{content:proposalText}),'Proposal draft saved')}>Save</button>
            <button disabled={busy} onClick={()=>act(()=>updateProposal(proposalId,{content:proposalText,status:'approved'}),'Marked approved')}>Approve</button>
          </div>
        </section>}
        {proposals.length?<section className="panel followList">{proposals.map(x=><button className="propRow" key={x.id} onClick={()=>{setProposalId(x.id);setProposalText(x.content);window.scrollTo({top:0,behavior:'smooth'});}}><span><b>{x.leadName}</b><small>{x.service}, {date(x.createdAt)}</small></span><em>{x.status}</em></button>)}</section>:<Empty title="No proposals yet" text="Choose a lead to write your first one."/>}
      </div>}
      {tab==='followups'&&<div className="follow">
        <details className="panel pilotMore" open={!followups.some(f=>!f.done)}><summary>+ New reminder</summary><div className="followForm">
          <select aria-label="Lead" value={followLead} onChange={e=>setFollowLead(e.target.value)}><option value="">Choose a lead</option>{leads.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
          <div className="chips" role="group" aria-label="When">{([['Tomorrow',1],['In 3 days',3],['Next week',7]] as const).map(([label,days])=>{const d=new Date();d.setDate(d.getDate()+days);d.setHours(11,0,0,0);const v=new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);return <button key={label} aria-pressed={followDate===v} onClick={()=>setFollowDate(v)}>{label}</button>;})}</div>
          <input type="datetime-local" aria-label="Date and time" value={followDate} onChange={e=>setFollowDate(e.target.value)}/>
          <input aria-label="What to do" value={followNote} onChange={e=>setFollowNote(e.target.value)}/>
          <button className="primary" disabled={busy||!followLead||!followDate} onClick={()=>act(async()=>{await createFollowup(followLead,new Date(followDate).toISOString(),followNote);setFollowLead('');setFollowDate('');},'Follow-up scheduled')}>Set reminder</button>
        </div></details>
        {followups.length?<section className="panel followList">{[...followups].sort((x,y)=>Number(x.done)-Number(y.done)||+new Date(x.dueAt)-+new Date(y.dueAt)).map(f=>{const late=!f.done&&new Date(f.dueAt)<new Date();return <div className={`task ${f.done?'done':''}`} key={f.id}><button aria-label={f.done?`Reopen ${f.leadName}`:`Mark ${f.leadName} done`} disabled={busy} onClick={()=>act(()=>updateFollowup(f.id,!f.done),f.done?'Reopened follow-up':'Follow-up completed')}>{f.done?'✓':''}</button><div><b>{f.leadName}</b><small>{f.note}</small><time className={late?'late':''}>{late?'Overdue, ':''}{new Date(f.dueAt).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}</time></div></div>;})}</section>:<Empty title="No reminders yet" text="Add one so a good lead doesn't go cold."/>}
      </div>}
      <footer className="footer">SHRIKANTAI INNOVATION · PUNE <span>Built for focused, human-led growth.</span></footer>
    </main>
    <nav className="mobileNav" aria-label="Main navigation">
      {(['overview','leads','discover','insights','more'] as Tab[]).map(id=>{const n=nav.find(item=>item.id===id)!;return <button key={n.id} className={`mobileNavItem ${tab===n.id?'active':''} ${id==='discover'?'discoverNav':''}`} aria-current={tab===n.id?'page':undefined} onClick={()=>setTab(n.id)}><span className="mobileNavIcon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={dockIcons[n.id]}/></svg></span><small>{n.label}</small></button>;})}
    </nav>
  </div>;
}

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
    <details className="leadItem" name="lead">
      <summary>
        <span className="leadAvatar">{lead.name.slice(0,1).toUpperCase()}</span>
        <span className="leadName"><b>{lead.name}</b><small>{[statusLabels[lead.status], lead.location].filter(Boolean).join(', ')}</small></span>
        <span className="leadScore">{lead.fitScore}%</span>
      </summary>
      <div className="leadBody">
        <p>{lead.need || lead.evidence || 'No need or evidence added yet.'}</p>
        <div className="rowActions">
          {waNumber && <a className="go" href={whatsappUrl} target="_blank" rel="noreferrer">WhatsApp</a>}
          {phone && <a href={`tel:${lead.phone}`}>Call</a>}
          {lead.email && <a href={emailUrl}>Email</a>}
          <button onClick={onOpen}>Proposal</button>
        </div>
        <div className="leadLinks">
          {lead.website && <a href={lead.website.startsWith('http') ? lead.website : `https://${lead.website}`} target="_blank" rel="noreferrer">Website</a>}
          {lead.sourceUrl && <a href={lead.sourceUrl} target="_blank" rel="noreferrer">Evidence</a>}
          {lead.verifiedAt && <span>Website verified</span>}
        </div>
        <div className="leadFoot">
          <select aria-label={`Status of ${lead.name}`} value={lead.status} onChange={e=>onStatus(e.target.value as LeadStatus)}>
            {Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
          </select>
          {onDelete && <button className="dangerText" onClick={onDelete}>Delete</button>}
        </div>
      </div>
    </details>
  );
}
