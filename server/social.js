// Instagram content agent: plan -> founder approves -> auto publish.
import { askJson } from './llm.js';

const DAY = 86400000, IST = 19800000;
// Instagram-user tokens start with "IG" and need graph.instagram.com; others use graph.facebook.com.
const IG = `https://${process.env.IG_ACCESS_TOKEN?.startsWith('IG') ? 'graph.instagram.com' : 'graph.facebook.com'}/v25.0`;
const LINK = 'https://shrikantaitech.github.io/contact.html';
const CTA = 'Free 30-minute enquiry audit: DM "AUDIT" or WhatsApp +91 7066100748';
const TOPICS = [
  ['Dental clinics', 'missed patient calls and forgotten recalls', 'reel'],
  ['Laundry & dry cleaning', 'repeated "are my clothes ready?" calls', 'reel'],
  ['Dermatology clinics', 'after-hours appointment messages left unanswered', 'image'],
  ['NGOs', 'donor and volunteer follow-ups getting lost', 'image'],
  ['Local businesses', 'enquiries scattered across calls, WhatsApp and Instagram', 'reel']
];
const AREAS = ['Pune', 'Ahilyanagar'];
const text = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const tags = area => `#${area} #${area}Business #AIAutomation #WhatsAppAutomation #ShrikantAI`;

async function draft([audience, pain, format], area) {
  const ai = await askJson(
    'You write Instagram content for ShrikantAI Innovation, a Pune AI automation company. Simple Marathi mixed with English. Never invent clients, results, numbers or offers. Reply JSON: {"hook":"under 10 words","caption":"under 90 words, no hashtags","script":"shot-by-shot 20 second vertical video, or on-image text"}',
    JSON.stringify({ audience, pain, area, format, offer: 'free 30-minute enquiry audit' }));
  const hook = text(ai?.data.hook, 120) || `${audience}: enquiries miss होत आहेत का?`;
  const body = text(ai?.data.caption, 900) || `${area} मधील ${audience}: ${pain}. Calls आणि WhatsApp एका सोप्या workflow मध्ये आणा.`;
  const script = text(ai?.data.script, 1500) || `0-3s: Screen वर "${hook}"\n3-10s: रोजचा प्रसंग दाखवा (${pain})\n10-16s: WhatsApp auto-reply demo (sample data)\n16-20s: "DM AUDIT"`;
  return { audience, area, format, hook, script, caption: `${hook}\n\n${body}\n\n${CTA}\n${LINK}\n\n${tags(area)}` };
}

export function registerSocial(app, { getDb, save, log, id }) {
  const posts = () => (getDb().social ||= []);
  const env = process.env;
  const connected = () => Boolean(env.IG_USER_ID && env.IG_ACCESS_TOKEN);

  async function ig(path, params, method = 'POST') {
    const url = new URL(`${IG}/${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const res = await fetch(url, { method, headers: { Authorization: `Bearer ${env.IG_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(30000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error?.message || `Instagram HTTP ${res.status}`);
    return data;
  }

  let busy = false;
  async function publishDue() {
    if (busy || !connected()) return;
    const post = posts().find(p => p.status === 'approved' && Date.parse(p.scheduledAt) <= Date.now());
    if (!post) return;
    busy = true;
    try {
      // Saved before calling Instagram so a restart never posts the same item twice.
      post.status = 'publishing'; save();
      const media = post.format === 'reel' ? { media_type: 'REELS', video_url: post.mediaUrl, share_to_feed: true } : { image_url: post.mediaUrl };
      const { id: container } = await ig(`${env.IG_USER_ID}/media`, { ...media, caption: post.caption });
      let state = '';
      for (let i = 0; i < 30 && state !== 'FINISHED'; i++) {
        await new Promise(r => setTimeout(r, 10000));
        state = (await ig(container, { fields: 'status_code' }, 'GET')).status_code;
        if (state === 'ERROR' || state === 'EXPIRED') throw new Error('Instagram rejected the media file.');
      }
      if (state !== 'FINISHED') throw new Error('Media processing timed out.');
      post.igId = (await ig(`${env.IG_USER_ID}/media_publish`, { creation_id: container })).id;
      post.status = 'published'; post.error = '';
      log('social_published', { postId: post.id });
    } catch (error) {
      post.status = 'failed'; post.error = error.message.slice(0, 300); save();
    } finally { busy = false; }
  }
  setInterval(() => void publishDue(), 60000).unref();

  // A post interrupted mid-publish needs a manual check on Instagram.
  for (const p of posts()) if (p.status === 'publishing') { p.status = 'failed'; p.error = 'Interrupted. Check Instagram before approving again.'; }

  app.get('/api/social', (_req, res) => res.json({ connected: connected(), posts: [...posts()].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt)) }));

  let planning = false;
  app.post('/api/social/plan', async (_req, res) => {
    if (planning || posts().filter(p => p.status === 'draft').length >= 7) return res.status(409).json({ error: 'Review the existing drafts first.' });
    planning = true;
    try {
      const last = Math.max(Date.now(), ...posts().map(p => Date.parse(p.scheduledAt)));
      const start = Math.floor((last + IST) / DAY) + 1; // next IST calendar day
      for (let i = 0; i < 7; i++) {
        const item = await draft(TOPICS[i % TOPICS.length], AREAS[i % AREAS.length]);
        const clock = (i % 2 ? 13 : 19.5) * 3600000; // starting slots: 13:00 / 19:30 IST
        posts().push({ id: id(), ...item, mediaUrl: '', status: 'draft', error: '', scheduledAt: new Date((start + i) * DAY - IST + clock).toISOString() });
      }
      save(); res.status(201).json({ ok: true });
    } finally { planning = false; }
  });

  app.patch('/api/social/:id', (req, res) => {
    const post = posts().find(p => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    if (['publishing', 'published'].includes(post.status)) return res.status(409).json({ error: 'This post can no longer change.' });
    const b = req.body ?? {};
    if ('caption' in b) post.caption = text(b.caption, 2200);
    if ('mediaUrl' in b) post.mediaUrl = text(b.mediaUrl, 800);
    if (b.scheduledAt && !Number.isNaN(Date.parse(b.scheduledAt))) post.scheduledAt = new Date(b.scheduledAt).toISOString();
    post.status = 'draft';
    if (b.approve) {
      if (!/^https:\/\//.test(post.mediaUrl)) return res.status(400).json({ error: 'Add a public https media link first.' });
      if (Date.parse(post.scheduledAt) <= Date.now()) return res.status(400).json({ error: 'Choose a future time.' });
      post.status = 'approved'; post.error = '';
    }
    save(); res.json({ post });
  });
}