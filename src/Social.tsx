import { useCallback, useEffect, useState } from 'react';
import {
  getSocial, planSocial, saveSocial, trendSocial,
  createTextVideo, createImageVideo, startAutoReel, autoReelStatus, type SocialPost
} from './lib/api';

const local = (iso: string) => new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function Card({ post, run }: { post: SocialPost; run: (fn: () => Promise<unknown>) => void }) {
  const [caption, setCaption] = useState(post.caption);
  const [mediaUrl, setMediaUrl] = useState(post.mediaUrl);
  const [when, setWhen] = useState(local(post.scheduledAt));
  const locked = post.status === 'published' || post.status === 'publishing';
  const save = (approve: boolean) => run(() => saveSocial(post.id, { caption, mediaUrl, scheduledAt: new Date(when).toISOString(), approve }));
  return <section className="panel">
    <div className="panelHead"><h3>{post.hook}</h3><span className={`status ${post.status === 'published' || post.status === 'approved' ? 'won' : post.status === 'failed' ? 'lost' : ''}`}>{post.status}</span></div>
    <p className="muted">{post.format} for {post.audience}, {post.area}</p>
    {post.error && <div className="alert error">{post.error}</div>}
    {!locked && <>
      {post.mediaUrl && <video controls preload="metadata" src={mediaUrl || post.mediaUrl} style={{ width: 240, maxWidth: '100%', borderRadius: 12, background: '#111' }} />}
      <details><summary>Shooting script</summary><p style={{ whiteSpace: 'pre-line' }}>{post.script}</p></details>
      <div className="formGrid">
        <label className="span2">Caption<textarea rows={6} value={caption} onChange={e => setCaption(e.target.value)} /></label>
        <label>Video link (MP4, 9:16)<input type="url" value={mediaUrl} placeholder="https://" onChange={e => setMediaUrl(e.target.value)} /></label>
        <label>Publish at<input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></label>
      </div>
      <div className="inlineActions"><button className="secondary" onClick={() => save(false)}>Save draft</button><button className="primary" onClick={() => save(true)}>Approve and schedule</button></div>
    </>}
  </section>;
}

export default function Social() {
  const [data, setData] = useState<{ connected: boolean; posts: SocialPost[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [script, setScript] = useState('');
  const [caption, setCaption] = useState('');
  const [image, setImage] = useState<File | null>(null);
  const [imageCaption, setImageCaption] = useState('');
  const [idea, setIdea] = useState('');
  const [lang, setLang] = useState<'mr' | 'hi' | 'en'>('mr');
  const [autoStep, setAutoStep] = useState('');
  const [autoWarn, setAutoWarn] = useState('');

  const load = useCallback(() => getSocial().then(setData), []);
  useEffect(() => { load().catch(e => setError(e.message)); }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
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
        if (s.status === 'done') { setAutoWarn(s.warning); setIdea(''); return; }
      }
      throw new Error('Still working after 6 minutes. Check the drafts below in a minute.');
    } finally { setAutoStep(''); }
  });

  const makeTextVideo = () => run(async () => {
    if (prompt.trim().length < 5) throw new Error('Write a video idea or prompt first.');
    await createTextVideo(prompt, script, caption);
    setPrompt(''); setScript(''); setCaption('');
  });

  const makeImageVideo = () => run(async () => {
    if (!image) throw new Error('Choose an image first.');
    await createImageVideo(image, imageCaption);
    setImage(null); setImageCaption('');
    const input = document.getElementById('instagram-video-image') as HTMLInputElement | null;
    if (input) input.value = '';
  });

  return <>
    <section className="panel">
      <div className="panelHead">
        <h3>Instagram agent</h3>
        <button className="secondary" disabled={busy} onClick={() => run(trendSocial)}>Create 3 trend reels</button>
        <button className="primary" disabled={busy} onClick={() => run(planSocial)}>{busy ? 'Working…' : 'Plan next 7 days'}</button>
      </div>
      <p className="muted">{data?.connected ? 'Instagram connected. Approved posts publish automatically.' : 'Instagram is not connected. You can prepare drafts, but nothing will publish.'}</p>
    </section>

    {error && <div className="alert error">{error}</div>}

    <section className="panel">
      <div className="panelHead"><h3>Auto Viral Reel (human voice-over)</h3><span className="status">AI plans everything</span></div>
      <p className="muted">Write only the idea. The agent reads today's trends, writes a hook-first script, records a natural voice-over and renders the Reel. You review it, then approve.</p>
      <label>Your idea<textarea rows={3} maxLength={600} value={idea} onChange={e => setIdea(e.target.value)} placeholder="उदा. Dental clinics चे missed calls आणि WhatsApp AI automation" /></label>
      <label>Voice language<select value={lang} onChange={e => setLang(e.target.value as 'mr' | 'hi' | 'en')}><option value="mr">मराठी (Marathi)</option><option value="hi">हिंदी (Hindi)</option><option value="en">English (Indian)</option></select></label>
      <div className="inlineActions"><button className="primary" disabled={busy || idea.trim().length < 5} onClick={makeAutoReel}>{busy && autoStep ? autoStep : 'Create viral Reel'}</button></div>
      {autoWarn && <div className="alert error">{autoWarn}</div>}
      <p className="muted">Takes 1–2 minutes. Needs GROQ or GEMINI key for the script and GEMINI key for the voice. Nobody can guarantee views; this maximises the odds with a strong hook, a trend link, one clear action and a caption that asks a question.</p>
    </section>

    <section className="panel">
      <div className="panelHead"><h3>ShrikantAI Video Creator</h3><span className="status">No paid video API</span></div>
      <p className="muted">Create a promotional Reel, preview it, edit the caption, then approve and schedule it through this Instagram Agent.</p>
      <label>Video idea / prompt<textarea rows={3} maxLength={1200} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="उदा. Dental clinic मध्ये missed patient calls मुळे enquiries कशा गमावल्या जातात..." /></label>
      <label>Scene text (optional; one scene per line)<textarea rows={5} maxLength={3000} value={script} onChange={e => setScript(e.target.value)} placeholder={'Strong opening hook\nShow the customer problem\nExplain the simple solution\nEnd with DM AUDIT'} /></label>
      <label>Instagram caption (optional)<textarea rows={3} maxLength={2000} value={caption} onChange={e => setCaption(e.target.value)} placeholder="Caption लिहा किंवा नंतर draft मध्ये edit करा." /></label>
      <div className="inlineActions"><button className="primary" disabled={busy || prompt.trim().length < 5} onClick={makeTextVideo}>{busy ? 'Creating…' : 'Create text-based Reel'}</button></div>
      <p className="muted">This free mode creates a designed text-scene Reel using Python + FFmpeg. It is not a generative video model.</p>
    </section>

    <section className="panel">
      <h3>Image to Video</h3>
      <p className="muted">Upload one image and create a vertical video with a cinematic pan/zoom motion effect. No paid API is used.</p>
      <label>Choose image<input id="instagram-video-image" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => setImage(e.target.files?.[0] || null)} /></label>
      {image && <p className="muted">Selected: {image.name} · {(image.size / 1024 / 1024).toFixed(2)} MB</p>}
      <label>Instagram caption (optional)<textarea rows={3} maxLength={2000} value={imageCaption} onChange={e => setImageCaption(e.target.value)} placeholder="Write a caption for this Reel..." /></label>
      <div className="inlineActions"><button className="primary" disabled={busy || !image} onClick={makeImageVideo}>{busy ? 'Creating…' : 'Create image motion Reel'}</button></div>
      <p className="muted">This is an image-motion effect, not AI-generated character/object motion. A compatible local GPU model can be added later.</p>
    </section>

    {data?.posts.slice().reverse().slice(0, 30).reverse().map(p => <Card key={p.id + p.status + p.mediaUrl} post={p} run={run} />)}
  </>;
}
