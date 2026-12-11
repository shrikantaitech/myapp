import { useEffect, useMemo, useState } from 'react';
import { login, automate, getHealth, logout, type Health } from './lib/api';
import './App.css';

type Task = 'summarize' | 'extract' | 'email' | 'classify';
const TASKS: { id: Task; icon: string; title: string; desc: string }[] = [
  { id: 'summarize', icon: '✳', title: 'Smart summary', desc: 'Turn long content into clear decisions' },
  { id: 'extract', icon: '⌘', title: 'Data extraction', desc: 'Find entities, dates and action items' },
  { id: 'email', icon: '↗', title: 'Email composer', desc: 'Create polished business replies' },
  { id: 'classify', icon: '◈', title: 'Priority analysis', desc: 'Understand topic, urgency and sentiment' },
];
const SAMPLE = 'Please call Rahul at 9876543210 or mail rahul@example.com about invoice 4471. His PAN is ABCDE1234F. Payment is due Friday and he needs a confirmation today.';
type HistoryItem = { id: number; task: Task; input: string; output: string; time: string };

export default function App() {
  const [tab, setTab] = useState<'overview' | 'workspace' | 'security'>('overview');
  const [authed, setAuthed] = useState(Boolean(sessionStorage.getItem('sai_token')));
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');
  const [task, setTask] = useState<Task>('summarize');
  const [text, setText] = useState('');
  const [out, setOut] = useState('');
  const [redacted, setRedacted] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [health, setHealth] = useState<Health>({ status: 'checking' });
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try { const h = await getHealth(); if (active) setHealth(h); }
      catch { if (active) setHealth({ status: 'offline' }); }
    };
    void check();
    const timer = window.setInterval(check, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const selectedTask = useMemo(() => TASKS.find(t => t.id === task)!, [task]);
  const doLogin = async () => {
    setErr(''); setBusy(true);
    try { await login(user.trim(), pw); setAuthed(true); setPw(''); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const run = async () => {
    setBusy(true); setOut(''); setErr(''); setRedacted(false); setCopied(false);
    try {
      const r = await automate(task, text);
      setOut(r.result); setRedacted(Boolean(r.redacted));
      setHistory(old => [{ id: Date.now(), task, input: text, output: r.result, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }, ...old].slice(0, 8));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const signOut = () => { logout(); setAuthed(false); setOut(''); setText(''); setErr(''); setTab('overview'); };
  const copy = async () => {
    try { await navigator.clipboard.writeText(out); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    catch { setErr('Clipboard is unavailable on this device.'); }
  };
  const loadHistory = (item: HistoryItem) => { setTask(item.task); setText(item.input); setOut(item.output); setTab('workspace'); };

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand-lockup"><div className="brand-mark">S<span>✳</span></div><div><b>ShrikantAI</b><small>INNOVATION STUDIO</small></div></div>
      <div className="side-label">WORKSPACE</div>
      <button className={`side-link ${tab === 'overview' ? 'active' : ''}`} onClick={() => setTab('overview')}><span>▦</span> Overview</button>
      <button className={`side-link ${tab === 'workspace' ? 'active' : ''}`} onClick={() => setTab('workspace')}><span>✧</span> AI Workspace</button>
      <button className={`side-link ${tab === 'security' ? 'active' : ''}`} onClick={() => setTab('security')}><span>⬡</span> Trust &amp; Security</button>
      <div className="sidebar-bottom"><div className="status-line"><i className={health.status === 'online' ? 'live' : ''}/><span>API {health.status === 'online' ? 'operational' : health.status === 'checking' ? 'checking' : 'unavailable'}</span></div><small>Built for focused work.</small></div>
    </aside>

    <main className="main">
      <header className="topbar"><div className="mobile-brand"><div className="brand-mark">S<span>✳</span></div><b>ShrikantAI</b></div><div className="crumb">Studio <span>/</span> {tab === 'overview' ? 'Overview' : tab === 'workspace' ? 'AI Workspace' : 'Trust & Security'}</div><div className="top-actions"><span className="secure-chip"><i/> Secure environment</span>{authed && <button className="avatar" onClick={signOut} title="Sign out">{user.slice(0,1).toUpperCase() || 'A'}</button>}</div></header>

      {tab === 'overview' && <div className="page">
        <div className="welcome-row"><div><div className="kicker">PRIVATE AI WORKSPACE <span className="kicker-dot"/></div><h1>Make information<br/><em>work for you.</em></h1><p className="subhead">A secure, focused toolkit for turning business information into useful outcomes.</p></div><div className="orb-wrap"><div className="orb"><span>✳</span></div><div className="orb-caption">INTELLIGENCE, WITH INTENTION</div></div></div>
        <section className="hero-panel"><div className="hero-copy"><span className="panel-tag">YOUR AI COMMAND CENTRE</span><h2>Less busywork.<br/>More forward motion.</h2><p>Summarise, structure and act on your information with privacy controls built into the workflow.</p><button className="primary-btn" onClick={() => setTab('workspace')}>Open AI workspace <span>↗</span></button></div><div className="hero-art"><div className="art-ring ring-a"/><div className="art-ring ring-b"/><div className="art-core">S<span>✳</span></div><div className="float-card float-one"><b>01</b><span>Understand</span></div><div className="float-card float-two"><b>02</b><span>Transform</span></div><div className="float-card float-three"><b>03</b><span>Take action</span></div></div></section>
        <div className="section-head"><div><span className="eyebrow">CAPABILITIES</span><h3>One workspace. Four ways to move faster.</h3></div><span className="muted-note">Designed for practical work</span></div>
        <div className="cap-grid">{TASKS.map((t, i) => <button className="cap-card" key={t.id} onClick={() => { setTask(t.id); setTab('workspace'); }}><div className="cap-top"><span className="cap-icon">{t.icon}</span><span className="cap-index">0{i+1}</span></div><b>{t.title}</b><p>{t.desc}</p><span className="cap-arrow">↗</span></button>)}</div>
        <div className="bottom-grid"><section className="info-panel"><span className="eyebrow">PRIVACY BY DESIGN</span><h3>Your data stays under control.</h3><p>Personal identifiers are masked on the server before text is sent to the AI provider. API credentials remain server-side.</p><button className="text-btn" onClick={() => setTab('security')}>Explore security controls <span>→</span></button></section><section className="info-panel status-panel"><span className="eyebrow">LIVE SERVICE STATUS</span><div className="status-big"><span className={health.status === 'online' ? 'pulse' : 'pulse muted-pulse'}/>{health.status === 'online' ? 'All systems operational' : health.status === 'checking' ? 'Checking connection' : 'Service unavailable'}</div><p>{health.status === 'online' ? `API responded successfully${health.time ? ` at ${new Date(health.time).toLocaleTimeString()}` : ''}.` : 'The app cannot currently confirm a connection to the backend.'}</p><span className="service-foot">AUTO-REFRESH · 30 SECONDS</span></section></div>
      </div>}

      {tab === 'workspace' && <div className="page workspace-page">
        <div className="page-intro"><div className="kicker">AI WORKSPACE</div><h1>Turn a task into<br/><em>clear output.</em></h1><p className="subhead">Choose a workflow, add your content and let the assistant handle the first pass.</p></div>
        {!authed ? <section className="login-panel"><div className="login-symbol">✳</div><span className="eyebrow">AUTHORISED ACCESS</span><h2>Welcome back.</h2><p>Sign in to use your private AI workspace.</p>{err && <div className="alert error">{err}</div>}<form onSubmit={e => { e.preventDefault(); void doLogin(); }}><label>USERNAME</label><input value={user} onChange={e => setUser(e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="username" placeholder="Enter your username"/><label>PASSWORD</label><input value={pw} onChange={e => setPw(e.target.value)} type="password" autoComplete="current-password" placeholder="Enter your password"/><button className="primary-btn full" disabled={busy || !user.trim() || !pw}>{busy ? 'Verifying access…' : 'Sign in securely'} <span>→</span></button></form><small className="login-foot">Protected session · Credentials verified by your server</small></section> :
        <div className="work-layout"><section className="work-panel"><div className="panel-heading"><div><span className="eyebrow">STEP 01 · SELECT WORKFLOW</span><h2>What do you need done?</h2></div><span className="step-count">01 / 02</span></div><div className="task-list">{TASKS.map(t => <button key={t.id} className={`task-option ${task === t.id ? 'selected' : ''}`} onClick={() => setTask(t.id)}><span className="task-icon">{t.icon}</span><span className="task-meta"><b>{t.title}</b><small>{t.desc}</small></span><span className="radio-dot"/></button>)}</div><div className="panel-heading input-heading"><div><span className="eyebrow">STEP 02 · ADD YOUR CONTENT</span><h2>Give it some context.</h2></div><span className="char-count">{text.length.toLocaleString()} / 8,000</span></div><textarea className="content-input" maxLength={8000} value={text} onChange={e => setText(e.target.value)} placeholder="Paste an email, notes, report or any text you want to work with…"/><div className="input-tools"><button className="text-btn" onClick={() => setText(SAMPLE)}>↳ Load sample</button><button className="text-btn" onClick={() => { setText(''); setOut(''); setErr(''); }}>Clear input</button></div>{err && <div className="alert error">{err}</div>}<button className="primary-btn full run-btn" onClick={() => void run()} disabled={busy || !text.trim()}>{busy ? <><span className="spinner"/> Processing securely…</> : <>Run {selectedTask.title.toLowerCase()} <span>✦</span></>}</button><div className="privacy-hint">⬡ Sensitive data is checked and masked before AI processing.</div></section>
        <aside className="result-column"><section className="result-panel"><div className="result-head"><div><span className="eyebrow">OUTPUT</span><h2>Your result</h2></div><span className="result-badge">AI RESPONSE</span></div>{busy ? <div className="result-empty"><div className="processing-orb"><span>✳</span></div><b>Working on your request</b><p>Preparing a structured response…</p><div className="progress-track"><i/></div></div> : out ? <><div className="result-content">{out}</div>{redacted && <div className="redacted-note">✓ Personal identifiers were masked before processing.</div>}<button className="secondary-btn full" onClick={() => void copy()}>{copied ? 'Copied to clipboard ✓' : 'Copy result ↗'}</button></> : <div className="result-empty"><div className="empty-icon">✧</div><b>Nothing here just yet.</b><p>Your generated response will appear here. Choose a workflow and run your first task.</p></div>}</section>{history.length > 0 && <section className="history-panel"><div className="history-title"><b>Recent activity</b><span>{history.length} items</span></div>{history.slice(0,4).map(item => <button className="history-item" key={item.id} onClick={() => loadHistory(item)}><span className="history-icon">↗</span><span><b>{TASKS.find(t => t.id === item.task)?.title}</b><small>{item.time} · {item.input.slice(0,42)}{item.input.length > 42 ? '…' : ''}</small></span><span>→</span></button>)}</section>}</aside></div>}
      </div>}

      {tab === 'security' && <div className="page"><div className="page-intro"><div className="kicker">TRUST CENTRE</div><h1>Privacy is not<br/><em>an afterthought.</em></h1><p className="subhead">A clear view of the controls currently implemented in this application.</p></div><div className="security-grid"><section className="security-card"><span className="security-icon">⌁</span><h3>Data masking</h3><p>Server-side patterns mask detected email addresses, phone numbers, PAN, Aadhaar-like numbers and payment-card-like numbers before AI processing.</p><span className="control-state">IMPLEMENTED</span></section><section className="security-card"><span className="security-icon">⌑</span><h3>Access control</h3><p>Admin credentials are verified on the server using bcrypt. Protected automation requests require a signed, expiring JWT.</p><span className="control-state">IMPLEMENTED</span></section><section className="security-card"><span className="security-icon">⌘</span><h3>Server-side secrets</h3><p>AI provider credentials and signing secrets are read from server environment variables, not bundled into the mobile app.</p><span className="control-state">IMPLEMENTED</span></section><section className="security-card"><span className="security-icon">≋</span><h3>Audit metadata</h3><p>Automation activity logs include a SHA-256 hash of the submitted input rather than storing the original text in the audit event.</p><span className="control-state">IMPLEMENTED</span></section></div><div className="notice-panel"><b>Important operational note</b><p>These controls reduce exposure but do not guarantee that every sensitive value will be detected or masked. Avoid submitting passwords, full payment details or information you are not authorised to process.</p></div></div>}
      <footer className="footer"><span>© {new Date().getFullYear()} ShrikantAI Innovation</span><span>DESIGNED FOR FOCUSED WORK <i>✳</i></span></footer>
    </main>
    <nav className="mobile-nav"><button className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>▦<small>Overview</small></button><button className={tab === 'workspace' ? 'active' : ''} onClick={() => setTab('workspace')}>✧<small>Workspace</small></button><button className={tab === 'security' ? 'active' : ''} onClick={() => setTab('security')}>⬡<small>Security</small></button></nav>
  </div>;
}
