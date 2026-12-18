// Revenue Autopilot: offers -> tracked link -> Razorpay checkout -> verified webhook -> ledger + attribution -> daily report.
// Also wires the Instagram comment/DM keyword webhook so a "comment GROW" reply carries the offer's tracked link.
// Official APIs only. Secrets stay on the server. Nothing here invents prices, results or testimonials.
import crypto from 'crypto';
import { rateLimit } from 'express-rate-limit';
import { handleWebhook, verifySignature } from './igagent.js';

export const DAY = 86400000, IST = 19800000;
export const istDay = ms => new Date(ms + IST).toISOString().slice(0, 10);
const txt = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'offer';
const isHttpUrl = u => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };
const BOT = /bot|crawl|spider|preview|facebookexternalhit|slurp|headless/i;

// ---------- Razorpay ----------
export function razorpaySignatureOk(raw, header, secret) {
  if (!raw || !header || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const a = Buffer.from(expected), b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function createPaymentLink({ offer, buyer, paymentId, baseUrl, reelId = '' }, env = process.env, fetchImpl = fetch) {
  const amount = Math.round(Number(offer.price) * 100);
  if (!(amount >= 100)) throw new Error('Offer price must be at least ₹1.');
  const body = {
    amount, currency: 'INR', accept_partial: false, reference_id: paymentId,
    description: txt(offer.name, 250),
    customer: { name: buyer.name, ...(buyer.email ? { email: buyer.email } : {}), ...(buyer.phone ? { contact: buyer.phone } : {}) },
    notify: { sms: false, email: false }, reminder_enable: false,
    callback_url: `${baseUrl}/thanks/${paymentId}`, callback_method: 'get',
    notes: { offerId: offer.id, reelId: reelId || '', paymentId }
  };
  const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetchImpl('https://api.razorpay.com/v1/payment_links', {
    method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.description || `Razorpay HTTP ${res.status}`);
  return { linkId: data.id, url: data.short_url };
}

// Applies a verified Razorpay event to the database. Idempotent: a repeated webhook never double-counts revenue.
export function applyRazorpayEvent(db, evt, { id = () => crypto.randomUUID(), now = () => new Date().toISOString() } = {}) {
  const link = evt?.payload?.payment_link?.entity, pay = evt?.payload?.payment?.entity;
  if (!link) return { handled: false };
  const payments = (db.revenuePayments ||= []);
  const rec = payments.find(p => p.id === link.reference_id) || payments.find(p => p.reference && p.reference === link.id);
  if (!rec) return { handled: false, reason: 'unknown_reference' };
  if (evt.event === 'payment_link.cancelled' || evt.event === 'payment_link.expired') {
    if (rec.status === 'pending') rec.status = evt.event.endsWith('expired') ? 'expired' : 'cancelled';
    return { handled: true, changed: true, payment: rec };
  }
  if (evt.event !== 'payment_link.paid') return { handled: false };
  if (rec.status === 'paid') return { handled: true, changed: false, payment: rec };
  const paidPaise = Number(pay?.amount ?? link.amount_paid ?? 0);
  if (paidPaise < Math.round(rec.amount * 100)) { rec.note = `Amount mismatch: expected ${rec.amount * 100} paise, got ${paidPaise}.`; return { handled: true, changed: true, payment: rec, mismatch: true }; }
  rec.status = 'paid'; rec.paidAt = now(); rec.razorpayPaymentId = pay?.id || '';
  // Attribute to the Reel that drove the sale, using the same event store as the manual attribution flow.
  const post = (db.social || []).find(p => p.id === rec.reelId);
  if (post) (db.socialEvents ||= []).push({ id: id(), postId: post.id, hook: post.hook, type: 'client_won', amount: rec.amount, note: `Razorpay: ${rec.service}`, createdAt: rec.paidAt });
  // Buyer becomes a CRM lead marked won, so follow-ups and upsells have a home.
  let lead = (db.leads ||= []).find(l => (rec.email && l.email === rec.email) || (rec.phone && l.phone === rec.phone));
  if (!lead) {
    lead = { id: id(), name: rec.customer, website: '', industry: '', location: '', contact: rec.customer, email: rec.email || '', phone: rec.phone || '', need: `Purchased: ${rec.service}`, evidence: 'Razorpay payment', sourceUrl: '', fitScore: 80, estimatedValue: rec.amount, status: 'won', notes: 'Created automatically from a paid Razorpay link.', createdAt: rec.paidAt, updatedAt: rec.paidAt, reelId: rec.reelId || undefined, leadSource: 'razorpay' };
    db.leads.unshift(lead);
  } else { lead.status = 'won'; lead.updatedAt = rec.paidAt; }
  rec.leadId = lead.id;
  return { handled: true, changed: true, payment: rec, offerId: rec.offerId };
}

// ---------- Daily report ----------
export function buildDailyReport(db, ms = Date.now()) {
  const day = istDay(ms), month = day.slice(0, 7);
  const inDay = iso => iso && istDay(Date.parse(iso)) === day;
  const paid = (db.revenuePayments || []).filter(p => p.status === 'paid' && p.paidAt);
  const revenueToday = paid.filter(p => inDay(p.paidAt)).reduce((s, p) => s + p.amount, 0);
  const revenueMonth = paid.filter(p => istDay(Date.parse(p.paidAt)).startsWith(month)).reduce((s, p) => s + p.amount, 0);
  const salesToday = paid.filter(p => inDay(p.paidAt)).length;
  const stats = Object.values(db.linkStats || {});
  const clicksToday = stats.reduce((s, x) => s + (x.byDay?.[day] || 0), 0);
  let clicks7 = 0; for (let i = 0; i < 7; i++) clicks7 += stats.reduce((s, x) => s + (x.byDay?.[istDay(ms - i * DAY)] || 0), 0);
  const leadsToday = (db.leads || []).filter(l => inDay(l.createdAt)).length;
  const published = (db.social || []).filter(p => p.status === 'published');
  const recent = published.filter(p => ms - Date.parse(p.publishedAt || p.scheduledAt || 0) < 7 * DAY);
  const reach7 = recent.reduce((s, p) => s + (Number(p.insights?.reach) || 0), 0);
  const postsToday = published.filter(p => inDay(p.publishedAt || p.scheduledAt)).length;
  const lastPostAge = published.length ? (ms - Math.max(...published.map(p => Date.parse(p.publishedAt || p.scheduledAt || 0) || 0))) / DAY : Infinity;
  const revenueBy = {};
  for (const e of db.socialEvents || []) if (e.type === 'client_won') revenueBy[e.postId] = (revenueBy[e.postId] || 0) + (Number(e.amount) || 0);
  const ranked = published.map(p => ({ id: p.id, hook: p.hook, revenue: revenueBy[p.id] || 0, reach: Number(p.insights?.reach) || 0 }))
    .sort((a, b) => b.revenue - a.revenue || b.reach - a.reach);
  const top = ranked[0] && (ranked[0].revenue || ranked[0].reach) ? ranked[0] : null;
  const offers = (db.offers || []).filter(o => o.active);
  const pending = (db.revenuePayments || []).filter(p => p.status === 'pending' && p.source === 'razorpay').length;

  const next = [];
  if (!offers.length) next.push('Create one active offer first (product, service or affiliate). Without an offer, Reels cannot turn into revenue.');
  if (lastPostAge > 3) next.push('No Reel was published in the last 3 days. Generate, review and approve one today. Consistency is what grows organic reach.');
  if (reach7 > 200 && clicks7 === 0) next.push('Reels are reaching people but nobody clicks. Put one clear comment keyword in the Reel and the caption, and say the offer in the first 5 seconds.');
  if (clicks7 >= 20 && !paid.some(p => ms - Date.parse(p.paidAt) < 7 * DAY)) next.push('People click but nobody pays. Review the offer page: price, promise and the first line. Test a lower entry price.');
  if (pending > 0) next.push(`${pending} payment link(s) are still unpaid. Follow up personally with those buyers.`);
  if (top) next.push(`Best Reel so far: "${top.hook}". Make a follow-up in the same spirit with a new example. Do not copy it.`);
  if (!next.length) next.push('Keep posting 1 Reel per day. Reply to every comment within the hour. Review again tomorrow.');

  return { day, generatedAt: new Date(ms).toISOString(), revenueToday, salesToday, revenueMonth, leadsToday, clicksToday, clicks7, reach7, postsToday, pendingPayments: pending, topReel: top, next };
}

export const reportText = (r, company = 'ShrikantAI') =>
  `${company} daily summary (${r.day})\nRevenue today: ₹${r.revenueToday.toLocaleString('en-IN')} (${r.salesToday} sale${r.salesToday === 1 ? '' : 's'})\nThis month: ₹${r.revenueMonth.toLocaleString('en-IN')}\nNew leads: ${r.leadsToday} | Link clicks: ${r.clicksToday} | Reels posted: ${r.postsToday}\n7-day reach: ${r.reach7}\n\nNext actions:\n${r.next.map((n, i) => `${i + 1}. ${n}`).join('\n')}`;

async function sendEmail({ to, subject, text }, env = process.env) {
  if (!env.RESEND_API_KEY || !to) return false;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.RESEND_FROM || 'ShrikantAI <onboarding@resend.dev>', to: [to], subject, text }), signal: AbortSignal.timeout(15000)
  });
  return res.ok;
}

// ---------- Offer messages ----------
export function offerReply(text, offer, link) {
  const mr = /[\u0900-\u097F]/.test(String(text || ''));
  const price = offer.price > 0 ? ` (₹${offer.price})` : '';
  const aff = offer.kind === 'affiliate' ? (mr ? '\n(हा affiliate link आहे.)' : '\n(This is an affiliate link.)') : '';
  const desc = offer.description ? `\n${offer.description.slice(0, 220)}` : '';
  return mr
    ? `नमस्कार! 🙌 तुमच्या आवडीबद्दल धन्यवाद.\n${offer.name}${price}${desc}\nइथे बघा: ${link}${aff}\nप्रश्न असेल तर इथेच reply करा.`
    : `Hi! 🙌 Thanks for your interest.\n${offer.name}${price}${desc}\nHere is the link: ${link}${aff}\nAny question? Just reply here.`;
}

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f6f7fb;color:#14161f}main{max-width:440px;margin:0 auto;padding:24px 18px 48px}
.card{background:#fff;border-radius:16px;padding:20px;box-shadow:0 2px 14px rgba(20,22,31,.08)}h1{font-size:1.4rem;margin:.2em 0}.price{font-size:2rem;font-weight:700;margin:.2em 0}
input,button{width:100%;box-sizing:border-box;font:inherit;padding:12px;border-radius:10px;border:1px solid #cfd3e0;margin-top:10px}button{background:#4f46e5;color:#fff;border:0;font-weight:600}
button:disabled{opacity:.6}.err{color:#b42318;min-height:1.2em}small{color:#5b6075}.hp{position:absolute;left:-9999px}</style></head><body><main>${body}</main></body></html>`;

// ---------- Routes ----------
export function registerRevenue(app, { getDb, save, log, id }, env = process.env) {
  const baseUrl = req => (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  const offers = () => (getDb().offers ||= []);
  const stats = () => (getDb().linkStats ||= {});
  const razorpayReady = () => Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
  const findOffer = key => offers().find(o => o.active && (o.id === key || o.slug === key));
  const clean = b => {
    const kind = ['product', 'service', 'affiliate'].includes(b.kind) ? b.kind : 'product';
    return {
      name: txt(b.name, 120), description: txt(b.description, 500), kind, price: Math.max(0, Math.round(Number(b.price) || 0)),
      url: txt(b.url, 500), deliveryUrl: txt(b.deliveryUrl, 500),
      keyword: txt(b.keyword, 20).replace(/[^\p{L}\p{N}]/gu, '').toUpperCase(), active: b.active !== false
    };
  };
  const problem = o => {
    if (!o.name) return 'Offer name is required.';
    if (o.kind !== 'affiliate' && o.price < 1) return 'A product or service needs a price of at least ₹1.';
    if (o.kind === 'affiliate' && !isHttpUrl(o.url)) return 'An affiliate offer needs a valid https link.';
    if (o.deliveryUrl && !isHttpUrl(o.deliveryUrl)) return 'Delivery link must be a valid https URL.';
    return '';
  };

  // --- Owner API (behind /api auth) ---
  app.get('/api/offers', (_req, res) => res.json({ offers: offers().map(o => ({ ...o, stats: stats()[o.id] || { clicks: 0 } })) }));
  app.post('/api/offers', (req, res) => {
    const o = clean(req.body || {}), p = problem(o); if (p) return res.status(400).json({ error: p });
    let slug = slugify(o.name); while (offers().some(x => x.slug === slug)) slug = `${slugify(o.name)}-${crypto.randomBytes(2).toString('hex')}`;
    const offer = { id: id(), slug, ...o, createdAt: new Date().toISOString() };
    offers().unshift(offer); save(); log('offer_created', { offerId: offer.id }); res.status(201).json({ offer });
  });
  app.patch('/api/offers/:id', (req, res) => {
    const offer = offers().find(o => o.id === req.params.id); if (!offer) return res.status(404).json({ error: 'Offer not found.' });
    const next = clean({ ...offer, ...(req.body || {}) }), p = problem(next); if (p) return res.status(400).json({ error: p });
    Object.assign(offer, next); save(); res.json({ offer });
  });
  app.delete('/api/offers/:id', (req, res) => { const d = getDb(); const n = offers().length; d.offers = offers().filter(o => o.id !== req.params.id); if (d.offers.length === n) return res.status(404).json({ error: 'Offer not found.' }); save(); res.json({ ok: true }); });

  app.get('/api/revenue-os/status', (req, res) => {
    const b = baseUrl(req);
    res.json({
      baseUrl: b,
      checks: [
        { key: 'offer', label: 'At least one active offer', ok: offers().some(o => o.active) },
        { key: 'razorpay', label: 'Razorpay keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET)', ok: razorpayReady() },
        { key: 'rzp_webhook', label: 'Razorpay webhook secret (RAZORPAY_WEBHOOK_SECRET)', ok: Boolean(env.RAZORPAY_WEBHOOK_SECRET) },
        { key: 'ig', label: 'Instagram publishing (IG_USER_ID / IG_ACCESS_TOKEN)', ok: Boolean(env.IG_USER_ID && env.IG_ACCESS_TOKEN) },
        { key: 'ig_webhook', label: 'Instagram comment/DM webhook (IG_APP_SECRET / IG_VERIFY_TOKEN)', ok: Boolean(env.IG_APP_SECRET && env.IG_VERIFY_TOKEN) },
        { key: 'email', label: 'Daily email report (RESEND_API_KEY / OWNER_EMAIL)', ok: Boolean(env.RESEND_API_KEY && env.OWNER_EMAIL) }
      ],
      webhooks: { razorpay: `${b}/webhooks/razorpay`, instagram: `${b}/webhooks/instagram` }
    });
  });
  app.get('/api/revenue-os/today', (_req, res) => res.json({ report: buildDailyReport(getDb()) }));
  app.get('/api/revenue-os/reports', (_req, res) => res.json({ reports: (getDb().dailyReports || []).slice(0, 30) }));
  app.post('/api/revenue-os/report', async (_req, res) => {
    const r = await storeReport(); res.json({ report: r });
  });

  // --- Public: tracked link, buy page, checkout, thank-you ---
  app.get('/go/:slug', (req, res) => {
    const offer = findOffer(req.params.slug); if (!offer) return res.status(404).send(page('Not found', '<div class="card"><h1>Link not found</h1></div>'));
    if (!BOT.test(req.get('user-agent') || '')) {
      const s = (stats()[offer.id] ||= { clicks: 0, byDay: {}, byReel: {} });
      s.clicks++; const d = istDay(Date.now()); s.byDay[d] = (s.byDay[d] || 0) + 1;
      const r = txt(String(req.query.r || ''), 80);
      if (r && (s.byReel[r] || Object.keys(s.byReel).length < 200)) s.byReel[r] = (s.byReel[r] || 0) + 1;
      for (const k of Object.keys(s.byDay).sort().slice(0, Math.max(0, Object.keys(s.byDay).length - 120))) delete s.byDay[k];
      save();
    }
    if (offer.kind === 'affiliate') {
      const u = new URL(offer.url); u.searchParams.set('utm_source', 'instagram'); u.searchParams.set('utm_medium', 'reel'); u.searchParams.set('utm_campaign', offer.slug);
      return res.redirect(302, u.toString());
    }
    const r = txt(String(req.query.r || ''), 80);
    res.redirect(302, `/buy/${encodeURIComponent(offer.slug)}${r ? `?r=${encodeURIComponent(r)}` : ''}`);
  });

  app.get('/buy/:slug', (req, res) => {
    const offer = findOffer(req.params.slug); if (!offer || offer.kind === 'affiliate') return res.status(404).send(page('Not found', '<div class="card"><h1>Offer not found</h1></div>'));
    const reel = txt(String(req.query.r || ''), 80);
    res.send(page(offer.name, `<div class="card"><h1>${esc(offer.name)}</h1><p>${esc(offer.description)}</p><div class="price">₹${offer.price.toLocaleString('en-IN')}</div>
<form id="f"><input name="name" placeholder="Your name" required maxlength="120" autocomplete="name"><input name="email" type="email" placeholder="Email (to receive your purchase)" maxlength="180" autocomplete="email"><input name="phone" placeholder="WhatsApp number" maxlength="20" autocomplete="tel"><input class="hp" name="website" tabindex="-1" autocomplete="off"><button id="b">Pay securely with Razorpay</button><p class="err" id="e"></p></form><small>Payments are processed by Razorpay (UPI, cards, netbanking).</small></div>
<script>document.getElementById('f').addEventListener('submit',async ev=>{ev.preventDefault();const b=document.getElementById('b'),e=document.getElementById('e');b.disabled=true;e.textContent='';const fd=Object.fromEntries(new FormData(ev.target));fd.offer=${JSON.stringify(offer.slug)};fd.reelId=${JSON.stringify(reel)};
try{const r=await fetch('/public/pay',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fd)});const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not start payment');location.href=d.url}catch(x){e.textContent=x.message;b.disabled=false}});</script>`));
  });

  app.post('/public/pay', rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res) => {
    const b = req.body || {};
    if (txt(b.website, 50)) return res.json({ url: '/' }); // honeypot
    if (!razorpayReady()) return res.status(503).json({ error: 'Online payment is not configured yet.' });
    const offer = findOffer(txt(b.offer, 80)); if (!offer || offer.kind === 'affiliate') return res.status(404).json({ error: 'Offer not found.' });
    const name = txt(b.name, 120), email = txt(b.email, 180), phone = txt(b.phone, 20).replace(/[^\d+]/g, '');
    if (!name || (!email && !phone)) return res.status(400).json({ error: 'Please enter your name and an email or phone number.' });
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    const reelId = (getDb().social || []).some(p => p.id === txt(b.reelId, 80)) ? txt(b.reelId, 80) : '';
    const paymentId = id();
    try {
      const link = await createPaymentLink({ offer, buyer: { name, email, phone }, paymentId, baseUrl: baseUrl(req), reelId }, env);
      (getDb().revenuePayments ||= []).unshift({ id: paymentId, customer: name, email, phone, amount: offer.price, service: offer.name, dueAt: '', reference: link.linkId, reelId, leadId: '', offerId: offer.id, source: 'razorpay', status: 'pending', createdAt: new Date().toISOString() });
      save(); log('checkout_started', { offerId: offer.id });
      res.json({ url: link.url });
    } catch (error) { console.warn('Razorpay link failed:', error.message); res.status(502).json({ error: 'Could not start payment. Please try again.' }); }
  });

  app.get('/thanks/:paymentId', (req, res) => {
    const p = (getDb().revenuePayments || []).find(x => x.id === req.params.paymentId && x.source === 'razorpay');
    if (!p) return res.status(404).send(page('Not found', '<div class="card"><h1>Not found</h1></div>'));
    const offer = offers().find(o => o.id === p.offerId);
    const body = p.status === 'paid'
      ? `<div class="card"><h1>Payment received. Thank you! 🎉</h1><p>${esc(p.service)}</p>${offer?.deliveryUrl ? `<p><a href="${esc(offer.deliveryUrl)}"><b>Open your purchase</b></a></p>` : '<p>We will contact you shortly with the next steps.</p>'}</div>`
      : `<div class="card"><h1>Confirming your payment…</h1><p>This can take a minute. Refresh this page shortly. If you were charged, you will receive your purchase.</p></div>`;
    res.send(page('Thank you', body));
  });

  // --- Razorpay webhook (needs req.rawBody captured by express.json verify) ---
  app.post('/webhooks/razorpay', async (req, res) => {
    if (!env.RAZORPAY_WEBHOOK_SECRET) return res.status(503).json({ error: 'Webhook secret not configured.' });
    if (!razorpaySignatureOk(req.rawBody, req.get('x-razorpay-signature'), env.RAZORPAY_WEBHOOK_SECRET)) return res.status(400).json({ error: 'Invalid signature.' });
    const result = applyRazorpayEvent(getDb(), req.body, { id });
    if (result.changed) {
      save();
      if (result.payment?.status === 'paid') {
        log('payment_received', { amount: result.payment.amount, offerId: result.offerId });
        const offer = offers().find(o => o.id === result.offerId);
        if (result.payment.email) void sendEmail({ to: result.payment.email, subject: `Your purchase: ${result.payment.service}`, text: `Thank you for your payment of ₹${result.payment.amount}.\n${offer?.deliveryUrl ? `Access your purchase: ${offer.deliveryUrl}` : 'We will contact you shortly with next steps.'}` }, env).catch(() => {});
      }
    }
    res.json({ ok: true });
  });

  // --- Instagram webhook: comment/DM keyword -> reply with the offer's tracked link ---
  const IGBASE = () => `https://${String(env.IG_ACCESS_TOKEN || '').startsWith('IG') ? 'graph.instagram.com' : 'graph.facebook.com'}/v25.0`;
  const ig = async (path, { method = 'GET', params = {}, body } = {}) => {
    const url = new URL(`${IGBASE()}/${path}`); for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const r = await fetch(url, { method, headers: { Authorization: `Bearer ${env.IG_ACCESS_TOKEN}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
    const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error?.message || `Instagram HTTP ${r.status}`); return d;
  };
  app.get('/webhooks/instagram', (req, res) => {
    if (req.query['hub.mode'] === 'subscribe' && env.IG_VERIFY_TOKEN && req.query['hub.verify_token'] === env.IG_VERIFY_TOKEN) return res.status(200).send(String(req.query['hub.challenge'] || ''));
    res.sendStatus(403);
  });
  app.post('/webhooks/instagram', (req, res) => {
    if (!verifySignature(req.rawBody, req.get('x-hub-signature-256'), env.IG_APP_SECRET)) return res.sendStatus(403);
    res.sendStatus(200); // answer Meta immediately; replies continue in the background
    const active = offers().filter(o => o.active && o.keyword);
    const keywords = active.length ? active.map(o => o.keyword) : [env.IG_KEYWORD || 'GROWTH'];
    const pick = text => active.find(o => new RegExp(`\\b${o.keyword}\\b`, 'iu').test(String(text || '')));
    void handleWebhook(req.body, {
      env, getDb, save, log, id, keyword: keywords,
      igJson: (path, body) => ig(path, { method: 'POST', body }),
      igGet: (path, params) => ig(path, { params }),
      link: (text, meta = {}) => {
        const o = pick(text); const base = (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
        if (!o) return `${base}/`;
        const reel = (getDb().social || []).find(p => meta.mediaId && p.igId === meta.mediaId);
        return `${base}/go/${o.slug}${reel ? `?r=${reel.id}` : ''}`;
      },
      reply: (text, link) => { const o = pick(text); return o ? offerReply(text, o, link) : null; }
    }).catch(error => console.warn('Instagram webhook failed:', error.message));
  });

  // --- Daily report scheduler (server side, runs while the API is awake) ---
  async function storeReport() {
    const d = getDb(), r = buildDailyReport(d);
    d.dailyReports = [r, ...(d.dailyReports || []).filter(x => x.day !== r.day)].slice(0, 60); save();
    if (env.OWNER_EMAIL) await sendEmail({ to: env.OWNER_EMAIL, subject: `Daily revenue: ₹${r.revenueToday}`, text: reportText(r, env.COMPANY_NAME || 'ShrikantAI') }, env).catch(() => {});
    return r;
  }
  const tick = () => {
    const hourIst = new Date(Date.now() + IST).getUTCHours();
    const today = istDay(Date.now());
    if (hourIst >= Number(env.REPORT_HOUR_IST || 21) && !(getDb().dailyReports || []).some(r => r.day === today)) void storeReport();
  };
  setInterval(tick, 5 * 60_000).unref();
  return { storeReport };
}
