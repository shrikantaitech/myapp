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
    {post.pain && <p><strong>Buyer pain:</strong> {post.pain}</p>}
    {post.hookReason && <p className="muted"><strong>Hook angle:</strong> {post.hookReason}</p>}
    {post.qualifyingQuestions?.length ? <div><strong>DM qualification prompts</strong><ul>{post.qualifyingQuestions.map((q, i) => <li key={i}>{q}</li>)}</ul></div> : null}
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
  const [script, setScript] = useState('');
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualScenes, setManualScenes] = useState('');
  const [manualCaption, setManualCaption] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imageCaption, setImageCaption] = useState('');
  const [industry, setIndustry] = useState('Small and medium businesses');
  const [audience, setAudience] = useState('Business owners and founders');
  const [service, setService] = useState('Complete AI Growth Solutions');
  const [language, setLanguage] = useState<RevenueReelInput['language']>('auto');
  const [style, setStyle] = useState<RevenueReelInput['style']>('energetic');
  const [voiceGender, setVoiceGender] = useState<RevenueReelInput['voiceGender']>('male');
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
  return <>
    <section className="panel">
      <div className="panelHead"><h2>Revenue-First Reel Engine</h2><span className="status won">Enquiry focused</span></div>
      <p className="muted">Every Reel targets one buyer, one real business problem, one practical ShrikantAI solution and one trackable CTA. It is designed for qualified conversations—not just views.</p>
      <div className="formGrid">
        <label>Target industry<select value={industry} onChange={e => setIndustry(e.target.value)}><option>Small and medium businesses</option><option>Healthcare and clinics</option><option>Real estate</option><option>Education and coaching</option><option>Retail and e-commerce</option><option>Professional services</option><option>Manufacturing</option><option>Hospitality and restaurants</option><option>Local service businesses</option><option>NGOs and nonprofits</option></select></label>
        <label>Who should enquire?<input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Owners, founders, clinic managers…" /></label>
        <label className="span2">Primary offer<select value={service} onChange={e => setService(e.target.value)}><option>Complete AI Growth Solutions</option><option>WhatsApp AI Automation</option><option>AI Voice Agents</option><option>Lead Capture & Follow-up Automation</option><option>AI Visibility & Local Discovery</option><option>CRM & Workflow Automation</option><option>Custom AI Software</option></select></label>
        <label>Reel language<select value={language} onChange={e => setLanguage(e.target.value as RevenueReelInput['language'])}><option value="auto">Automatic – choose best language</option><option value="mr-IN">Marathi</option><option value="hi-IN">Hindi</option><option value="en-IN">English</option></select></label>
        <label>Creative style<select value={style} onChange={e => setStyle(e.target.value as RevenueReelInput['style'])}><option value="energetic">Energetic – scroll-stopping</option><option value="professional">Professional – business authority</option><option value="storytelling">Storytelling – relatable</option><option value="cinematic">Cinematic – dramatic</option></select></label>
        <label>Voice<select value={voiceGender} onChange={e => setVoiceGender(e.target.value as RevenueReelInput['voiceGender'])}><option value="male">Male</option><option value="female">Female</option></select></label>
      </div>
      <div className="inlineActions"><button className="primary" disabled={busy || !audience.trim()} onClick={generate}>{busy ? 'Creating sales-focused Reel…' : 'Generate enquiry-focused Reel'}</button></div>
      {lastVoiceReady === false && <div className="alert error">Script generated, but video voice is not configured. Add SARVAM_API_KEY to the Node Render service before previewing or publishing.</div>}
      <small className="muted">The creative score is an internal checklist, not a forecast. Enquiries and revenue must be measured from real Instagram conversations.</small>
    </section>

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

    <section className="panel">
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
    </section>

    <section className="panel"><div className="panelHead"><h3>Instagram publishing</h3><button className="secondary" disabled={busy} onClick={() => run(trendSocial)}>Create 3 trend reels</button><button className="secondary" disabled={busy} onClick={() => run(planSocial)}>Plan next 7 days</button></div>
      <p className="muted">{data?.connected ? 'Instagram connected. Only approved posts are published at their scheduled time.' : 'Instagram is not connected. Drafts and previews can be prepared, but publishing requires Meta account configuration.'}</p>
    </section>
    {error && <div className="alert error">{error}</div>}
    <section className="panel"><h3>Avatar video studio (optional paid service)</h3>
      <label>What should your avatar say?<textarea rows={4} maxLength={600} value={script} onChange={e => setScript(e.target.value)} placeholder="Write a short script for your AI avatar…" /></label>
      <div className="inlineActions"><button className="secondary" disabled={busy || script.trim().length < 20} onClick={() => { if (window.confirm('This uses paid HeyGen credits. Create the video?')) run(async () => { await avatarVideo(script); setScript(''); }); }}>Create avatar video</button></div>
    </section>
    {data?.posts.slice().reverse().slice(0, 30).reverse().map(p => <Card key={p.id + p.status + p.mediaUrl} post={p} run={run} />)}
  </>;
}
