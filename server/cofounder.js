// AI Co-Founder for ShrikantAI Innovation, Pune.
// Sells 4 offerings, runs a daily cycle while the owner is away, and reports back:
//   * email   : drafts (or auto-sends, if switched on) a service-matched intro + ONE follow-up, with a daily cap and an opt-out line
//   * WhatsApp: never sent automatically. The brief lists who to message; the owner taps send (existing Outreach tab)
//   * Instagram: a daily Reel idea rotating through the 4 offerings, plus ready DM replies that move people to a call
// Edit PRODUCTS below to change the wording. Nothing here invents clients, results or discounts.
const DAY = 86400000, IST = 19800000;
const env = () => process.env;
const owner = () => env().OWNER_NAME || 'Shrikant';
const company = () => env().COMPANY_NAME || 'ShrikantAI Innovation';
const city = () => String(env().COMPANY_CITY || 'Pune').split(',')[0].trim();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PRODUCTS = [
  {
    id: 'arogyalytics', name: 'Arogyalytics - Clinic & Hospital Software', short: 'Arogyalytics',
    match: /clinic|hospital|dental|dentist|dermat|doctor|physio|diagnostic|pathology|nursing|health|ortho|pediatric|polyclinic|medical/i,
    pain: 'appointments, patient records and billing end up spread over registers, WhatsApp and spreadsheets',
    offer: 'Arogyalytics, our clinic and hospital software, brings appointments, patient records and billing into one place',
    cta: 'a 20-minute demo on your own clinic workflow',
    reels: ['3 signs your clinic still runs on registers and WhatsApp', 'One day at a clinic: appointment to bill in a single screen', 'What a patient record should look like in 2026'],
    dm: { keyword: 'CLINIC', reply: 'Thanks for messaging! Arogyalytics is our clinic & hospital software (appointments, patient records, billing). Tell me your clinic type and number of doctors, and I will share a short demo. What time suits you for a 20-minute call?' }
  },
  {
    id: 'laundry', name: 'Laundry Software (customer app + business app)', short: 'Laundry Software',
    match: /laundry|dry ?clean|dhobi|ironing|washing|garment care/i,
    pain: 'orders, pickups, delivery and payments are tracked on paper and phone calls',
    offer: 'our laundry software gives your customers an app to book pickups and gives you a business app to manage orders, pickup/delivery and payments',
    cta: 'a short demo for your laundry business',
    reels: ['Laundry owners: stop losing orders in phone calls', 'Customer books pickup in 30 seconds: what the app looks like', 'Track every garment from pickup to delivery'],
    dm: { keyword: 'LAUNDRY', reply: 'Thanks for messaging! We build laundry software: a customer app (book pickup, track order) and a business app (orders, delivery, payments). How many outlets do you run? I can show a short demo, what time suits you?' }
  },
  {
    id: 'whatsapp', name: 'WhatsApp Automation', short: 'WhatsApp Automation',
    match: /./,
    pain: 'customer enquiries on WhatsApp are answered late, so leads go cold',
    offer: 'we set up WhatsApp automation: instant replies, lead capture, appointment/order flows and follow-ups',
    cta: 'a free 30-minute enquiry audit',
    reels: ['Why your WhatsApp enquiries never become customers', 'Auto-reply that actually books appointments', 'From first WhatsApp message to booked: the 4 steps'],
    dm: { keyword: 'WHATSAPP', reply: 'Thanks for messaging! We set up WhatsApp automation (instant replies, lead capture, booking and follow-ups). Which business are you in and how many enquiries do you get per day? I can suggest a flow on a quick call.' }
  },
  {
    id: 'website', name: 'Website Development', short: 'Website Development',
    match: /./,
    pain: 'customers search online and cannot find a fast, clear website with a way to contact you',
    offer: 'we build fast, mobile-friendly business websites with enquiry/WhatsApp buttons and basic SEO',
    cta: 'a free 20-minute website review',
    reels: ['Does your business website pass this 5-second test?', 'Why a mobile-friendly site brings more enquiries', 'Website vs Instagram page: what a local business needs'],
    dm: { keyword: 'WEBSITE', reply: 'Thanks for messaging! We build fast, mobile-friendly business websites with enquiry and WhatsApp buttons. Do you have a website now? Share your business name and I will send a few ideas. When can we talk for 15 minutes?' }
  }
];
const byId = id => PRODUCTS.find(p => p.id === id) || PRODUCTS[2];

// Best offering for a lead. A manual choice (lead.cofounder.product) always wins.
export function matchProduct(lead) {
  if (lead.cofounder?.product && PRODUCTS.some(p => p.id === lead.cofounder.product)) return byId(lead.cofounder.product);
  const text = `${lead.name || ''} ${lead.industry || ''} ${lead.need || ''}`;
  if (PRODUCTS[1].match.test(text)) return PRODUCTS[1];
  if (PRODUCTS[0].match.test(text)) return PRODUCTS[0];
  if (!String(lead.website || '').trim()) return PRODUCTS[3];
  return PRODUCTS[2];
}

// ---------- Email copy ----------
export function emailFor(lead, step = 'first') {
  const p = matchProduct(lead);
  const sign = `${owner()}\n${company()}, ${city()}${env().OWNER_PHONE ? `\nWhatsApp / call: ${env().OWNER_PHONE}` : ''}`;
  const optOut = 'If this is not relevant, just reply STOP and I will not contact you again.';
  const name = lead.name || 'team';
  if (step === 'followup') {
    return {
      subject: `Re: ${p.short} for ${name}`,
      text: `Hello ${name} team,\n\nA quick follow-up on my earlier note. ${p.offer.charAt(0).toUpperCase() + p.offer.slice(1)}.\n\nWould you like ${p.cta} this week? Just reply with a time that suits you.\n\n${optOut}\n\n${sign}`
    };
  }
  return {
    subject: `${p.short} for ${name}`,
    text: `Hello ${name} team,\n\nI am ${owner()} from ${company()}, ${city()}. I found your business through your public listing. Many businesses like yours find that ${p.pain}.\n\n${p.offer.charAt(0).toUpperCase() + p.offer.slice(1)}.\n\nWould you be open to ${p.cta}? Reply to this email or message me on WhatsApp${env().OWNER_PHONE ? ` (${env().OWNER_PHONE})` : ''}.\n\n${optOut}\n\n${sign}`
  };
}

async function sendEmail({ to, subject, text }) {
  const e = env();
  if (!e.RESEND_API_KEY || !to) return { ok: false, error: 'RESEND_API_KEY missing' };
  try {
    const res = await fetch(e.RESEND_API_URL || 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: e.RESEND_FROM || `${company()} <onboarding@resend.dev>`, to: [to], subject, text,
        ...(e.OWNER_EMAIL ? { reply_to: e.OWNER_EMAIL } : {})
      }),
      signal: AbortSignal.timeout(15000)
    });
    if (!res.ok) return { ok: false, error: `Email provider returned ${res.status}` };
    return { ok: true };
  } catch (error) { return { ok: false, error: String(error.message || error).slice(0, 120) }; }
}

// ---------- Settings & helpers ----------
export const defaultSettings = () => ({ enabled: false, runAt: '10:00', autoEmail: false, dailyEmailLimit: 10, followupAfterDays: 4, lastRunDate: '', lastRunAt: '', runs: [] });
const dateKey = (ms = Date.now()) => new Date(ms + IST).toISOString().slice(0, 10);
const clock = (ms = Date.now()) => new Date(ms + IST).toISOString().slice(11, 16);
const cfg = db => { db.cofounder ||= {}; for (const [k, v] of Object.entries(defaultSettings())) if (db.cofounder[k] === undefined) db.cofounder[k] = v; return db.cofounder; };
const ACTIVE = new Set(['new', 'qualified', 'contacted']);

// Which leads need an email today, and which message.
export function emailPlan(db, now = Date.now()) {
  const c = cfg(db), plan = [];
  for (const lead of db.leads) {
    const st = lead.cofounder || {};
    if (st.stopped || !ACTIVE.has(lead.status) || !EMAIL_RE.test(String(lead.email || '').trim())) continue;
    if (!st.sent1At) plan.push({ lead, step: 'first' });
    else if (!st.sent2At && now - Date.parse(st.sent1At) >= c.followupAfterDays * DAY) plan.push({ lead, step: 'followup' });
  }
  // follow-ups first (warmer), then new leads by fit score
  return plan.sort((a, b) => (a.step === b.step ? (b.lead.fitScore || 0) - (a.lead.fitScore || 0) : a.step === 'followup' ? -1 : 1));
}
const sentToday = (db, now = Date.now()) => db.leads.reduce((n, l) => n + [l.cofounder?.sent1At, l.cofounder?.sent2At].filter(t => t && dateKey(Date.parse(t)) === dateKey(now)).length, 0);

// ---------- Daily cycle ----------
export async function runCycle(ctx, { trigger = 'manual' } = {}) {
  const { getDb, save, log, id } = ctx, db = getDb(), c = cfg(db), now = Date.now();
  const canSend = c.autoEmail && Boolean(env().RESEND_API_KEY);
  const room = Math.max(0, Math.min(50, Number(c.dailyEmailLimit) || 10) - sentToday(db, now));
  const plan = emailPlan(db, now);
  const run = { id: id(), at: new Date(now).toISOString(), trigger, sent: 0, failed: 0, drafted: 0, mode: canSend ? 'auto-send' : 'draft-only', errors: [] };
  let budget = canSend ? room : 0;
  for (const { lead, step } of plan) {
    if (budget <= 0) { run.drafted++; continue; }
    const mail = emailFor(lead, step);
    const r = await sendEmail({ to: lead.email.trim(), ...mail });
    if (!r.ok) { run.failed++; run.errors.push(`${lead.name}: ${r.error}`); if (/missing|401|403/.test(r.error)) break; continue; }
    budget--; run.sent++;
    const stamp = new Date().toISOString();
    lead.cofounder = { ...(lead.cofounder || {}), product: matchProduct(lead).id, [step === 'first' ? 'sent1At' : 'sent2At']: stamp };
    if (lead.status === 'new' || lead.status === 'qualified') lead.status = 'contacted';
    lead.updatedAt = stamp;
    if (step === 'first') db.followups.push({ id: id(), leadId: lead.id, leadName: lead.name, note: `Co-founder emailed (${matchProduct(lead).short}). Check for a reply, then follow up on WhatsApp.`, dueAt: new Date(now + c.followupAfterDays * DAY).toISOString(), done: false, createdAt: stamp });
    log('cofounder_email_sent', { leadId: lead.id, step, product: matchProduct(lead).id });
    save();
    await new Promise(r2 => setTimeout(r2, 800));
  }
  c.lastRunAt = new Date().toISOString(); c.lastRunDate = dateKey();
  c.runs = [run, ...(c.runs || [])].slice(0, 20);
  const brief = buildBrief(db);
  if (trigger === 'scheduler' && env().OWNER_EMAIL && env().RESEND_API_KEY) await sendEmail({ to: env().OWNER_EMAIL, subject: `Co-founder brief ${brief.date}: ${brief.headline}`, text: briefText(brief) });
  log('cofounder_cycle', { sent: run.sent, drafted: run.drafted, failed: run.failed, mode: run.mode });
  save();
  return { run, brief };
}

// ---------- Daily brief ----------
export function buildBrief(db, now = Date.now()) {
  const c = cfg(db), day = Math.floor((now + IST) / DAY);
  const open = db.leads.filter(l => !['won', 'lost'].includes(l.status));
  const pipeline = PRODUCTS.map(p => {
    const mine = open.filter(l => matchProduct(l).id === p.id);
    return { id: p.id, name: p.short, leads: mine.length, contacted: mine.filter(l => l.cofounder?.sent1At || ['contacted', 'proposal', 'negotiation'].includes(l.status)).length, value: mine.reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0) };
  });
  const plan = emailPlan(db, now), left = Math.max(0, c.dailyEmailLimit - sentToday(db, now));
  const due = (db.followups || []).filter(f => !f.done && f.dueAt <= new Date(now).toISOString());
  const waReady = open.filter(l => l.phone && l.status === 'new' && !l.cofounder?.sent1At).slice(0, 50);
  const hot = open.filter(l => ['proposal', 'negotiation'].includes(l.status));
  const reelP = PRODUCTS[day % PRODUCTS.length], reel = reelP.reels[Math.floor(day / PRODUCTS.length) % reelP.reels.length];
  const actions = [];
  if (hot.length) actions.push(`Close deals: ${hot.length} lead(s) in proposal/negotiation (${hot.slice(0, 3).map(l => l.name).join(', ')}). Call them today.`);
  if (due.length) actions.push(`${due.length} follow-up(s) are due. Open Lead Management > Follow-ups.`);
  if (waReady.length) actions.push(`Send WhatsApp first messages to ${Math.min(waReady.length, 10)} new lead(s) (one tap each): Lead Management > WhatsApp Outreach.`);
  if (plan.length) actions.push(c.autoEmail ? `${Math.min(plan.length, left)} email(s) will go out automatically today (${plan.length} waiting).` : `${plan.length} email draft(s) are ready. Turn on auto-email or send them from the Co-Founder tab.`);
  if (!plan.length && !waReady.length) actions.push('Pipeline is thin. Run Opportunity Hunter / Autopilot to add new prospects.');
  actions.push(`Instagram today: post a Reel about "${reel}" (${reelP.short}). Pin a comment: "Comment ${reelP.dm.keyword} for a demo".`);
  actions.push('Reply to every Instagram DM within the hour using the DM replies below, then move the person to a call.');
  return {
    date: dateKey(now), headline: `${hot.length} hot, ${due.length} follow-ups due, ${plan.length} emails queued`,
    pipeline, emails: { queued: plan.length, sentToday: sentToday(db, now), left, auto: c.autoEmail, resendConfigured: Boolean(env().RESEND_API_KEY) },
    whatsappReady: waReady.length, followupsDue: due.length, hot: hot.length,
    instagram: { product: reelP.short, reel, keyword: reelP.dm.keyword, caption: `${reelP.pain.charAt(0).toUpperCase() + reelP.pain.slice(1)}. ${reelP.offer.charAt(0).toUpperCase() + reelP.offer.slice(1)}. Comment ${reelP.dm.keyword} or DM us for ${reelP.cta}. ${city()}` },
    dmReplies: PRODUCTS.map(p => ({ product: p.short, keyword: p.dm.keyword, reply: p.dm.reply })),
    actions
  };
}
export const briefText = b => `Co-founder brief ${b.date}\n${b.headline}\n\nToday\n${b.actions.map((a, i) => `${i + 1}. ${a}`).join('\n')}\n\nPipeline\n${b.pipeline.map(p => `- ${p.name}: ${p.leads} leads, ${p.contacted} contacted`).join('\n')}`;

// ---------- Routes + scheduler ----------
export function registerCofounder(app, ctx) {
  const { getDb, save, log } = ctx;
  let running = false;
  const guarded = async trigger => {
    if (running) return null;
    running = true;
    try { return await runCycle(ctx, { trigger }); } finally { running = false; }
  };
  const tick = () => {
    const c = cfg(getDb());
    if (!c.enabled || running || c.lastRunDate === dateKey() || clock() < c.runAt) return;
    void guarded('scheduler');
  };

  app.get('/api/cofounder', (_req, res) => {
    const db = getDb(), c = cfg(db), brief = buildBrief(db);
    const drafts = emailPlan(db).slice(0, 25).map(({ lead, step }) => ({ leadId: lead.id, leadName: lead.name, email: lead.email, step, product: matchProduct(lead).short, ...emailFor(lead, step) }));
    const { runs, ...settings } = c;
    res.json({ settings, runs: runs || [], running, brief, drafts, products: PRODUCTS.map(p => ({ id: p.id, name: p.name })), resendConfigured: Boolean(env().RESEND_API_KEY), ownerEmailConfigured: Boolean(env().OWNER_EMAIL) });
  });
  app.put('/api/cofounder/settings', (req, res) => {
    const b = req.body || {}, c = cfg(getDb());
    if (typeof b.enabled === 'boolean') c.enabled = b.enabled;
    if (typeof b.autoEmail === 'boolean') c.autoEmail = b.autoEmail;
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(b.runAt || '')) c.runAt = b.runAt;
    if (b.dailyEmailLimit !== undefined) c.dailyEmailLimit = Math.max(1, Math.min(50, Number(b.dailyEmailLimit) || 10));
    if (b.autoEmail === true && !env().RESEND_API_KEY) return res.status(400).json({ error: 'Add RESEND_API_KEY in Render environment first. Until then emails stay as drafts.' });
    save(); res.json({ ok: true });
  });
  app.post('/api/cofounder/run', async (_req, res) => {
    const out = await guarded('manual');
    if (!out) return res.status(409).json({ error: 'Co-founder is already running.' });
    res.json(out);
  });
  app.post('/api/cofounder/leads/:id/stop', (req, res) => {
    const lead = getDb().leads.find(l => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });
    lead.cofounder = { ...(lead.cofounder || {}), stopped: true }; log('cofounder_stop', { leadId: lead.id }); save(); res.json({ ok: true });
  });
  app.put('/api/cofounder/leads/:id/product', (req, res) => {
    const lead = getDb().leads.find(l => l.id === req.params.id);
    if (!lead || !PRODUCTS.some(p => p.id === req.body?.product)) return res.status(400).json({ error: 'Invalid lead or product.' });
    lead.cofounder = { ...(lead.cofounder || {}), product: req.body.product }; save(); res.json({ ok: true });
  });
  setInterval(tick, 60_000).unref();
  setTimeout(tick, 5000).unref();
}
