import { useCallback, useEffect, useState } from 'react';
import {
  generateRevenueReel, createTextVideo, createImageVideo, getSocial, getSocialConfig,
  planSocial, saveSocial, trendSocial, avatarVideo, refreshVideo, trackSocialEvent,
  renderSocialPost, deleteSocialPost,
  type RevenueReelInput, type SocialConfig, type SocialMetrics, type SocialPost
} from './lib/api';

const local = (iso: string) => {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  return new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const emptyMetrics: SocialMetrics = { reels: 0, profileVisits: 0, dms: 0, qualifiedEnquiries: 0, demosBooked: 0, clientsWon: 0, revenue: 0, attributionMode: 'manual' };
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

type ReelFilter = 'all' | 'draft' | 'approved' | 'published' | 'failed';
const REEL_FILTERS: { id: ReelFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'draft', label: 'Draft' },
  { id: 'approved', label: 'Approved · Not published' },
  { id: 'published', label: 'Published' },
  { id: 'failed', label: 'Failed' }
];
const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft', approved: 'Approved · Not published yet', publishing: 'Publishing…', published: 'Published ✓', failed: 'Failed'
};
const niceWhen = (iso?: string) => {
  const ms = Date.parse(iso || '');
  return Number.isNaN(ms) ? '' : new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};
const reelMatches = (p: SocialPost, filter: ReelFilter, q: string) =>
  (filter === 'all' || p.status === filter) &&
  (!q.trim() || `${p.hook || ''} ${p.audience || ''} ${p.area || ''} ${p.caption || ''}`.toLowerCase().includes(q.trim().toLowerCase()));

const REEL_CSS = `
.reelFilterBar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-top:14px}
.reelFilterChips{display:flex;flex-wrap:wrap;gap:8px}
.reelChip{--c:#64748b;display:inline-flex;align-items:center;gap:8px;min-height:38px;padding:6px 14px;border-radius:999px;border:1px solid color-mix(in srgb,var(--c) 45%,transparent);background:color-mix(in srgb,var(--c) 8%,transparent);color:inherit;font-weight:600;font-size:.86rem;cursor:pointer}
.reelChip .dot{width:9px;height:9px;border-radius:50%;background:var(--c)}
.reelChip b{padding:1px 8px;border-radius:999px;background:color-mix(in srgb,var(--c) 22%,transparent);font-size:.76rem}
.reelChip.on{background:var(--c);border-color:var(--c);color:#fff}
.reelChip.on .dot{background:#fff}.reelChip.on b{background:rgba(255,255,255,.25)}
.reelChip.draft{--c:#f59e0b}.reelChip.approved{--c:#3b82f6}.reelChip.published{--c:#22c55e}.reelChip.failed{--c:#ef4444}
.reelSearch{min-width:220px;flex:1 1 220px;max-width:340px;min-height:38px;padding:6px 12px;border-radius:10px}
.reelBadge{--c:#64748b;display:inline-flex;flex-direction:column;align-items:flex-end;gap:2px;white-space:nowrap;padding:5px 12px;border-radius:12px;font-size:.78rem;font-weight:700;background:color-mix(in srgb,var(--c) 16%,transparent);color:var(--c);border:1px solid color-mix(in srgb,var(--c) 40%,transparent)}
.reelBadge small{font-weight:600;opacity:.9;color:inherit!important}
.reelBadge.draft{--c:#f59e0b}.reelBadge.approved,.reelBadge.publishing{--c:#3b82f6}.reelBadge.published{--c:#22c55e}.reelBadge.failed{--c:#ef4444}
.reelCard{border-left:5px solid #64748b}
.reelCard.reel-draft{border-left-color:#f59e0b}.reelCard.reel-approved,.reelCard.reel-publishing{border-left-color:#3b82f6}
.reelCard.reel-published{border-left-color:#22c55e}.reelCard.reel-failed{border-left-color:#ef4444}
`;

function ReelFilterBar({ posts, filter, setFilter, query, setQuery }: {
  posts: SocialPost[]; filter: ReelFilter; setFilter: (f: ReelFilter) => void; query: string; setQuery: (q: string) => void;
}) {
  return (
    <div className="reelFilterBar">
      <style>{REEL_CSS}</style>
      <div className="reelFilterChips">
        {REEL_FILTERS.map(f => (
          <button key={f.id} type="button" className={`reelChip ${f.id}${filter === f.id ? ' on' : ''}`} onClick={() => setFilter(f.id)}>
            <span className="dot" />{f.label}<b>{f.id === 'all' ? posts.length : posts.filter(p => p.status === f.id).length}</b>
          </button>
        ))}
      </div>
      <input className="reelSearch" type="search" placeholder="Search reels by hook, audience or caption…" value={query} onChange={e => setQuery(e.target.value)} />
    </div>
  );
}

const COPY_BTN = ({ label, text }: { label: string; text: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <button className="textButton" type="button" onClick={() => {
      navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => undefined);
    }}>
      {copied ? 'Copied ✓' : label}
    </button>
  );
};

function ReelCard({
  post, config, run, onDeleted
}: {
  post: SocialPost;
  config: SocialConfig | null;
  run: (fn: () => Promise<unknown>) => void;
  onDeleted?: () => void;
}) {
  const [caption, setCaption] = useState(post.caption);
  const [mediaUrl, setMediaUrl] = useState(post.mediaUrl);
  const [when, setWhen] = useState(local(post.scheduledAt));
  const [stylePick, setStylePick] = useState(post.creativeStyle || 'executive_kinetic');
  const [eventType, setEventType] = useState('qualified_enquiry');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [renderBump, setRenderBump] = useState(0);

  useEffect(() => { setCaption(post.caption); setMediaUrl(post.mediaUrl); setWhen(local(post.scheduledAt)); setStylePick(post.creativeStyle || 'executive_kinetic'); }, [post]);

  const locked = post.status === 'published' || post.status === 'publishing';
  const isRendering = post.renderJob?.status === 'queued' || post.renderJob?.status === 'rendering';
  const videoSrc = post.mediaUrl ? `${post.mediaUrl}${post.mediaUrl.includes('?') ? '&' : '?'}v=${renderBump}_${post.renderJob?.status || 'init'}` : '';

  const save = (approve: boolean) => run(() => saveSocial(post.id, { caption, mediaUrl, scheduledAt: new Date(when).toISOString(), approve, creativeStyle: stylePick }));
  const triggerRender = () => run(async () => {
    await renderSocialPost(post.id, stylePick);
    setRenderBump(v => v + 1);
  });
  const track = () => run(async () => {
    await trackSocialEvent(post.id, eventType, Number(amount) || 0, note);
    setAmount(''); setNote('');
  });

  return (
    <section className={`panel reelCard reel-${post.status}`}>
      <style>{REEL_CSS}</style>
      <div className="panelHead">
        <div>
          <h3>{post.hook}</h3>
          <p className="muted" style={{ marginTop: 4 }}>
            {post.audience} · {post.area} · {post.offer || 'AI Growth Solutions'}
            {post.frameworkName ? ` · ${post.frameworkName}` : ''}
            {post.creativeScore ? ` · Readiness ${post.creativeScore}/100` : ''}
          </p>
        </div>
        <span className={`reelBadge ${post.status}`}>
          {STATUS_LABEL[post.status] || post.status}
          {post.status === 'approved' && niceWhen(post.scheduledAt) && <small>Goes live {niceWhen(post.scheduledAt)}</small>}
          {post.status === 'draft' && <small>Not approved yet</small>}
        </span>
      </div>

      {post.error && <div className="alert error" style={{ marginTop: 10 }}>{post.error}</div>}
      {post.renderJob && isRendering && (
        <div className="renderProgressBox">
          <div className="panelHead"><b>Rendering 1080×1920 MP4…</b><span>{post.renderJob.progress}%</span></div>
          <div className="progressTrack"><div className="progressFill" style={{ width: `${post.renderJob.progress}%` }} /></div>
          <small className="muted">{post.renderJob.step}</small>
        </div>
      )}
      {post.renderJob?.status === 'failed' && (
        <div className="alert error" style={{ marginTop: 10 }}>
          <span>Render error: {post.renderJob.error || 'FFmpeg render failed.'}</span>
          <button className="secondary" onClick={triggerRender}>Retry Render ↻</button>
        </div>
      )}

      <div className="reelCardGrid" style={{ marginTop: 14 }}>
        <div className="reelPreviewCol">
          {post.mediaUrl ? (
            <video
              key={videoSrc}
              controls
              playsInline
              preload="metadata"
              src={videoSrc}
              style={{ width: '100%', maxWidth: 320, aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 14, background: '#0a1a4f' }}
            />
          ) : (
            <div className="empty" style={{ border: '1px dashed var(--line)', borderRadius: 14 }}>
              <b>No MP4 attached</b>
              <p>Click Render MP4 or paste a public video link.</p>
            </div>
          )}
          {post.slides?.length ? (
            <div className="renderControls">
              <select aria-label="Creative style" value={stylePick} onChange={e => setStylePick(e.target.value)}>
                {(config?.creativeStyles || [
                  { id: 'clinic_authority', label: 'Clinic Authority' },
                  { id: 'whatsapp_live', label: 'WhatsApp Live Flow' },
                  { id: 'missed_call_rescue', label: 'Missed-Call Rescue' },
                  { id: 'crm_pipeline', label: 'CRM Pipeline Board' },
                  { id: 'executive_kinetic', label: 'Executive Editorial' }
                ]).map(st => <option key={st.id} value={st.id}>{st.label}</option>)}
              </select>
              <button className="secondary" disabled={isRendering} onClick={triggerRender}>
                {isRendering ? 'Rendering…' : 'Render / Apply Style ↻'}
              </button>
            </div>
          ) : null}
        </div>

        <div className="reelDetailCol">
          {post.pain && <p><strong>Buyer pain:</strong> {post.pain}</p>}
          {post.hookReason && <p className="muted" style={{ marginTop: 4 }}><strong>Hook angle:</strong> {post.hookReason}</p>}

          {post.scenes?.length ? (
            <details open>
              <summary style={{ fontWeight: 700, cursor: 'pointer', margin: '10px 0' }}>Scene-by-Scene Storyboard ({post.scenes.length} scenes)</summary>
              <div className="storyboardList">
                {post.scenes.map((sc, i) => (
                  <div className="subCard" key={i} style={{ padding: 10 }}>
                    <div className="panelHead">
                      <b>Scene {i + 1} · {String(sc?.sceneType || 'scene').replace(/_/g, ' ')}</b>
                      <small className="muted">{sc.durationSec || 4.5}s · {sc.transition || 'fade'}</small>
                    </div>
                    <p style={{ margin: '4px 0', fontWeight: 700 }}>{sc.onScreenText}</p>
                    <small className="muted">Voice: {sc.voiceover}</small><br />
                    <small className="muted">Visual: {sc.visual}</small>
                  </div>
                ))}
              </div>
            </details>
          ) : (
            <details><summary>Voice-over & scene script</summary><p style={{ whiteSpace: 'pre-line' }}>{post.script}</p></details>
          )}

          {(post.pinnedComment || post.firstDmReply || post.followupDm || post.qualifyingQuestions?.length) && (
            <details style={{ marginTop: 10 }}>
              <summary style={{ fontWeight: 700, cursor: 'pointer' }}>Conversion Kit (Pinned Comment, DM Replies & Qualifying Prompts)</summary>
              <div className="stackList" style={{ marginTop: 8 }}>
                {post.pinnedComment && (
                  <div className="subCard">
                    <div className="panelHead"><b>Pinned comment suggestion</b><COPY_BTN label="Copy" text={post.pinnedComment} /></div>
                    <p>{post.pinnedComment}</p>
                  </div>
                )}
                {post.firstDmReply && (
                  <div className="subCard">
                    <div className="panelHead"><b>First DM response</b><COPY_BTN label="Copy" text={post.firstDmReply} /></div>
                    <p>{post.firstDmReply}</p>
                  </div>
                )}
                {post.followupDm && (
                  <div className="subCard">
                    <div className="panelHead"><b>Follow-up message</b><COPY_BTN label="Copy" text={post.followupDm} /></div>
                    <p>{post.followupDm}</p>
                  </div>
                )}
                {post.qualifyingQuestions?.length ? (
                  <div className="subCard">
                    <b>DM qualifying questions</b>
                    <ul>{post.qualifyingQuestions.map((q, i) => <li key={i}>{q}</li>)}</ul>
                  </div>
                ) : null}
              </div>
            </details>
          )}

          {!locked && <>
            {post.heygenId && <button className="secondary" onClick={() => run(() => refreshVideo(post.id))}>Check avatar video</button>}
            <div className="formGrid">
              <label className="span2">
                <span className="panelHead">Instagram caption <COPY_BTN label="Copy caption" text={caption} /></span>
                <textarea rows={5} value={caption} onChange={e => setCaption(e.target.value)} />
              </label>
              <label>Video URL (MP4)<input type="url" value={mediaUrl} placeholder="/media/...mp4 or https://..." onChange={e => setMediaUrl(e.target.value)} /></label>
              <label>Scheduled publish time<input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></label>
            </div>
            <div className="inlineActions">
              {post.status === 'approved' && <span className="status won">Approved ✓ Scheduled</span>}
              <button className="secondary" onClick={() => save(false)}>{post.status === 'approved' ? 'Move back to Draft' : 'Save Draft'}</button>
              <button className="primary" onClick={() => save(true)}>{post.status === 'approved' ? 'Update Schedule' : 'Approve & Schedule'}</button>
              {onDeleted && (
                <button className="dangerText" onClick={() => { if (window.confirm('Delete this draft Reel?')) run(async () => { await deleteSocialPost(post.id); onDeleted(); }); }}>
                  Delete
                </button>
              )}
            </div>
          </>}

          <details style={{ marginTop: 12 }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Quick Conversion Log</summary>
            <div className="formGrid">
              <label>
                Conversion event
                <select value={eventType} onChange={e => setEventType(e.target.value)}>
                  <option value="profile_visit">Profile visit</option>
                  <option value="dm_received">Instagram DM received</option>
                  <option value="whatsapp_lead">WhatsApp enquiry</option>
                  <option value="qualified_enquiry">Qualified enquiry</option>
                  <option value="demo_booked">Demo booked</option>
                  <option value="client_won">Client won / payment received</option>
                </select>
              </label>
              <label>Collected amount (₹)<input type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Required if won" /></label>
              <label className="span2">Internal note<input value={note} onChange={e => setNote(e.target.value)} placeholder="Business name / service / next step" /></label>
            </div>
            <button className="secondary" disabled={eventType === 'client_won' && Number(amount) <= 0} onClick={track}>Record result against this Reel</button>
          </details>
        </div>
      </div>
    </section>
  );
}

export default function Social({
  mode = 'studio',
  preset = null
}: {
  mode?: 'studio' | 'calendar';
  preset?: Partial<RevenueReelInput> | null;
}) {
  const [data, setData] = useState<{ connected: boolean; posts: SocialPost[]; metrics: SocialMetrics } | null>(null);
  const [config, setConfig] = useState<SocialConfig | null>(null);
  const [studioTab, setStudioTab] = useState<'revenue' | 'python' | 'avatar'>('revenue');
  const [calendarFilter, setCalendarFilter] = useState<ReelFilter>('all');
  const [reelQuery, setReelQuery] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [industry, setIndustry] = useState('Dental Clinics');
  const [audience, setAudience] = useState('Dental clinic owners and practice managers');
  const [service, setService] = useState('WhatsApp AI Automation');
  const [framework, setFramework] = useState('pas');
  const [creativeStyle, setCreativeStyle] = useState('clinic_authority');
  const [conversionGoal, setConversionGoal] = useState('instagram_dm');
  const [language, setLanguage] = useState<RevenueReelInput['language']>('auto');
  const [style, setStyle] = useState<RevenueReelInput['style']>('professional');
  const [voiceGender, setVoiceGender] = useState<RevenueReelInput['voiceGender']>('male');
  const [lastVoiceReady, setLastVoiceReady] = useState<boolean | null>(null);

  const [script, setScript] = useState('');
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualScenes, setManualScenes] = useState('');
  const [manualCaption, setManualCaption] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imageCaption, setImageCaption] = useState('');

  useEffect(() => {
    if (!preset) return;
    if (preset.industry) setIndustry(preset.industry);
    if (preset.audience) setAudience(preset.audience);
    if (preset.service) setService(preset.service);
    if (preset.framework) setFramework(preset.framework);
    if (preset.creativeStyle) setCreativeStyle(preset.creativeStyle);
    if (preset.conversionGoal) setConversionGoal(preset.conversionGoal);
  }, [preset]);

  const load = useCallback(async () => {
    const [soc, cfg] = await Promise.all([getSocial(), getSocialConfig()]);
    setData(soc);
    setConfig(cfg);
  }, []);

  useEffect(() => {
    load().catch(e => setError((e as Error).message));
  }, [load]);

  // Poll automatically while any Reel MP4 render job is queued/rendering.
  useEffect(() => {
    const active = data?.posts.some(p => p.renderJob?.status === 'queued' || p.renderJob?.status === 'rendering');
    if (!active) return;
    const timer = setInterval(() => { load().catch(() => undefined); }, 2500);
    return () => clearInterval(timer);
  }, [data, load]);

  const run = async (fn: () => Promise<unknown>, okMsg = '') => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); await load(); if (okMsg) setNotice(okMsg); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const generate = () => run(async () => {
    const result = await generateRevenueReel({
      industry, audience, service, language, style, voiceGender,
      framework, creativeStyle, conversionGoal,
      location: 'Pune, Maharashtra, India'
    });
    setLastVoiceReady(result.voiceConfigured);
  }, 'Reel script & conversion kit created; 1080×1920 MP4 rendering queued.');

  const makeTextVideo = () => run(async () => {
    if (manualPrompt.trim().length < 5) throw new Error('Write a video idea or prompt first.');
    await createTextVideo(manualPrompt, manualScenes, manualCaption);
    setManualPrompt(''); setManualScenes(''); setManualCaption('');
  }, 'Python text-scene Reel created.');

  const makeImageVideo = () => run(async () => {
    if (!image) throw new Error('Choose an image first.');
    await createImageVideo(image, imageCaption);
    setImage(null); setImageCaption('');
    const input = document.getElementById('instagram-video-image') as HTMLInputElement | null;
    if (input) input.value = '';
  }, 'Image-motion Reel created.');

  const metrics = data?.metrics || emptyMetrics;
  const posts = data?.posts || [];
  const filteredPosts = posts.filter(p => reelMatches(p, calendarFilter, reelQuery));

  if (mode === 'calendar') {
    return <>
      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert success">{notice}</div>}
      <section className="panel">
        <div className="panelHead">
          <div>
            <h3>Content Calendar & Publishing Queue</h3>
            <p className="muted">
              {data?.connected
                ? 'Instagram Graph API connected. Approved posts publish automatically at their scheduled IST slot.'
                : 'Instagram account not connected. Drafts, schedules, and MP4 previews stay ready for manual download or Meta setup.'}
            </p>
          </div>
          <div className="inlineActions" style={{ marginTop: 0 }}>
            <button className="secondary" disabled={busy} onClick={() => run(trendSocial, 'Created 3 trend Reels.')}>+ 3 Trend Reels</button>
            <button className="primary" disabled={busy} onClick={() => run(planSocial, 'Planned next 7 daily slots.')}>Plan 7 Days ↗</button>
          </div>
        </div>

        <ReelFilterBar posts={posts} filter={calendarFilter} setFilter={setCalendarFilter} query={reelQuery} setQuery={setReelQuery} />
      </section>

      {filteredPosts.length ? filteredPosts.slice().reverse().map(p => (
        <ReelCard key={p.id} post={p} config={config} run={run} onDeleted={() => setNotice('Draft removed.')} />
      )) : (
        <section className="panel"><div className="empty"><b>No posts in this view</b><p>Generate a Reel in Reel Studio or click Plan 7 Days above.</p></div></section>
      )}
    </>;
  }

  return <>
    {error && <div className="alert error">{error}</div>}
    {notice && <div className="alert success">{notice}</div>}

    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>Reel Creative Studio</h3>
          <p className="muted">Scene-by-scene 1080×1920 commercial storytelling with realistic UI frames, Marathi/Hindi/English Devanagari typography, and conversion kits.</p>
        </div>
        <div className="subTabs" style={{ marginTop: 0 }}>
          <button className={studioTab === 'revenue' ? 'active' : ''} onClick={() => setStudioTab('revenue')}>AI Reel Studio</button>
          <button className={studioTab === 'python' ? 'active' : ''} onClick={() => setStudioTab('python')}>Python FFmpeg Studio</button>
          <button className={studioTab === 'avatar' ? 'active' : ''} onClick={() => setStudioTab('avatar')}>Avatar Video</button>
        </div>
      </div>

      {studioTab === 'revenue' && <>
        <div className="formGrid">
          <label>
            Target industry
            <select value={industry} onChange={e => setIndustry(e.target.value)}>
              {['Dental Clinics', 'Dermatology Clinics', 'Healthcare Businesses', 'Small and Medium Businesses', 'Real Estate & Builders', 'Laundry & Dry Cleaning', 'Education & Coaching', 'Local Service Businesses'].map(ind => (
                <option key={ind}>{ind}</option>
              ))}
            </select>
          </label>
          <label>Who should enquire?<input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Owners, doctors, practice managers…" /></label>
          <label>
            ShrikantAI offering
            <select value={service} onChange={e => setService(e.target.value)}>
              {(config?.services || ['WhatsApp AI Automation', 'AI Business Automation', 'AI Voice Agents', 'CRM and Lead Management', 'Clinic Growth Solutions']).map(s => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Creative framework (10 proven)
            <select value={framework} onChange={e => setFramework(e.target.value)}>
              {(config?.frameworks || [{ id: 'pas', name: 'Problem – Agitation – Solution' }]).map(fw => (
                <option key={fw.id} value={fw.id}>{fw.name}</option>
              ))}
            </select>
          </label>
          <label>
            Visual creative style (5 distinct)
            <select value={creativeStyle} onChange={e => setCreativeStyle(e.target.value)}>
              {(config?.creativeStyles || [
                { id: 'clinic_authority', label: 'Clinic Authority' },
                { id: 'whatsapp_live', label: 'WhatsApp Live Flow' },
                { id: 'missed_call_rescue', label: 'Missed-Call Rescue' },
                { id: 'crm_pipeline', label: 'CRM Pipeline Board' },
                { id: 'executive_kinetic', label: 'Executive Editorial' }
              ]).map(cs => (
                <option key={cs.id} value={cs.id}>{cs.label}</option>
              ))}
            </select>
          </label>
          <label>
            Conversion objective
            <select value={conversionGoal} onChange={e => setConversionGoal(e.target.value)}>
              {(config?.conversionGoals || [{ id: 'instagram_dm', label: 'Instagram DM Enquiry' }]).map(g => (
                <option key={g.id} value={g.id}>{g.label}</option>
              ))}
            </select>
          </label>
          <label>
            Reel language
            <select value={language} onChange={e => setLanguage(e.target.value as RevenueReelInput['language'])}>
              <option value="auto">Automatic (Marathi / English)</option>
              <option value="mr-IN">Marathi (मराठी)</option>
              <option value="hi-IN">Hindi (हिंदी)</option>
              <option value="en-IN">Indian English</option>
            </select>
          </label>
          <label>
            Tone & Voice
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select value={style} onChange={e => setStyle(e.target.value as RevenueReelInput['style'])}>
                <option value="professional">Authority</option>
                <option value="energetic">Energetic</option>
                <option value="storytelling">Storytelling</option>
                <option value="cinematic">Editorial</option>
              </select>
              <select value={voiceGender} onChange={e => setVoiceGender(e.target.value as RevenueReelInput['voiceGender'])}>
                <option value="male">Male voice</option>
                <option value="female">Female voice</option>
              </select>
            </div>
          </label>
        </div>

        <div className="inlineActions">
          <button className="primary" disabled={busy || !audience.trim()} onClick={generate}>
            {busy ? 'Generating Strategy Script & Queuing MP4…' : 'Generate & Render Reel ↗'}
          </button>
          <span className="muted" style={{ fontSize: '.84rem' }}>
            {lastVoiceReady === false
              ? 'Sarvam TTS not configured — rendering crisp visual MP4 with ambient bed.'
              : 'Sarvam neural voice-over activates automatically when SARVAM_API_KEY is set.'}
          </span>
        </div>
      </>}

      {studioTab === 'python' && <div style={{ marginTop: 14 }}>
        <p className="muted">Preserved separate Python + FFmpeg text-scene and image-motion pipeline (requires VIDEO_ENGINE_URL).</p>
        <div className="formGrid">
          <label className="span2">Text Reel idea<textarea rows={3} maxLength={1200} value={manualPrompt} onChange={e => setManualPrompt(e.target.value)} placeholder="Describe the business problem or video idea…" /></label>
          <label className="span2">Scene text (optional)<textarea rows={3} maxLength={3000} value={manualScenes} onChange={e => setManualScenes(e.target.value)} placeholder={'Strong hook\nShow the problem\nDM GROWTH'} /></label>
          <label className="span2">Caption (optional)<textarea rows={2} maxLength={2000} value={manualCaption} onChange={e => setManualCaption(e.target.value)} /></label>
        </div>
        <button className="secondary" disabled={busy || manualPrompt.trim().length < 5} onClick={makeTextVideo}>{busy ? 'Creating…' : 'Create Python Text Reel'}</button>
        <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '18px 0' }} />
        <div className="formGrid">
          <label>Upload image (JPG/PNG/WebP)<input id="instagram-video-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setImage(e.target.files?.[0] || null)} /></label>
          <label>Caption (optional)<input value={imageCaption} onChange={e => setImageCaption(e.target.value)} /></label>
        </div>
        <button className="secondary" disabled={busy || !image} onClick={makeImageVideo}>{busy ? 'Creating…' : 'Create Image Motion Reel'}</button>
      </div>}

      {studioTab === 'avatar' && <div style={{ marginTop: 14 }}>
        <p className="muted">Optional paid HeyGen Avatar 9:16 video creation (uses server HEYGEN_API_KEY).</p>
        <label style={{ marginTop: 12 }}>What should your avatar say?<textarea rows={4} maxLength={600} value={script} onChange={e => setScript(e.target.value)} placeholder="Write a short script for your AI avatar…" /></label>
        <div className="inlineActions">
          <button className="secondary" disabled={busy || script.trim().length < 20} onClick={() => { if (window.confirm('This uses paid HeyGen credits. Create the video?')) run(async () => { await avatarVideo(script); setScript(''); }, 'HeyGen avatar video requested.'); }}>
            Create Avatar Video
          </button>
        </div>
      </div>}
    </section>

    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>Recent Studio Output ({posts.length})</h3>
          <p className="muted">Logged funnel summary: {metrics.dms} DMs · {metrics.qualifiedEnquiries} qualified · {metrics.demosBooked} demos · {money(metrics.revenue)} revenue.</p>
        </div>
      </div>
      <ReelFilterBar posts={posts} filter={calendarFilter} setFilter={setCalendarFilter} query={reelQuery} setQuery={setReelQuery} />
    </section>

    {filteredPosts.length ? filteredPosts.slice().reverse().slice(0, 30).map(p => (
      <ReelCard key={p.id} post={p} config={config} run={run} onDeleted={() => setNotice('Draft removed.')} />
    )) : (
      <section className="panel"><div className="empty"><b>No reels in this filter</b><p>Try another status or clear the search box.</p></div></section>
    )}
  </>;
}