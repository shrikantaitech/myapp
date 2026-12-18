// Instagram agent helpers: performance learning, insights, caption checks and the DM / comment auto-reply.
// Everything here is deterministic and keyless except the Instagram calls themselves.
import crypto from 'crypto';

export const DAY = 86400000;

// ---------- Errors ----------
// Failures worth retrying later (network, processing, rate limits). Everything else needs a human.
const TRANSIENT = /timeout|timed out|unreachable|fetch failed|ECONN|ETIMEDOUT|HTTP 5\d\d|rate limit|too many|temporar|try again|still being|not ready|processing/i;
export const isTransient = message => TRANSIENT.test(String(message));

// ---------- Caption checks (Instagram limits: 2,200 characters, 30 hashtags, 5 mentions) ----------
export function captionProblem(caption) {
  const c = String(caption || '');
  if (!c.trim()) return 'Caption is empty.';
  if (c.length > 2200) return `Caption is ${c.length} characters. Instagram allows 2,200.`;
  if ((c.match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) return 'Instagram allows at most 30 hashtags.';
  return '';
}

// Instagram now recommends a few focused hashtags. Keeps the first n, drops duplicates (case-insensitive).
export function capTags(line, n = 5) {
  const seen = new Set();
  return String(line).split(/\s+/).filter(t => t.startsWith('#') && t.length > 1).filter(t => {
    const k = t.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true;
  }).slice(0, n).join(' ');
}

// ---------- Performance learning ----------
const n = v => Number(v) || 0;
// Weighted engagement per 1,000 accounts reached: saves and shares matter most for distribution.
export function score(m) {
  if (!m) return null;
  const reach = Math.max(n(m.reach), n(m.views) / 2, 1);
  return Math.round((n(m.saved) * 3 + n(m.shares) * 4 + n(m.comments) * 2 + n(m.likes) + n(m.follows) * 5) / reach * 1000);
}

export function summarize(posts) {
  const rated = posts.filter(p => p.status === 'published' && p.metrics && score(p.metrics) !== null)
    .map(p => ({ id: p.id, hook: p.hook, audience: p.audience, format: p.format, score: score(p.metrics), reach: n(p.metrics.reach), follows: n(p.metrics.follows) }));
  const by = key => Object.values(rated.reduce((m, r) => { (m[r[key]] ||= { name: r[key], score: 0, posts: 0 }); m[r[key]].score += r.score; m[r[key]].posts++; return m; }, {}))
    .map(x => ({ name: x.name, posts: x.posts, avgScore: Math.round(x.score / x.posts) })).sort((a, b) => b.avgScore - a.avgScore);
  const sorted = [...rated].sort((a, b) => b.score - a.score);
  return {
    sample: rated.length,
    totalReach: rated.reduce((s, r) => s + r.reach, 0),
    totalFollows: rated.reduce((s, r) => s + n(r.follows), 0),
    best: sorted.slice(0, 3), worst: sorted.length > 3 ? sorted.slice(-2) : [],
    byAudience: by('audience'), byFormat: by('format')
  };
}

// Plain-text hint passed to the drafting prompt. Empty until there is enough data to learn from.
export function learnedHint(posts) {
  const s = summarize(posts);
  if (s.sample < 3) return '';
  return `Our past hooks ranked by saves/shares/comments per reach. Best: ${s.best.map(b => `"${b.hook}"`).join('; ')}. ${s.worst.length ? `Weakest: ${s.worst.map(b => `"${b.hook}"`).join('; ')}. ` : ''}Write something new in the spirit of the best, never a copy.`;
}

// Orders topics so audiences that earned more engagement appear more often, while unseen topics still get tested.
export function pickTopics(topics, posts, count = 7) {
  const s = summarize(posts), avg = new Map(s.byAudience.map(a => [a.name, a.avgScore]));
  const seenScores = [...avg.values()].sort((a, b) => a - b), median = seenScores.length ? seenScores[Math.floor(seenScores.length / 2)] : 0;
  const ranked = [...topics].map(t => ({ t, v: avg.has(t[0]) ? avg.get(t[0]) : median * 1.1 + 1 })).sort((a, b) => b.v - a.v).map(x => x.t);
  return Array.from({ length: count }, (_, i) => ranked[i % ranked.length]);
}

// ---------- Insights ----------
const METRIC_SETS = ['reach,saved,shares,likes,comments,views,follows', 'reach,saved,shares,likes,comments,views', 'reach,saved,shares,likes,comments', 'reach,likes,comments'];
export async function fetchInsights(ig, mediaId) {
  for (const metric of METRIC_SETS) {
    try {
      const { data = [] } = await ig(`${mediaId}/insights`, { metric }, 'GET');
      const out = {};
      for (const d of data) out[d.name] = n(d.values?.[0]?.value ?? d.total_value?.value);
      if (Object.keys(out).length) return out;
    } catch (error) { if (!/metric|param|support|invalid/i.test(error.message)) throw error; }
  }
  return null;
}

// ---------- Auto-reply (DM + comment keyword) ----------
export const verifySignature = (raw, header, secret) => {
  if (!raw || !header || !secret) return false;
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
  const a = Buffer.from(expected), b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

export const matchesKeyword = (text, keyword = 'AI') => [].concat(keyword).some(k => { const w = String(k).replace(/[^\p{L}\p{N}]/gu, ''); return w && new RegExp(`\\b${w}\\b`, 'iu').test(String(text || '')); });

// Fixed wording on purpose: no AI, so it can never invent a price, result or promise.
export function replyText(text, link) {
  const marathi = /[\u0900-\u097F]/.test(String(text || ''));
  if (marathi) return `ShrikantAI ला मेसेज केल्याबद्दल धन्यवाद! 🙌 तुम्हाला कोणत्या कामासाठी AI किंवा automation हवं आहे?\n1) Reels / content creation\n2) WhatsApp / Instagram replies\n3) Leads आणि follow-ups\n4) Voice agent / calls\n5) Other\nतुमचा business किंवा use-case आणि शहर reply करा. अधिक माहितीसाठी: ${link}`;
  return `Thanks for messaging ShrikantAI! 🙌 What would you like to use AI or automation for?\n1) Reels / content creation\n2) WhatsApp / Instagram replies\n3) Leads and follow-ups\n4) Voice agents / calls\n5) Other\nReply with your business or use-case and city. More info: ${link}`;
}

// ctx: { env, getDb, save, log, id, igJson, igGet, link, keyword }
export async function handleWebhook(body, ctx) {
  const { env, getDb, save, log, id, igJson, igGet, link, keyword, reply } = ctx;
  // link may be a string or (text, meta) => string; reply may return null to fall back to the default wording.
  const linkFor = (text, meta) => typeof link === 'function' ? link(text, meta) : link;
  const messageFor = (text, meta) => { const l = linkFor(text, meta); return (typeof reply === 'function' && reply(text, l)) || replyText(text, l); };
  if (env.IG_AUTO_REPLY === 'off') return;
  const db = getDb();
  const contacts = (db.igContacts ||= {});
  const own = String(env.IG_USER_ID || '');
  const day = now => now - DAY;

  const remember = (key, extra = {}) => {
    contacts[key] = { at: Date.now(), ...extra };
    const keys = Object.keys(contacts);
    if (keys.length > 1000) for (const k of keys.sort((a, b) => contacts[a].at - contacts[b].at).slice(0, keys.length - 1000)) delete contacts[k];
  };

  async function capture(senderId, username, source, text) {
    const label = username ? `@${username}` : `Instagram user …${String(senderId).slice(-6)}`;
    const name = `Instagram ${label}`;
    if (db.leads.some(l => l.name.toLowerCase() === name.toLowerCase())) return;
    const stamp = new Date().toISOString();
    db.leads.unshift({
      id: id(), name, website: '', industry: '', location: '', contact: username ? `@${username}` : '', email: '', phone: '',
      need: `Asked about AI / automation (${source}).`, evidence: `Instagram ${source}: "${String(text).slice(0, 200)}"`, sourceUrl: username ? `https://instagram.com/${username}` : '',
      fitScore: 60, estimatedValue: 0, status: 'new', notes: 'Created automatically by the Instagram agent. Qualify the business type and city.', createdAt: stamp, updatedAt: stamp
    });
    log('lead_created', { name, source: 'instagram_agent' });
  }

  for (const entry of body.entry || []) {
    // Direct messages
    for (const ev of entry.messaging || []) {
      const msg = ev.message, sender = String(ev.sender?.id || '');
      if (!msg || msg.is_echo || !sender || sender === own || !matchesKeyword(msg.text, keyword)) continue;
      const key = `dm:${sender}`;
      if (contacts[key] && contacts[key].at > day(Date.now())) continue; // one answer per person per day
      remember(key); // claimed first so a webhook retry cannot answer twice
      try {
        await igJson(`${own}/messages`, { recipient: { id: sender }, message: { text: messageFor(msg.text, {}) } });
        const profile = await igGet(sender, { fields: 'username' }).catch(() => ({}));
        await capture(sender, profile.username, 'DM', msg.text);
        log('instagram_auto_reply', { kind: 'dm' });
      } catch (error) { delete contacts[key]; console.warn(`DM auto-reply failed: ${error.message}`); }
    }
    // Comments on our posts: reply privately once per comment
    for (const ch of entry.changes || []) {
      if (ch.field !== 'comments') continue;
      const c = ch.value || {};
      if (!c.id || !matchesKeyword(c.text, keyword) || String(c.from?.id) === own) continue;
      const key = `comment:${c.id}`;
      if (contacts[key]) continue;
      remember(key);
      try {
        await igJson(`${own}/messages`, { recipient: { comment_id: c.id }, message: { text: messageFor(c.text, { mediaId: c.media?.id }) } });
        await capture(c.from?.id || c.id, c.from?.username, 'comment', c.text);
        log('instagram_auto_reply', { kind: 'comment' });
      } catch (error) { delete contacts[key]; console.warn(`Comment auto-reply failed: ${error.message}`); }
    }
  }
  save();
}
