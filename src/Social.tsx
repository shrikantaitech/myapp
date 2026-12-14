import { useCallback, useEffect, useState } from 'react';
import { getSocial, planSocial, saveSocial, trendSocial, type SocialPost } from './lib/api';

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
      {post.mediaUrl.includes('/media/') && <video controls preload="none" src={post.mediaUrl} style={{ width: 220, maxWidth: '100%', borderRadius: 12 }} />}
      <details><summary>Shooting script</summary><p style={{ whiteSpace: 'pre-line' }}>{post.script}</p></details>
      <div className="formGrid">
        <label className="span2">Caption<textarea rows={6} value={caption} onChange={e => setCaption(e.target.value)} /></label>
        <label>{post.format === 'reel' ? 'Video link (MP4, 9:16)' : 'Image link (JPEG)'}<input type="url" value={mediaUrl} placeholder="https://" onChange={e => setMediaUrl(e.target.value)} /></label>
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
  const load = useCallback(() => getSocial().then(setData), []);
  useEffect(() => { load().catch(e => setError(e.message)); }, [load]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return <>
    <section className="panel"><div className="panelHead"><h3>Instagram agent</h3><button className="secondary" disabled={busy} onClick={() => run(trendSocial)}>Create 3 trend reels</button><button className="primary" disabled={busy} onClick={() => run(planSocial)}>{busy ? 'Working…' : 'Plan next 7 days'}</button></div>
      <p className="muted">{data?.connected ? 'Instagram connected. Approved posts publish automatically.' : 'Instagram is not connected. You can prepare drafts, but nothing will publish.'}</p></section>
    {error && <div className="alert error">{error}</div>}
    {data?.posts.slice().reverse().slice(0, 30).reverse().map(p => <Card key={p.id + p.status} post={p} run={run} />)}
  </>;
}
