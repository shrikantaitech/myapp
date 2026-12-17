import { useCallback, useEffect, useState } from 'react';
import {
  generateRevenueReel, createTextVideo, createImageVideo, getSocial, planSocial, saveSocial, trendSocial, avatarVideo,
  refreshVideo, trackSocialEvent, type RevenueReelInput, type SocialMetrics, type SocialPost
} from './lib/api';

const local = (iso: string) => new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const emptyMetrics: SocialMetrics = { reels: 0, profileVisits: 0, dms: 0, qualifiedEnquiries: 0, demosBooked: 0, clientsWon: 0, revenue: 0, attributionMode: 'manual' };
const money = (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

function Card({ post, run }: { post: SocialPost; run: (fn: () => Promise<unknown>) => void }) {
  const [caption, setCaption] = useState(post.caption);
  const [mediaUrl, setMediaUrl] = useState(post.mediaUrl);
  const [when, setWhen] = useState(local(post.scheduledAt));
  const [eventType, setEventType] = useState('qualified_enquiry');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const locked = post.status === 'published' || post.status === 'publishing';
  const save = (approve: boolean) => run(() => saveSocial(post.id, { caption, mediaUrl, scheduledAt: new Date(when).toISOString(), approve }));
  const track = () => run(async () => {
    await trackSocialEvent(post.id, eventType, Number(amount) || 0, note);
    setAmount(''); setNote('');
  });
  return <section className="panel">
    <div className="panelHead"><h3>{post.hook}</h3><span className={`status ${post.status === 'published' || post.status === 'approved' ? 'won' : post.status === 'failed' ? 'lost' : ''}`}>{post.status}</span></div>
    <p className="muted">{post.audience} · {post.area} · {post.offer || 'AI Growth Solutions'} {post.creativeScore ? `· Creative readiness ${post.creativeScore}/100` : ''}</p>
    {post.error && <div className="alert error">{post.error}</div>}
    {post.mediaUrl && <video controls preload="metadata" src={post.mediaUrl} style={{ width: '100%', maxWidth: 360, aspectRatio: '9 / 16', objectFit: 'cover', borderRadius: 14, background: '#07152f' }} />}
    <details><summary>Why this Reel works</summary>
    {post.pain && <p><strong>Buyer pain:</strong> {post.pain}</p>}
    {post.hookReason && <p className="muted"><strong>Hook angle:</strong> {post.hookReason}</p>}
    {post.qualifyingQuestions?.length ? <div><strong>DM qualification prompts</strong><ul>{post.qualifyingQuestions.map((q, i) => <li key={i}>{q}</li>)}</ul></div> : null}
    </details>
    {!locked && <>
      {post.heygenId && <button className="secondary" onClick={() => run(() => refreshVideo(post.id))}>Check avatar video</button>}
      <details><summary>Full voice-over and scene direction</summary><p style={{ whiteSpace: 'pre-line' }}>{post.script}</p></details>
      <div className="formGrid">
        <label className="span2">Instagram caption<textarea rows={6} value={caption} onChange={e => setCaption(e.target.value)} /></label>
        <label className="span2">Public video URL (MP4)<input type="url" value={mediaUrl} placeholder="https://your-node-service/media/...mp4" onChange={e => setMediaUrl(e.target.value)} /></label>
        <label>Publish at<input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></label>
      </div>
      <div className="inlineActions"><button className="secondary" onClick={() => save(false)}>Save draft</button><button className="primary" onClick={() => save(true)}>Approve and schedule</button></div>
    </>}
    <details><summary>Track enquiry / sale from this Reel</summary>
      <div className="formGrid">
        <label>Conversion event<select value={eventType} onChange={e => setEventType(e.target.value)}><option value="profile_visit">Profile visit</option><option value="dm_received">DM received</option><option value="qualified_enquiry">Qualified enquiry</option><option value="demo_booked">Demo booked</option><option value="client_won">Client won / payment received</option></select></label>
        <label>Collected amount (₹)<input type="number" min="0" value={amount} onChange={e => setAmount(e.target.value)} placeholder={eventType === 'client_won' ? 'Required for won client' : 'Optional'} /></label>
        <label className="span2">Internal note<input value={note} onChange={e => setNote(e.target.value)} placeholder="Business name / service / next step" /></label>
      </div>
      <button className="secondary" disabled={eventType === 'client_won' && Number(amount) <= 0} onClick={track}>Record result against this Reel</button>
    </details>
  </section>;
}

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return <div className="panel"><p className="muted" style={{ margin: 0 }}>{label}</p><h2 style={{ margin: '8px 0 2px' }}>{value}</h2>{note && <small className="muted">{note}</small>}</div>;
}

export default function Social() {
  const [data, setData] = useState<{ connected: boolean; posts: SocialPost[]; metrics: SocialMetrics } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<'create' | 'reels' | 'results'>('create');
  const [script, setScript] = useState('');
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualScenes, setManualScenes] = useState('');
  const [manualCaption, setManualCaption] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imageCaption, setImageCaption] = useState('');
  const [industry, setIndustry] = useState('Small and medium businesses');
  const audience = 'Business owners and founders';
  const service = 'Complete AI Growth Solutions';
  const language: RevenueReelInput['language'] = 'auto';
  const style: RevenueReelInput['style'] = 'energetic';
  const voiceGender: RevenueReelInput['voiceGender'] = 'male';
  const [lastVoiceReady, setLastVoiceReady] = useState<boolean | null>(null);
  const load = useCallback(() => getSocial().then(setData), []);
  useEffect(() => { load().catch(e => setError(e.message)); }, [load]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  const generate = () => run(async () => {
    const result = await generateRevenueReel({ industry, audience, service, language, style, voiceGender, location: 'Pune, Maharashtra, India' });
    setLastVoiceReady(result.voiceConfigured);
    setView('reels');
  });

  const makeTextVideo = () => run(async () => {
    if (manualPrompt.trim().length < 5) throw new Error('Write a video idea or prompt first.');
    await createTextVideo(manualPrompt, manualScenes, manualCaption);
    setManualPrompt(''); setManualScenes(''); setManualCaption('');
  });
  const makeImageVideo = () => run(async () => {
    if (!image) throw new Error('Choose an image first.');
    await createImageVideo(image, imageCaption);
    setImage(null); setImageCaption('');
    const input = document.getElementById('instagram-video-image') as HTMLInputElement | null;
    if (input) input.value = '';
  });
  const metrics = data?.metrics || emptyMetrics;
  return <div className="social">
    <div className="seg" role="group" aria-label="Instagram sections">
      {([['create', 'Create'], ['reels', `My reels (${data?.posts.length || 0})`], ['results', 'Results']] as const).map(([id, name]) => <button key={id} aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}
    </div>
    {error && <div className="alert error">{error}</div>}
    {lastVoiceReady === false && <div className="alert error">Script generated, but video voice is not configured. Add SARVAM_API_KEY to the Node Render service before previewing or publishing.</div>}

    {view === 'create' && <section className="panel">
      <b>Which business should this Reel attract?</b>
      <div className="pick">{[['🏥 Clinics', 'Healthcare and clinics'], ['🏠 Real estate', 'Real estate'], ['🎓 Coaching', 'Education and coaching'], ['🛍️ Retail', 'Retail and e-commerce'], ['🍽️ Restaurants', 'Hospitality and restaurants'], ['💼 Any business', 'Small and medium businesses']].map(([name, v]) => <button key={v} disabled={busy} aria-pressed={industry === v} onClick={() => setIndustry(v)}>{name}</button>)}</div>
      <button className="primary wide" disabled={busy} onClick={generate}>{busy ? 'Making your Reel…' : 'Make my Reel'}</button>
      <small className="muted">Script, voice and language are chosen for you. Nothing is published until you approve.</small>
    </section>}

    {view === 'reels' && <>
      <p className="muted">{data?.connected ? 'Instagram connected. Only approved Reels are published.' : 'Instagram is not connected. You can prepare drafts, but not publish.'}</p>
      <div className="inlineActions"><button className="secondary" disabled={busy} onClick={() => run(trendSocial)}>3 trend Reels</button><button className="secondary" disabled={busy} onClick={() => run(planSocial)}>Plan 7 days</button></div>
      {data && !data.posts.length && <p className="muted">No Reels yet. Make your first one in Create.</p>}
      {data?.posts.slice().reverse().slice(0, 30).reverse().map(p => <Card key={p.id + p.status + p.mediaUrl} post={p} run={run} />)}
      <details className="more"><summary>Other ways to make a video</summary>
        <section className="panel">
      <div className="panelHead"><h3>Existing Python + FFmpeg Video Studio</h3><span className="status">Preserved</span></div>
      <p className="muted">The existing separate Python video service remains connected for text-scene and image-motion videos. For the new enquiry-focused Reels, use the Revenue-First generator above so the voice-over and buyer-focused script are included.</p>
      <label>Text Reel idea<textarea rows={3} maxLength={1200} value={manualPrompt} onChange={e => setManualPrompt(e.target.value)} placeholder="Describe the business problem or video idea…" /></label>
      <label>Scene text (optional; one scene per line)<textarea rows={4} maxLength={3000} value={manualScenes} onChange={e => setManualScenes(e.target.value)} placeholder={'Strong hook\nShow the customer problem\nExplain the solution\nDM GROWTH'} /></label>
      <label>Caption (optional)<textarea rows={3} maxLength={2000} value={manualCaption} onChange={e => setManualCaption(e.target.value)} /></label>
      <div className="inlineActions"><button className="secondary" disabled={busy || manualPrompt.trim().length < 5} onClick={makeTextVideo}>{busy ? 'Creating…' : 'Create text-scene Reel'}</button></div>
      <div className="divider" />
      <h3>Image to Video</h3>
      <p className="muted">Upload one image for the existing FFmpeg pan/zoom motion effect. This mode does not create generative character movement or voice-over.</p>
      <label>Choose image<input id="instagram-video-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setImage(e.target.files?.[0] || null)} /></label>
      {image && <p className="muted">Selected: {image.name} · {(image.size / 1024 / 1024).toFixed(2)} MB</p>}
      <label>Caption (optional)<textarea rows={2} maxLength={2000} value={imageCaption} onChange={e => setImageCaption(e.target.value)} /></label>
      <div className="inlineActions"><button className="secondary" disabled={busy || !image} onClick={makeImageVideo}>{busy ? 'Creating…' : 'Create image-motion Reel'}</button></div>
    </section>
        <section className="panel"><h3>Avatar video studio (optional paid service)</h3>
      <label>What should your avatar say?<textarea rows={4} maxLength={600} value={script} onChange={e => setScript(e.target.value)} placeholder="Write a short script for your AI avatar…" /></label>
      <div className="inlineActions"><button className="secondary" disabled={busy || script.trim().length < 20} onClick={() => { if (window.confirm('This uses paid HeyGen credits. Create the video?')) run(async () => { await avatarVideo(script); setScript(''); }); }}>Create avatar video</button></div>
    </section>
      </details>
    </>}

    {view === 'results' && <section className="panel">
      <div className="panelHead"><h3>Instagram Revenue Attribution</h3><span className="status">Manual tracking</span></div>
      <div className="formGrid">
        <Metric label="Revenue Reels" value={String(metrics.reels)} />
        <Metric label="DMs received" value={String(metrics.dms)} />
        <Metric label="Qualified enquiries" value={String(metrics.qualifiedEnquiries)} />
        <Metric label="Demos booked" value={String(metrics.demosBooked)} />
        <Metric label="Clients won" value={String(metrics.clientsWon)} />
        <Metric label="Collected revenue" value={money(metrics.revenue)} note="Only recorded won-client amounts" />
      </div>
      <p className="muted">Instagram profile visits and DMs are not automatically read by this version. Record each enquiry or sale against the Reel that generated it; webhook/Meta Insights automation can be added after Meta permissions are configured.</p>
    </section>}
  </div>;
}
