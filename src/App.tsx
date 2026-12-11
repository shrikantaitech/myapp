import { useState } from 'react';
import { login, automate } from './lib/api';
import './App.css';

const CONTACT_EMAIL = 'you@yourdomain.com'; // change to your real email

const TASKS = [
  { id: 'summarize', icon: '📝', hint: '5 key points' },
  { id: 'extract', icon: '🔎', hint: 'Entities as JSON' },
  { id: 'email', icon: '✉️', hint: 'Draft a reply' },
  { id: 'classify', icon: '🏷️', hint: 'Topic and urgency' },
];

const FEATURES = [
  ['🧠', 'AI Architecture', 'Solution design for real business workflows'],
  ['⚙️', 'Automation', 'Documents, email and data tasks on autopilot'],
  ['🛡️', 'Data Masking', 'Phone, email, PAN, Aadhaar and card hidden from AI'],
  ['📜', 'Audit Trail', 'Every request logged by hash, never by content'],
];

const STEPS = [
  ['Sign in securely', 'Hashed password login with 1-hour tokens.'],
  ['Sensitive data is masked', 'Personal identifiers are replaced before the AI sees the text.'],
  ['AI does the work', 'Summaries, extraction, replies and classification.'],
];

const CONTROLS = [
  'API keys stay on the server, never in the app',
  'Hashed passwords and expiring login tokens',
  'Rate limiting and strict input validation',
  'Prompt-injection guard on every request',
  'Audit log stores a hash, not your content',
];

const SAMPLE =
  'Please call Rahul at 9876543210 or mail rahul@example.com about invoice 4471. His PAN is ABCDE1234F. Payment is due Friday and he needs a confirmation today.';

export default function App() {
  const [tab, setTab] = useState<'home' | 'tool'>('home');
  const [authed, setAuthed] = useState(false);
  const [user, setUser] = useState('');
  const [pw, setPw] = useState('');
  const [task, setTask] = useState('summarize');
  const [text, setText] = useState('');
  const [out, setOut] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const doLogin = async () => {
    setErr(''); setBusy(true);
    try { await login(user.trim(), pw); setAuthed(true); setPw(''); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const run = async () => {
    setBusy(true); setOut(''); setMsg(''); setErr(''); setCopied(false);
    try {
      const r = await automate(task, text);
      setOut(r.result);
      if (r.redacted) setMsg('Sensitive data was masked before AI processing.');
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const copy = async () => {
    try { await navigator.clipboard.writeText(out); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { /* clipboard unavailable */ }
  };

  const signOut = () => { setAuthed(false); setOut(''); setMsg(''); setErr(''); };

  return (
    <>
      <div className="app">
        <header className="top">
          <div className="logo">S</div>
          <div className="brand">
            <b>ShrikantAI Innovation</b>
            <span>Pune · AI Architecture &amp; Automation</span>
          </div>
          {authed && <div className="pill">● Secure</div>}
        </header>

        {tab === 'home' && (
          <>
            <section className="card hero">
              <span className="eyebrow">Secure AI automation</span>
              <h1>AI you can trust with real business data.</h1>
              <p>We design AI systems and automation with privacy built in from the first line of code.</p>
              <div className="btns">
                <button className="cta" onClick={() => setTab('tool')}>Try the tool</button>
                <a className="ghost" href={`mailto:${CONTACT_EMAIL}`}>Contact us</a>
              </div>
            </section>

            <div className="grid">
              {FEATURES.map(([i, t, d]) => (
                <div className="feat" key={t}>
                  <div className="ico">{i}</div>
                  <b>{t}</b>
                  <span>{d}</span>
                </div>
              ))}
            </div>

            <section className="card">
              <h3 className="title">How it works</h3>
              <div className="steps">
                {STEPS.map(([t, d], n) => (
                  <div className="step" key={t}>
                    <div className="num">{n + 1}</div>
                    <div><b>{t}</b><span>{d}</span></div>
                  </div>
                ))}
              </div>
            </section>

            <section className="card">
              <h3 className="title">Security controls</h3>
              <ul className="checks">{CONTROLS.map((c) => <li key={c}>{c}</li>)}</ul>
            </section>

            <p className="foot">© {new Date().getFullYear()} ShrikantAI Innovation, Pune</p>
          </>
        )}

        {tab === 'tool' && !authed && (
          <section className="card">
            <span className="eyebrow">Secure Automation</span>
            <h3 className="title">Sign in to continue</h3>
            <p className="lead" style={{ marginBottom: 16 }}>Access is limited to authorised users.</p>
            {err && <div className="note err">{err}</div>}
            <input placeholder="Username" autoCapitalize="none" autoCorrect="off" autoComplete="username"
              value={user} onChange={(e) => setUser(e.target.value)} />
            <input placeholder="Password" type="password" autoComplete="current-password"
              value={pw} onChange={(e) => setPw(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && user && pw && !busy && doLogin()} />
            <button className="cta" disabled={busy || !user || !pw} onClick={doLogin}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </section>
        )}

        {tab === 'tool' && authed && (
          <>
            <section className="card">
              <div className="row">
                <b className="title" style={{ margin: 0 }}>Choose a task</b>
                <button className="link" onClick={signOut}>Sign out</button>
              </div>
              <div className="tasks">
                {TASKS.map((t) => (
                  <button key={t.id} className={'task ' + (task === t.id ? 'on' : '')} onClick={() => setTask(t.id)}>
                    <i>{t.icon}</i><b>{t.id}</b><span>{t.hint}</span>
                  </button>
                ))}
              </div>
              <textarea placeholder="Paste your text here…" maxLength={8000}
                value={text} onChange={(e) => setText(e.target.value)} />
              <div className="row">
                <small>{text.length}/8000</small>
                <div style={{ display: 'flex', gap: 14 }}>
                  <button className="link" onClick={() => setText(SAMPLE)}>Use sample</button>
                  {text && <button className="link" onClick={() => { setText(''); setOut(''); setMsg(''); }}>Clear</button>}
                </div>
              </div>
              <button className="cta" disabled={busy || !text.trim()} onClick={run}>
                {busy ? 'Working…' : 'Run securely'}
              </button>
            </section>

            {msg && <div className="note">🛡️ {msg}</div>}
            {err && <div className="note err">{err}</div>}

            {busy && (
              <section className="card">
                <div className="skel" style={{ width: '90%' }} />
                <div className="skel" style={{ width: '75%' }} />
                <div className="skel" style={{ width: '60%' }} />
              </section>
            )}

            {out && !busy && (
              <section className="card">
                <div className="row">
                  <b className="title" style={{ margin: 0 }}>Result</b>
                  <button className="link" onClick={copy}>{copied ? 'Copied ✓' : 'Copy'}</button>
                </div>
                <div className="out">{out}</div>
              </section>
            )}
          </>
        )}
      </div>

      <nav className="nav">
        <div className="nav-in">
          <button className={tab === 'home' ? 'on' : ''} onClick={() => setTab('home')}><span>🏢</span>Company</button>
          <button className={tab === 'tool' ? 'on' : ''} onClick={() => setTab('tool')}><span>🔐</span>Secure Tool</button>
        </div>
      </nav>
    </>
  );
}