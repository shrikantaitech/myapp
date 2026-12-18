import { useCallback, useEffect, useState } from 'react';
import { getCofounder, runCofounder, saveCofounder, stopCofounderLead, type CofounderState } from './lib/api';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

async function copy(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    try { return document.execCommand('copy'); } finally { document.body.removeChild(t); }
  }
}

export default function CoFounder() {
  const [data, setData] = useState<CofounderState | null>(null);
  const [error, setError] = useState(''); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState('');

  const load = useCallback(() => getCofounder().then(d => { setData(d); setError(''); }).catch(e => setError(e.message)), []);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setError(''); setNote('');
    try { await fn(); setNote(ok); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const doCopy = async (text: string) => { setNote((await copy(text)) ? 'Copied.' : 'Could not copy. Select the text manually.'); };

  if (!data) return <section className="panel"><p className="muted">{error || 'Loading your co-founder…'}</p></section>;
  const { brief, settings } = data;

  return (
    <div className="cfWrap">
      {error && <div className="alert error">{error}<button onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
      {note && <div className="alert success">{note}<button onClick={() => setNote('')} aria-label="Dismiss">×</button></div>}

      <section className="panel cfBrief">
        <div className="panelHead">
          <div><span className="eyebrow">Today · {brief.date}</span><h3>Co-founder brief</h3></div>
          <button className="primary" disabled={busy || data.running} onClick={() => act(async () => { const r = await runCofounder(); setNote(`Done: ${r.run.sent} email(s) sent, ${r.run.drafted} left as drafts.`); }, '')}>
            {busy ? 'Working…' : 'Run now'}
          </button>
        </div>
        <p className="cfHeadline">{brief.headline}</p>
        <ol className="cfActions">{brief.actions.map((a, i) => <li key={i}>{a}</li>)}</ol>
      </section>

      <section className="cfPipeline" aria-label="Pipeline by offering">
        {brief.pipeline.map(p => (
          <div className="ledgerCell" key={p.id}>
            <span>{p.name}</span><strong>{p.leads}</strong>
            <small>{p.contacted} contacted{p.value ? ` · ${inr(p.value)}` : ''}</small>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="panelHead"><div><span className="eyebrow">Autopilot</span><h3>While you are away</h3></div></div>
        <label className="cfToggle"><input type="checkbox" checked={settings.enabled} disabled={busy} onChange={e => act(() => saveCofounder({ enabled: e.target.checked }), e.target.checked ? 'Daily co-founder run is ON.' : 'Daily run is OFF.')} />
          <span><b>Run every day automatically</b><small>Emails, brief and follow-ups at the time below (IST). The server must be awake.</small></span></label>
        <label className="cfToggle"><input type="checkbox" checked={settings.autoEmail} disabled={busy} onChange={e => act(() => saveCofounder({ autoEmail: e.target.checked }), e.target.checked ? 'Auto-email is ON.' : 'Emails will stay as drafts.')} />
          <span><b>Auto-send emails</b><small>One intro + one follow-up per lead, with an opt-out line. WhatsApp is never sent automatically.</small></span></label>
        {!data.resendConfigured && <p className="cfWarn">Email sending is not set up. Add <code>RESEND_API_KEY</code> (and a verified <code>RESEND_FROM</code> address) in Render → Environment. Until then emails stay as drafts.</p>}
        {!data.ownerEmailConfigured && <p className="muted" style={{ marginTop: 8 }}>Add <code>OWNER_EMAIL</code> in Render to get this brief in your inbox every morning.</p>}
        <div className="cfRow">
          <label>Run time (IST)<input type="time" defaultValue={settings.runAt} onBlur={e => e.target.value && e.target.value !== settings.runAt && act(() => saveCofounder({ runAt: e.target.value }), 'Run time saved.')} /></label>
          <label>Max emails / day<input type="number" min={1} max={50} defaultValue={settings.dailyEmailLimit} onBlur={e => Number(e.target.value) !== settings.dailyEmailLimit && act(() => saveCofounder({ dailyEmailLimit: Number(e.target.value) }), 'Daily limit saved.')} /></label>
        </div>
      </section>

      <section className="panel">
        <div className="panelHead"><div><span className="eyebrow">Instagram</span><h3>Today&apos;s Reel + DM replies</h3></div></div>
        <p><b>{brief.instagram.product}:</b> {brief.instagram.reel}</p>
        <div className="cfBox">{brief.instagram.caption}</div>
        <div className="inlineActions"><button className="secondary" onClick={() => doCopy(brief.instagram.caption)}>Copy caption</button></div>
        <h4 className="cfSub">Reply to DMs (copy, paste, then book a call)</h4>
        {brief.dmReplies.map(r => (
          <div className="cfDm" key={r.keyword}>
            <div><b>{r.product}</b><small>Keyword: {r.keyword}</small></div>
            <button className="secondary" onClick={() => doCopy(r.reply)}>Copy reply</button>
          </div>
        ))}
      </section>

      <section className="panel">
        <div className="panelHead"><div><span className="eyebrow">Email queue</span><h3>{data.drafts.length} waiting</h3></div></div>
        {!data.drafts.length && <p className="muted">No emails waiting. Leads need a valid email address and status New, Qualified or Contacted.</p>}
        {data.drafts.map(d => (
          <div className="cfDraft" key={d.leadId + d.step}>
            <button className="cfDraftHead" onClick={() => setOpen(open === d.leadId + d.step ? '' : d.leadId + d.step)}>
              <span><b>{d.leadName}</b><small>{d.product} · {d.step === 'first' ? 'Intro' : 'Follow-up'} · {d.email}</small></span><span aria-hidden="true">{open === d.leadId + d.step ? '−' : '+'}</span>
            </button>
            {open === d.leadId + d.step && <div className="cfDraftBody">
              <div className="cfBox"><b>{d.subject}</b>{'\n\n'}{d.text}</div>
              <div className="inlineActions">
                <a className="secondary" href={`mailto:${d.email}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.text)}`}>Open in email app</a>
                <button className="secondary" onClick={() => doCopy(d.text)}>Copy</button>
                <button className="dangerText" disabled={busy} onClick={() => act(() => stopCofounderLead(d.leadId), 'Stopped. This lead will not be emailed.')}>Never email</button>
              </div>
            </div>}
          </div>
        ))}
      </section>

      {data.runs.length > 0 && <section className="panel">
        <div className="panelHead"><div><span className="eyebrow">History</span><h3>Recent runs</h3></div></div>
        {data.runs.slice(0, 5).map(r => (
          <div className="cfRun" key={r.id}>
            <span>{new Date(r.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} · {r.trigger}</span>
            <span>{r.sent} sent · {r.drafted} drafts{r.failed ? ` · ${r.failed} failed` : ''}</span>
          </div>
        ))}
      </section>}
    </div>
  );
}
