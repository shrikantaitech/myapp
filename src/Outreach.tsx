import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { getOutreachQueue, recordOutreach } from './lib/api';
import type { Lead, MsgLang, OutreachAction, OutreachQueue, WaStatus } from './lib/api';

const BADGE: Record<WaStatus, [string, string]> = {
  confirmed: ['WhatsApp confirmed', 'won'], likely: ['Likely on WhatsApp', 'won'], unknown: ['Number type unknown', 'warn'],
  unlikely: ['Landline, unlikely on WhatsApp', 'lost'], none: ['No phone number', 'lost'], invalid: ['Not on WhatsApp', 'lost']
};
const STEP_LABEL = { first: 'First message', followup1: 'Follow-up 1', followup2: 'Follow-up 2', none: '' } as const;
export const LANG_LABEL: Record<MsgLang, string> = { en: 'English', mr: 'मराठी', hi: 'हिंदी' };

export function LangPicker({ lang, setLang }: { lang: MsgLang; setLang: (l: MsgLang) => void }) {
  return <div className="waSeg" role="group" aria-label="Message language">{(Object.keys(LANG_LABEL) as MsgLang[]).map(l => <button key={l} aria-pressed={lang === l} onClick={() => setLang(l)}>{LANG_LABEL[l]}</button>)}</div>;
}

export function WaBadge({ lead }: { lead: Lead }) {
  const wa = lead.wa;
  if (!wa) return null;
  const [text, tone] = BADGE[wa.status] || BADGE.none;
  return <span className={`statusText ${tone}`} title={wa.source}>· {text}</span>;
}

const dueText = (iso: string) => {
  if (!iso) return '';
  const days = Math.round((Date.parse(iso) - Date.now()) / 86400000);
  return days <= 0 ? 'due now' : days === 1 ? 'due tomorrow' : `due in ${days} days`;
};

export function WaActions({ lead, busy, onAction, compact = false }: { lead: Lead; busy: boolean; onAction: (a: OutreachAction) => void; compact?: boolean }) {
  const wa = lead.wa;
  const [copied, setCopied] = useState(false);
  if (!wa) return null;
  const stage = wa.stage;
  const btn = (action: OutreachAction, label: string, cls = 'waBtn') => <button className={cls} disabled={busy} onClick={() => onAction(action)}>{label}</button>;
  const sending = ['sent1', 'sent2', 'sent3', 'proposal_sent'].includes(stage);
  const canOpen = Boolean(wa.link);
  const copy = () => { void navigator.clipboard?.writeText(wa.message).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => undefined); };
  return (
    <div className="waBox">
      <div className="waLine">
        <span className="waStage" data-stage={stage}>{wa.stageLabel}</span>
        <span className="waNext">{wa.nextStep}{wa.nextStepAt && ['sent1', 'sent2', 'sent3', 'proposal_sent'].includes(stage) ? ` (${dueText(wa.nextStepAt)})` : ''}</span>
      </div>
      <div className="waBtns">
        {canOpen && <a className="waBtn primaryWa" href={wa.link} target="_blank" rel="noreferrer">{wa.message ? `Open WhatsApp: ${STEP_LABEL[wa.step]}` : 'Open WhatsApp chat'} ↗</a>}
        {!canOpen && wa.status !== 'invalid' && <span className="muted">{wa.display ? `${wa.display} is not a WhatsApp number. ` : ''}Call or email instead.</span>}
        {canOpen && ['not_started', ...(sending ? [stage] : [])].includes(stage) && btn('sent', 'I sent it', 'waBtn doneWa')}
        {stage === 'replied' && <>{btn('call_booked', 'Call booked')}{btn('proposal_sent', 'Proposal sent')}</>}
        {stage === 'call_booked' && btn('proposal_sent', 'Proposal sent')}
        {sending && <>{btn('replied', 'They replied')}{stage !== 'proposal_sent' && btn('no_reply', 'No reply, close')}</>}
        {['no_reply', 'not_interested', 'bad_number'].includes(stage) && btn('reset', 'Reopen')}
      </div>
      {wa.message && !compact && <details className="waMsg" style={{ marginTop: 8 }}><summary style={{ cursor: 'pointer', fontSize: '0.84rem', fontWeight: 600 }}>Preview message ({STEP_LABEL[wa.step]})</summary><p style={{ margin: '6px 0' }}>{wa.message}</p><button className="waBtn" onClick={copy}>{copied ? 'Copied' : 'Copy text'}</button></details>}
      {!['no_reply', 'not_interested', 'bad_number'].includes(stage) && canOpen && <details className="waMore" style={{ marginTop: 6 }}><summary style={{ cursor: 'pointer', fontSize: '0.82rem', color: 'var(--subtle)' }}>More actions</summary><div className="waBtns">{btn('not_interested', 'Not interested')}{btn('bad_number', 'Not on WhatsApp')}</div></details>}
    </div>
  );
}

function Section({ title, hint, count, open = true, children }: { title: string; hint: string; count: number; open?: boolean; children: ReactNode }) {
  return (
    <details className="panel" open={open && count > 0}>
      <summary className="panelHead" style={{ cursor: 'pointer' }}>
        <div><h3>{title}</h3><small className="muted">{hint}</small></div>
        <span className="metaInline mono">{count} records</span>
      </summary>
      <div style={{ marginTop: 10 }}>
        {count ? children : <p className="muted">Nothing here right now.</p>}
      </div>
    </details>
  );
}

function Row({ lead, busy, act }: { lead: Lead; busy: boolean; act: (id: string, a: OutreachAction) => void }) {
  return (
    <div className="leadRow">
      <div className="leadAvatar">{lead.name.slice(0, 1).toUpperCase()}</div>
      <div className="leadMain">
        <div className="leadTitle">
          <b>{lead.name}</b>
          <WaBadge lead={lead} />
          <span className="metaInline">· {lead.fitScore}% fit</span>
        </div>
        <small>{[lead.industry, lead.location].filter(Boolean).join(' · ')}{lead.wa?.display ? ` · ${lead.wa.display}` : ''}</small>
        <WaActions lead={lead} busy={busy} onAction={a => act(lead.id, a)} />
      </div>
    </div>
  );
}

export default function Outreach({ lang, setLang, onChanged }: { lang: MsgLang; setLang: (l: MsgLang) => void; onChanged: () => void }) {
  const [q, setQ] = useState<OutreachQueue | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => getOutreachQueue(lang).then(setQ).catch(e => setError((e as Error).message)), [lang]);
  useEffect(() => { void load(); }, [load]);
  const act = async (id: string, action: OutreachAction) => {
    setBusy(true); setError('');
    try { await recordOutreach(id, action, lang); await load(); onChanged(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  if (!q) return <section className="panel"><p className="muted">{error || 'Loading your WhatsApp queue…'}</p></section>;
  const s = q.summary, left = Math.max(0, s.dailyLimit - s.sentToday), over = s.sentToday >= s.dailyLimit;
  const rows = (items: Lead[]) => items.map(l => <Row key={l.id} lead={l} busy={busy} act={act} />);
  return <>
    {error && <div className="alert error">{error}<button onClick={() => setError('')}>×</button></div>}
    <section className="panel">
      <div className="panelHead">
        <div><span className="eyebrow">WhatsApp outreach</span><h3>Who to message, and what comes next</h3></div>
        <LangPicker lang={lang} setLang={setLang} />
      </div>
      <div className="waStats">
        <div><b>{s.replied}</b><span>replies to answer</span></div>
        <div><b>{s.due}</b><span>follow-ups due</span></div>
        <div><b>{s.ready}</b><span>ready for first message</span></div>
        <div><b>{s.waiting}</b><span>waiting for reply</span></div>
        <div><b>{s.booked}</b><span>calls booked</span></div>
      </div>
      <p className={`waLimit ${over ? 'over' : ''}`}>{over ? `You have sent ${s.sentToday} messages today, the daily limit of ${s.dailyLimit}. Continue tomorrow to protect your number.` : `${s.sentToday} of ${s.dailyLimit} messages sent today · ${left} remaining.`}</p>
      <p className="muted">How it works: tap <b>Open WhatsApp</b>, send the message yourself, then tap <b>I sent it</b>. Follow-ups are scheduled for 10:00 AM with opt-out text included.</p>
    </section>
    <Section title="Reply now" hint="These contacts answered. Reply and offer the free audit call." count={q.replied.length}>{rows(q.replied)}</Section>
    <Section title="Follow-ups due" hint="No reply yet and the wait window has passed." count={q.due.length}>{rows(q.due)}</Section>
    <Section title="Send the first message" hint="WhatsApp-ready leads ranked by fit score." count={q.ready.length}>{rows(q.ready)}</Section>
    <Section title="Calls booked" hint="Complete the call, then send a tailored proposal." count={q.booked.length} open={false}>{rows(q.booked)}</Section>
    <Section title="Waiting for a reply" hint="Messaged recently with next follow-up scheduled." count={q.waiting.length} open={false}>{rows(q.waiting)}</Section>
    <Section title="Need another channel" hint="No WhatsApp-capable number detected. Call or email instead." count={q.other.length} open={false}>{rows(q.other)}</Section>
    <Section title="Closed" hint="No reply, not interested, or invalid number." count={q.closed.length} open={false}>{rows(q.closed)}</Section>
  </>;
}
