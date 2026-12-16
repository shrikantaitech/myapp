import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import './Social.css';
import {
  getSocial, planSocial, saveSocial, trendSocial,
  createTextVideo, createImageVideo, startAutoReel, autoReelStatus, syncSocial, deleteSocial, retrySocial,
  getMonth, planMonth, retryMonth,
  type SocialPost, type SocialData, type MonthSummary
} from './lib/api';

type Tab = 'month' | 'create' | 'queue' | 'results';
type Mode = 'auto' | 'text' | 'image';
type Filter = 'all' | 'draft' | 'approved' | 'published' | 'failed';
type Run = (fn: () => Promise<unknown>) => void;

const STATUS: Record<string, string> = { draft: 'Needs review', approved: 'Scheduled', publishing: 'Publishing now', published: 'Live', failed: 'Needs attention' };
const local = (iso: string) => new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const num = (n?: number) => (n ?? 0).toLocaleString('en-IN');
const PILLAR: Record<string, string> = { pain: 'Problem hook', how: 'How it works', offer: 'AI use-case', objection: 'Answering doubts', trust: 'Trust' };
const monthName = (key: string) => new Date(`${key}-01T12:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

const ICONS: Record<string, ReactNode> = {
  spark: <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
  text: <><path d="M5 6h14" /><path d="M12 6v12" /><path d="M9 18h6" /></>,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5" /></>,
  calendar: <><rect x="3.5" y="5" width="17" height="15" rx="3" /><path d="M8 3v4M16 3v4M3.5 10h17" /></>,
  refresh: <><path d="M20 11a8 8 0 0 0-14-4.5L4 9" /><path d="M4 4v5h5" /><path d="M4 13a8 8 0 0 0 14 4.5L20 15" /><path d="M20 20v-5h-5" /></>
};
const Icon = ({ name }: { name: string }) => <svg viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;

// A 9:16 frame in the style of an Instagram story: shows the real video when there is one, otherwise the hook text or photo.
function Phone({ src, text, image, segments = 1, small = false }: { src?: string; text?: string; image?: string; segments?: number; small?: boolean }) {
  const [live, setLive] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  return <div className={`igPhone${small ? ' sm' : ''}`}><div className="igScreen">
    {src ? <video ref={ref} controls={!small || live} playsInline preload="metadata" src={`${src}#t=0.1`} /> : image ? <img src={image} alt="" /> : null}
    {src && small && !live && <button className="igPlay" aria-label="Play preview" onClick={() => { setLive(true); void ref.current?.play(); }}><svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" /></svg></button>}
    {!src && <>
      {(text || !image) && <p className={`igScreenText${image ? ' shade' : ''}`}>{text || <span className="igGhost">Your hook shows here</span>}</p>}
      <div className="igStory">{Array.from({ length: Math.max(1, Math.min(segments, 8)) }, (_, i) => <i key={i} />)}</div>
      <span className="igBrand">ShrikantAI Innovation</span>
    </>}
  </div></div>;
}

function Metrics({ post }: { post: SocialPost }) {
  const m = post.metrics;
  if (!m) return <p className="igHint">Results appear about an hour after posting.</p>;
  const rows: [string, number][] = [['Reach', m.reach ?? 0], ['Follows', m.follows ?? 0], ['Saves', m.saved ?? 0], ['Shares', m.shares ?? 0], ['Comments', m.comments ?? 0], ['Likes', m.likes ?? 0]];
  const top = Math.max(1, ...rows.map(r => r[1]));
  return <div className="igMetrics">{rows.map(([label, value]) => <div className="igM" key={label}><span>{label}</span><i style={{ '--w': `${Math.max(2, Math.round(value / top * 100))}%` } as React.CSSProperties} /><b>{num(value)}</b></div>)}</div>;
}

function PostCard({ post, run, open, setOpen }: { post: SocialPost; run: Run; open: boolean; setOpen: (v: boolean) => void }) {
  const [caption, setCaption] = useState(post.caption);
  const [mediaUrl, setMediaUrl] = useState(post.mediaUrl);
  const [at, setAt] = useState(local(post.scheduledAt));
  const locked = post.status === 'published' || post.status === 'publishing';
  // Captions start with the hook, which is already the card title.
  const excerpt = (post.caption.startsWith(post.hook) ? post.caption.slice(post.hook.length) : post.caption).trim();
  const retryable = post.status === 'failed' && !post.igId && /^https:\/\//.test(post.mediaUrl);
  const save = (approve: boolean) => run(async () => {
    await saveSocial(post.id, { caption, mediaUrl, scheduledAt: new Date(at).toISOString(), approve });
    setOpen(false);
  });
  return <article className="igPost" id={`post-${post.id}`} data-focus={open}>
    <Phone small src={post.mediaUrl} text={post.hook} segments={6} />
    <div className="igPostBody">
      <div className="igPostTop"><span className="igPill" data-s={post.status}>{STATUS[post.status] || post.status}</span>{post.pillar && <small>{PILLAR[post.pillar] || post.pillar}</small>}<time dateTime={post.scheduledAt}>{post.status === 'published' && post.publishedAt ? `Posted ${when(post.publishedAt)}` : when(post.scheduledAt)}</time></div>
      <h3>{post.hook}</h3>
      {!open && <p className="igCaption">{excerpt}</p>}
      {post.error && <div className="igNote" data-tone={post.status === 'failed' ? 'bad' : ''}>{post.error}</div>}
      {post.status === 'draft' && (post.renderState === 'pending' || post.renderState === 'rendering') && <div className="igNote">The video is being made. It will be ready in a few minutes.</div>}
      {post.status === 'draft' && post.renderState === 'failed' && <div className="igNote" data-tone="bad">The video could not be made. Use Retry videos in the Month tab.</div>}
      {post.status === 'draft' && !post.renderState && !/^https:\/\//.test(post.mediaUrl) && <div className="igNote">Add a public https video link to approve this draft.</div>}
      {post.status === 'published' && <Metrics post={post} />}
      {!locked && <div className="igActions">
        <button className="igBtn ink small" onClick={() => setOpen(!open)}>{open ? 'Close' : post.status === 'draft' ? 'Review and schedule' : 'Edit'}</button>
        {retryable && <button className="igBtn line small" onClick={() => run(() => retrySocial(post.id))}>Retry now</button>}
        <button className="igBtn danger small" onClick={() => { if (window.confirm('Delete this post?')) run(() => deleteSocial(post.id)); }}>Delete</button>
      </div>}
    </div>
    {open && !locked && <div className="igEdit">
      <details><summary>Shooting script</summary><p>{post.script}</p></details>
      <div className="igEditGrid">
        <label className="wide"><span className="igLabelRow">Caption<span className={`igCount${caption.length > 2200 ? ' igOver' : ''}`}>{caption.length}/2200</span></span><textarea rows={6} value={caption} onChange={e => setCaption(e.target.value)} /></label>
        <label>Video link (MP4, 9:16)<input type="url" value={mediaUrl} placeholder="https://" onChange={e => setMediaUrl(e.target.value)} /></label>
        <label>Publish at<input type="datetime-local" value={at} onChange={e => setAt(e.target.value)} /></label>
      </div>
      {post.status === 'approved' && <p className="igHint">Saving a change moves this post back to review. Approve it again to keep it scheduled.</p>}
      <div className="igActions"><button className="igBtn line" onClick={() => save(false)}>Save draft</button><button className="igBtn hot" onClick={() => save(true)}>Approve and schedule</button></div>
    </div>}
  </article>;
}

export default function Social() {
  const [data, setData] = useState<SocialData | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('month');
  const [month, setMonth] = useState<MonthSummary | null>(null);
  const [monthLang, setMonthLang] = useState<'mr' | 'hi' | 'en'>('mr');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState<Mode>('auto');
  const [filter, setFilter] = useState<Filter>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState('');
  const [script, setScript] = useState('');
  const [caption, setCaption] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [idea, setIdea] = useState('');
  const [lang, setLang] = useState<'mr' | 'hi' | 'en'>('mr');
  const [autoStep, setAutoStep] = useState('');
  const [autoWarn, setAutoWarn] = useState('');

  const load = useCallback(() => Promise.all([getSocial().then(setData), getMonth().then(setMonth)]).then(() => undefined), []);
  useEffect(() => { load().catch(e => setError(e.message)); }, [load]);
  // While the calendar is being planned or its videos are being made, check again every 8 seconds.
  const monthBusy = month?.status === 'planning' || month?.status === 'rendering';
  useEffect(() => {
    if (!monthBusy) return;
    const t = setInterval(() => { load().catch(() => undefined); }, 8000);
    return () => clearInterval(t);
  }, [monthBusy, load]);
  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl); }, [imageUrl]);
  useEffect(() => { if (tab === 'queue' && openId) document.getElementById(`post-${openId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [tab, openId]);

  const run: Run = async fn => {
    setBusy(true); setError('');
    try { await fn(); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  // Starts the background job, then checks it every 3 seconds until the reel is ready.
  const makeAutoReel = () => run(async () => {
    if (idea.trim().length < 5) throw new Error('Write your video idea first.');
    setAutoWarn(''); setAutoStep('Starting…');
    try {
      const { jobId } = await startAutoReel(idea, lang);
      for (let i = 0; i < 120; i++) {
        await new Promise(r => setTimeout(r, 3000));
        const s = await autoReelStatus(jobId);
        setAutoStep(s.step);
        if (s.status === 'failed') throw new Error(s.error);
        if (s.status === 'done') { setAutoWarn(s.warning); setIdea(''); setFilter('draft'); setTab('queue'); return; }
      }
      throw new Error('Still working after 6 minutes. Check the Queue in a minute.');
    } finally { setAutoStep(''); }
  });

  const makeTextVideo = () => run(async () => {
    if (prompt.trim().length < 5) throw new Error('Write a video idea or prompt first.');
    await createTextVideo(prompt, script, caption);
    setPrompt(''); setScript(''); setCaption(''); setFilter('draft'); setTab('queue');
  });

  const pickImage = (file: File | null) => { setImage(file); setImageUrl(file ? URL.createObjectURL(file) : ''); };
  const makeImageVideo = () => run(async () => {
    if (!image) throw new Error('Choose an image first.');
    await createImageVideo(image, imageCaption);
    pickImage(null); setImageCaption(''); setFilter('draft'); setTab('queue');
  });

  const posts = useMemo(() => data?.posts ?? [], [data]);
  const count = useMemo(() => ({
    draft: posts.filter(p => p.status === 'draft').length,
    approved: posts.filter(p => p.status === 'approved' || p.status === 'publishing').length,
    published: posts.filter(p => p.status === 'published').length,
    failed: posts.filter(p => p.status === 'failed').length
  }), [posts]);

  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i);
    return { date: d, today: i === 0, items: posts.filter(p => dayKey(new Date(p.scheduledAt)) === dayKey(d)) };
  }), [posts]);

  const queue = useMemo(() => {
    const match = (p: SocialPost) => filter === 'all' || (filter === 'approved' ? p.status === 'approved' || p.status === 'publishing' : p.status === filter);
    const upcoming = posts.filter(p => p.status !== 'published' && match(p));
    const done = posts.filter(p => p.status === 'published' && match(p)).reverse();
    return [...upcoming, ...done].slice(0, 40);
  }, [posts, filter]);

  const jump = (id: string) => { setFilter('all'); setTab('queue'); setOpenId(id); };
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const headline = !data ? 'Loading your week…'
    : count.failed ? `${plural(count.failed, 'post')} need${count.failed === 1 ? 's' : ''} attention`
    : count.draft ? `${plural(count.draft, 'draft')} waiting for your review`
    : count.approved ? `${plural(count.approved, 'post')} scheduled` : 'Nothing scheduled yet';
  const sub = !data ? '' : !data.connected ? 'Instagram is not connected, so posts stay as drafts until you connect it.'
    : count.failed ? 'Open the Queue to retry the failed post or fix its video link.'
    : posts.length ? 'Approve a draft to schedule it. Approved posts publish automatically.' : 'Create a reel, or let the agent plan a week of drafts for you.';
  const account = data?.account;
  const activeIdea = mode === 'auto' ? idea : (script.split(/\r?\n/).find(l => l.trim()) || prompt);
  const segments = mode === 'auto' ? 6 : mode === 'text' ? Math.max(1, script.split(/\r?\n/).filter(l => l.trim()).length) : 1;
  const maxAud = Math.max(1, ...(data?.summary.byAudience.map(a => a.avgScore) ?? [1]));
  const maxFmt = Math.max(1, ...(data?.summary.byFormat.map(a => a.avgScore) ?? [1]));
  const tabs: [Tab, string, number][] = [['month', 'Month', 0], ['create', 'Create', 0], ['queue', 'Queue', count.draft + count.failed], ['results', 'Results', 0]];
  const filters: [Filter, string, number][] = [['all', 'All', posts.length], ['draft', 'Needs review', count.draft], ['approved', 'Scheduled', count.approved], ['published', 'Live', count.published], ['failed', 'Needs attention', count.failed]];

  return <div className="ig">
    <header className="igHead">
      <div className="igHeadTop">
        <div>
          <h2 className="igTitle">{headline}</h2>
          {sub && <p className="igSub">{sub}</p>}
        </div>
        <div className="igHeadActions">
          <button className="igBtn onDark" disabled={busy} onClick={() => run(trendSocial)}><Icon name="spark" />3 trend reels</button>
          <button className="igBtn hot" disabled={busy} onClick={() => run(planSocial)}><Icon name="calendar" />{busy && !autoStep ? 'Working…' : 'Plan next 7 days'}</button>
        </div>
      </div>
      <div className="igWeek" aria-label="Next 7 days">
        {week.map(d => <div className="igDay" key={dayKey(d.date)} data-today={d.today}>
          <div className="igDayHead"><b>{d.date.getDate()}</b><span>{d.today ? 'Today' : d.date.toLocaleDateString('en-IN', { weekday: 'short' })}</span></div>
          {d.items.map(p => <button className="igSlot" key={p.id} data-s={p.status} onClick={() => jump(p.id)}><i /><span>{clock(p.scheduledAt)}</span><em>{p.hook}</em></button>)}
          {!d.items.length && <span className="igFree">Free</span>}
        </div>)}
      </div>
      {data && <div className="igChips">
        <span className="igChip" data-tone={data.connected ? '' : 'warn'}>{data.connected ? 'Instagram connected' : 'Not connected'}</span>
        {account?.quota && <span className="igChip">{account.quota.used} of {account.quota.total} posts used today</span>}
        <span className="igChip" data-tone={account?.autoReply ? '' : 'off'}>{account?.autoReply ? 'AI DM auto-reply on' : 'AI DM auto-reply off'}</span>
        {account?.tokenExpiresAt && <span className="igChip">Token valid until {new Date(account.tokenExpiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>}
      </div>}
    </header>

    {error && <div className="alert error"><span>{error}</span><button aria-label="Dismiss" onClick={() => setError('')}>×</button></div>}

    <div className="igTabs" role="tablist" aria-label="Viral Growth Studio sections">
      {tabs.map(([id, label, badge]) => <button key={id} role="tab" className="igTab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}{badge > 0 && <em>{badge}</em>}</button>)}
    </div>

    {tab === 'month' && month && <div className="igResults">
      <section className="igCard">
        <div className="igPostTop"><h3>{monthName(month.key)} content calendar</h3>{month.autoPlan && <small>Plans itself on the 1st</small>}</div>
        {month.status === 'none' || month.status === 'failed' ? <div className="igStack">
          <p className="igHint">Plan up to {month.perMonth} Reels around AI tools, automation, voice agents and creator workflows. Each draft is rendered in the background. Review every video, edit its caption and approve it individually before it can be scheduled.</p>
          {month.status === 'failed' && month.error && <div className="igNote" data-tone="bad">{month.error}</div>}
          <div><p className="igHint" style={{ marginBottom: 6 }}>Voice language</p>
            <div className="igSeg">{([['mr', 'मराठी'], ['hi', 'हिंदी'], ['en', 'English']] as const).map(([v, l]) => <button key={v} aria-pressed={monthLang === v} onClick={() => setMonthLang(v)}>{l}</button>)}</div></div>
          <div className="igActions"><button className="igBtn hot" disabled={busy} onClick={() => run(async () => { setNotice(''); await planMonth(monthLang); })}><Icon name="calendar" />Plan this month</button></div>
        </div> : <div className="igStack">
          {month.status === 'planning' && <div className="igProgress" role="status"><span className="igSpin" /><b>Writing this month’s scripts…</b><div className="igBar"><span /></div></div>}
          {month.status === 'rendering' && <div className="igProgress" role="status"><span className="igSpin" /><b>{month.ready} of {month.total} videos ready</b><div className="igBar"><span /></div></div>}
          <div className="igFacts"><span><b>{month.total}</b> posts planned</span><span><b>{month.ready}</b> videos ready</span><span><b>{month.approved}</b> scheduled</span><span><b>{month.published}</b> live</span>{month.failed > 0 && <span><b>{month.failed}</b> need attention</span>}</div>
          {month.drafts > 0 && <div className="igActions">
            <button className="igBtn hot" onClick={() => { setFilter('draft'); setTab('queue'); }}>Review {month.drafts} individual drafts</button>
            {(month.renderFailed > 0 || month.status === 'rendering') && <button className="igBtn line" disabled={busy} onClick={() => run(async () => { const r = await retryMonth(); setNotice(`${r.retried} videos will be tried again now.`); })}>Retry videos</button>}
          </div>}
          {notice && <div className="igNote">{notice}</div>}
          {month.warning && <div className="igNote" data-tone="bad">{month.warning}</div>}
          {month.renderFailed > 0 && <div className="igNote" data-tone="bad">{month.renderFailed} videos could not be made. Press Retry videos.</div>}
          {data && !data.connected && <div className="igNote">Instagram is not connected, so approved posts cannot publish yet.</div>}
          <p className="igHint">A post stays a draft until you open it, review the video and caption, and choose Approve and schedule. Only individually approved posts can publish.</p>
          <div className="igActions"><button className="igBtn line small" disabled={busy || month.status === 'planning'} onClick={() => { if (window.confirm('Plan this month again? Posts that are not yet approved will be replaced. Approved and live posts stay.')) run(async () => { setNotice(''); await planMonth(monthLang, true); }); }}>Plan again</button></div>
        </div>}
      </section>
      {month.results.published > 0 && <section className="igCard">
        <h3>This month’s results</h3>
        <div className="igFacts"><span><b>{month.results.published}</b> posts live</span><span><b>{num(month.results.reach)}</b> people reached</span><span><b>{num(month.results.follows)}</b> follows attributed</span><span><b>{num(month.results.saves + month.results.shares)}</b> saves and shares</span><span><b>{num(month.results.comments)}</b> comments</span><span><b>{month.results.enquiries}</b> enquiries from Instagram (AI)</span></div>
        {month.results.byPillar.length > 1 && <><p className="igSubhead" style={{ marginTop: 24 }}>What worked best</p><div className="igBars">{month.results.byPillar.map(a => <div className="igBarRow" key={a.pillar}><span>{PILLAR[a.pillar] || a.pillar}</span><i style={{ '--w': `${Math.max(3, Math.round(a.avgScore / Math.max(1, month.results.byPillar[0].avgScore) * 100))}%` } as React.CSSProperties} /><b>{a.avgScore}</b></div>)}</div></>}
        {month.results.best.length > 0 && <><p className="igSubhead" style={{ marginTop: 24 }}>Best hooks</p><ol className="igLeader">{month.results.best.map((b, i) => <li key={b.hook + i}><span className="igRank">{i + 1}</span><span>{b.hook}</span><small>{num(b.reach)} reached</small></li>)}</ol></>}
        <p className="igHint" style={{ marginTop: 14 }}>Enquiries count people who sent the configured DM keyword (default: AI) by message or comment. Next month’s plan leans toward what scored best. Nobody can promise views or sales.</p>
      </section>}
    </div>}

    {tab === 'create' && <div className="igCreate">
      <section className="igCard">
        <div className="igModes">
          <button className="igMode" aria-pressed={mode === 'auto'} onClick={() => setMode('auto')}><span className="ico"><Icon name="spark" /></span><b>Idea to reel</b><small>Get a hook, 6-scene script, voice-over and motion-graphics Reel.</small></button>
          <button className="igMode" aria-pressed={mode === 'text'} onClick={() => setMode('text')}><span className="ico"><Icon name="text" /></span><b>Scene text reel</b><small>Type your own scenes, one per line.</small></button>
          <button className="igMode" aria-pressed={mode === 'image'} onClick={() => setMode('image')}><span className="ico"><Icon name="image" /></span><b>Photo to reel</b><small>Add slow cinematic motion to one photo.</small></button>
        </div>

        {mode === 'auto' && <div className="igStack">
          <p className="igHint">Content niche: AI tools · Technology · Automation · Indian creators and businesses</p>
          <label>Your Reel idea<textarea rows={3} maxLength={600} value={idea} onChange={e => setIdea(e.target.value)} placeholder="e.g. 3 AI tools that save creators time, or how to automate Instagram enquiries" /></label>
          <div className="igActions">{['3 AI tools for creators','How to automate repetitive work','What an AI voice agent can and cannot do'].map(x => <button type="button" className="igBtn line small" key={x} onClick={() => setIdea(x)}>{x}</button>)}</div>
          <div><p className="igHint" style={{ marginBottom: 6 }}>Voice language</p>
            <div className="igSeg">{([['mr', 'मराठी'], ['hi', 'हिंदी'], ['en', 'English']] as const).map(([v, l]) => <button key={v} aria-pressed={lang === v} onClick={() => setLang(v)}>{l}</button>)}</div></div>
          {busy && autoStep && <div className="igProgress" role="status"><span className="igSpin" /><b>{autoStep}</b><div className="igBar"><span /></div></div>}
          {autoWarn && <div className="igNote">{autoWarn}</div>}
          <div className="igActions"><button className="igBtn hot" disabled={busy || idea.trim().length < 5} onClick={makeAutoReel}>{busy && autoStep ? 'Creating reel…' : 'Create reel'}</button></div>
          <p className="igHint">The Reel lands in your Queue as a draft. Review it before scheduling. This version renders animated scenes and voice-over; it does not yet generate a photorealistic talking human.</p>
        </div>}

        {mode === 'text' && <div className="igStack">
          <label>Video idea<textarea rows={3} maxLength={1200} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="What is the reel about?" /></label>
          <label>Scenes (optional, one per line)<textarea rows={5} maxLength={3000} value={script} onChange={e => setScript(e.target.value)} placeholder={'Strong opening hook\nShow the problem\nExplain one useful AI workflow\nEnd with DM AI'} /></label>
          <label>Caption (optional)<textarea rows={3} maxLength={2000} value={caption} onChange={e => setCaption(e.target.value)} placeholder="Write a caption now or edit it later in the Queue." /></label>
          <div className="igActions"><button className="igBtn hot" disabled={busy || prompt.trim().length < 5} onClick={makeTextVideo}>{busy ? 'Creating…' : 'Create reel'}</button></div>
          <p className="igHint">Rendered by your self-hosted Python + FFmpeg engine. No third-party video-generation API is called; this is motion graphics, not human UGC.</p>
        </div>}

        {mode === 'image' && <div className="igStack">
          <label>Photo (JPG, PNG or WebP, up to 8 MB)<input id="instagram-video-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => pickImage(e.target.files?.[0] || null)} /></label>
          {image && <p className="igHint">{image.name} · {(image.size / 1024 / 1024).toFixed(2)} MB</p>}
          <label>Caption (optional)<textarea rows={3} maxLength={2000} value={imageCaption} onChange={e => setImageCaption(e.target.value)} placeholder="Write a caption for this reel." /></label>
          <div className="igActions"><button className="igBtn hot" disabled={busy || !image} onClick={makeImageVideo}>{busy ? 'Creating…' : 'Create reel'}</button></div>
          <p className="igHint">This adds pan and zoom motion to your photo. It does not animate people or objects.</p>
        </div>}
      </section>

      <aside className="igPhoneWrap" aria-label="Preview">
        <Phone text={mode === 'image' ? '' : activeIdea} image={mode === 'image' ? imageUrl : ''} segments={segments} />
        <p className="igPhoneNote">{mode === 'image' ? 'Your photo, as the reel will open.' : 'Your idea in the frame. The finished reel is made when you press Create.'}</p>
      </aside>
    </div>}

    {tab === 'queue' && <>
      <div className="igFilters" role="group" aria-label="Filter posts">
        {filters.map(([id, label, n]) => <button key={id} className="igFilter" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}<b>{n}</b></button>)}
      </div>
      {queue.length ? <div className="igGrid">
        {queue.map(p => <PostCard key={p.id + p.status + p.mediaUrl} post={p} run={run} open={openId === p.id} setOpen={v => setOpenId(v ? p.id : null)} />)}
      </div> : <div className="igEmpty">
        <b>{posts.length ? 'No posts in this view' : 'No posts yet'}</b>
        <p>{posts.length ? 'Try another filter, or create something new.' : 'Create your first reel, or let the agent plan seven days of drafts.'}</p>
        <button className="igBtn ink" onClick={() => setTab('create')}>Create a reel</button>
      </div>}
    </>}

    {tab === 'results' && (data && data.summary.sample > 0 ? <div className="igResults">
      <section className="igCard">
        <div className="igPostTop"><h3>What is working</h3>{data.connected && <button className="igBtn line small" disabled={busy} onClick={() => run(syncSocial)}><Icon name="refresh" />Refresh results</button>}</div>
        <div className="igFacts"><span><b>{data.summary.sample}</b> posts measured</span><span><b>{num(data.summary.totalReach)}</b> people reached</span><span><b>{num(data.summary.totalFollows)}</b> follows attributed</span>{data.account.lastSyncAt && <span>Updated {when(data.account.lastSyncAt)}</span>}</div>
        <p className="igSubhead">By audience</p>
        <div className="igBars" aria-label="Score by audience">
          {data.summary.byAudience.map(a => <div className="igBarRow" key={a.name}><span>{a.name}</span><i style={{ '--w': `${Math.max(3, Math.round(a.avgScore / maxAud * 100))}%` } as React.CSSProperties} /><b>{a.avgScore}</b></div>)}
        </div>
        {data.summary.byFormat.length > 1 && <><p className="igSubhead">By format</p><div className="igBars" aria-label="Score by format">
          {data.summary.byFormat.map(a => <div className="igBarRow" key={a.name}><span>{a.name === 'reel' ? 'Reels' : 'Images'}</span><i style={{ '--w': `${Math.max(3, Math.round(a.avgScore / maxFmt * 100))}%` } as React.CSSProperties} /><b>{a.avgScore}</b></div>)}
        </div></>}
        <p className="igHint" style={{ marginTop: 16 }}>Score = saves ×3, shares ×4, comments ×2 and likes ×1, per 1,000 people reached. The next 7-day plan leans toward the audiences that score highest.</p>
      </section>
      <section className="igCard">
        <h3>Best hooks</h3>
        <ol className="igLeader">{data.summary.best.map((b, i) => <li key={b.id}><span className="igRank">{i + 1}</span><span>{b.hook}</span><small>{num(b.reach)} reached</small></li>)}</ol>
      </section>
    </div> : <div className="igEmpty">
      <b>Results appear after your first post</b>
      <p>About an hour after a reel goes live, its reach, saves and shares show up here and teach the planner what to make next.</p>
      {data?.connected && <button className="igBtn line" disabled={busy} onClick={() => run(syncSocial)}><Icon name="refresh" />Check now</button>}
    </div>)}
  </div>;
}
