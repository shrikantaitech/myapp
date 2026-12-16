import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { rankLeads } from './ml.js';
import { registerGrowth } from './growth.js';
import { registerSocial } from './social.js';
import { bestWhatsapp, countryOfMarket, isWhatsappReady, parsePhone } from './phone.js';
import { registerOutreach, decorate, ensureWhatsapp, ensureOutreach, backfill, summary as outreachSummary, LANGS } from './outreach.js';
import { MARKET_PRESETS, OLD_DEFAULT_MARKETS, presetList } from './markets.js';
import { verifyBusiness, qualify } from './verify.js';
import { aiConfigured, askJson } from './llm.js';
import { serpBusinesses } from './serp.js';

const {
  JWT_SECRET, ADMIN_USER, ADMIN_HASH,
  ALLOWED_ORIGINS = '', FRONTEND_ORIGIN = '', PORT = 8080,
  DATA_DIR = path.join(process.cwd(), 'data'), COMPANY_NAME = 'ShrikantAI Innovation',
  COMPANY_CITY = 'Pune, Maharashtra, India',
  COMPANY_SERVICES = 'Website Development, WhatsApp Automation, CRM Software, Laundry App, Illaj Sathi AI App, Digital Marketing',
  SUPABASE_URL = '', SUPABASE_SERVICE_ROLE_KEY = '',
  RAZORPAY_KEY_ID = '', RAZORPAY_KEY_SECRET = '', RAZORPAY_WEBHOOK_SECRET = '',
  RAZORPAY_PLAN_STARTER_MONTHLY = '', RAZORPAY_PLAN_GROWTH_MONTHLY = '', RAZORPAY_PLAN_SCALE_MONTHLY = ''
} = process.env;

if (!JWT_SECRET || !ADMIN_USER || !ADMIN_HASH) {
  console.error('Missing required environment variables: JWT_SECRET, ADMIN_USER, ADMIN_HASH');
  process.exit(1);
}

const allowedOrigins = new Set([
  'http://localhost', 'https://localhost', 'capacitor://localhost',
  'http://localhost:5173', ...ALLOWED_ORIGINS.split(',').map(x => x.trim()).filter(Boolean), FRONTEND_ORIGIN.trim()
].filter(Boolean));
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: (origin, cb) => (!origin || allowedOrigins.has(origin) ? cb(null, true) : cb(new Error('Origin not allowed'))) }));
// rawBody is kept so the Instagram webhook signature can be verified.
app.use(express.json({ limit: '80kb', verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: 'draft-7', legacyHeaders: false }));

fs.mkdirSync(DATA_DIR, { recursive: true });
const dbFile = path.join(DATA_DIR, 'growth-os.json');
const defaultAutopilot = () => ({
  enabled: false,
  timezone: 'Asia/Kolkata',
  runAt: '09:00',
  dailyTargets: 2,
  countPerMarket: 3,
  markets: [...MARKET_PRESETS.india_all.cities],
  contactMode: 'whatsapp',
  industry: 'dental clinics, skin clinics, laundries and dry cleaners, salons, coaching classes, NGOs and local service businesses',
  service: servicesPlaceholder(),
  lastRunDate: '',
  lastRunAt: '',
  marketCursor: 0,
  runs: []
});
function servicesPlaceholder() { return process.env.COMPANY_SERVICES?.split(',')[0]?.trim() || 'AI Agents & Business Automation'; }
const emptyDb = () => ({ leads: [], proposals: [], followups: [], activity: [], rejected: [], refreshSessions: [], autopilot: defaultAutopilot() });
let db = emptyDb();
try {
  if (fs.existsSync(dbFile)) { const loaded = JSON.parse(fs.readFileSync(dbFile, 'utf8')); db = { ...emptyDb(), ...loaded, autopilot: { ...defaultAutopilot(), ...(loaded.autopilot || {}) } }; }
} catch (error) {
  console.error('Could not read local data store. Starting with an empty store.', error.message);
}
const supabaseEnabled = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
const supabaseHeaders = supabaseEnabled ? { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' } : {};
if (supabaseEnabled) {
  try {
    const response = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/growth_os?id=eq.1&select=data`, { headers: supabaseHeaders });
    if (!response.ok) throw new Error(`Supabase read failed (${response.status})`);
    const rows = await response.json();
    if (rows[0]?.data) db = { ...emptyDb(), ...rows[0].data, autopilot: { ...defaultAutopilot(), ...(rows[0].data.autopilot || {}) } };
    else {
      const seed = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/growth_os`, { method: 'POST', headers: { ...supabaseHeaders, Prefer: 'return=minimal' }, body: JSON.stringify({ id: 1, data: db }) });
      if (!seed.ok) throw new Error(`Supabase initialization failed (${seed.status})`);
    }
    console.log('Supabase persistent storage connected.');
  } catch (error) {
    // Never continue with an empty store: the next save would overwrite the real data.
    console.error('Supabase unavailable; refusing to start:', error.message);
    process.exit(1);
  }
}
let remoteWriteQueue = Promise.resolve();
const save = () => {
  const tmp = `${dbFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, dbFile);
  if (supabaseEnabled) {
    remoteWriteQueue = remoteWriteQueue.then(async () => {
      const response = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/growth_os?id=eq.1`, {
        method: 'PATCH', headers: { ...supabaseHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({ data: db, updated_at: now() })
      });
      if (!response.ok) throw new Error(`Supabase save failed (${response.status})`);
    }).catch(error => console.error('Persistent database write failed:', error.message));
  }
};
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const hashRefreshToken = value => crypto.createHash('sha256').update(value).digest('hex');
const createRefreshSession = user => {
  db.refreshSessions ||= [];
  const timestamp = Date.now();
  db.refreshSessions = db.refreshSessions.filter(x => Date.parse(x.expiresAt) > timestamp);
  const userSessions = db.refreshSessions.filter(x => x.user === user).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  while (userSessions.length >= 5) {
    const oldest = userSessions.shift();
    db.refreshSessions = db.refreshSessions.filter(x => x.tokenHash !== oldest.tokenHash);
  }
  const refreshToken = crypto.randomBytes(48).toString('base64url');
  db.refreshSessions.push({ tokenHash: hashRefreshToken(refreshToken), user, role: 'admin', expiresAt: new Date(timestamp + 30 * 86400000).toISOString(), createdAt: now() });
  return refreshToken;
};
const accessToken = user => jwt.sign({ sub: user, role: 'admin' }, JWT_SECRET, { expiresIn: '15m' });
const log = (event, details = {}) => {
  db.activity.unshift({ id: id(), event, at: now(), ...details });
  db.activity = db.activity.slice(0, 250);
  save();
  console.log(JSON.stringify({ event, at: now(), ...details }));
};
const safeText = (v, max = 500) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const services = COMPANY_SERVICES.split(',').map(x => x.trim()).filter(Boolean);

app.get('/health', (_req, res) => res.json({ ok: true, service: 'ShrikantAI Growth OS API', timestamp: now(), aiConfigured: aiConfigured(), freeDiscovery: true }));

app.post('/auth/login', rateLimit({ windowMs: 15 * 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res) => {
  const { user, password } = req.body ?? {};
  const ok = typeof user === 'string' && typeof password === 'string' && user === ADMIN_USER && await bcrypt.compare(password, ADMIN_HASH);
  if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
  log('login', { user: ADMIN_USER });
  const refreshToken = createRefreshSession(user);
  save();
  res.json({ token: accessToken(user), refreshToken, user });
});

app.post('/auth/refresh', rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }), (req, res) => {
  const raw = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  if (!raw || raw.length > 256) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  db.refreshSessions ||= [];
  const digest = hashRefreshToken(raw);
  const index = db.refreshSessions.findIndex(x => x.tokenHash === digest);
  const session = index >= 0 ? db.refreshSessions[index] : null;
  if (!session || Date.parse(session.expiresAt) <= Date.now()) {
    if (index >= 0) { db.refreshSessions.splice(index, 1); save(); }
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
  db.refreshSessions.splice(index, 1); // rotate: a refresh token can be used only once
  const nextRefreshToken = createRefreshSession(session.user);
  save();
  res.json({ token: accessToken(session.user), refreshToken: nextRefreshToken, user: session.user });
});

app.post('/auth/logout', (req, res) => {
  const raw = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : '';
  if (raw) {
    db.refreshSessions ||= [];
    const digest = hashRefreshToken(raw);
    db.refreshSessions = db.refreshSessions.filter(x => x.tokenHash !== digest);
    save();
  }
  res.json({ ok: true });
});

const auth = (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new Error('Missing token');
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Insufficient permissions.' });
    next();
  } catch { res.status(401).json({ error: 'Session expired. Please sign in again.' }); }
};
// Public client acquisition and SaaS checkout endpoints. These are intentionally
// outside /api auth so prospective customers can enquire and subscribe.
const publicPlans = [
  { id: 'starter', name: 'Starter', price: 2999, cycle: 'monthly', description: 'A simple digital foundation for a growing business.', features: ['Business CRM workspace', 'Lead capture & pipeline', 'Monthly performance review'] },
  { id: 'growth', name: 'Growth', price: 5999, cycle: 'monthly', description: 'Consistent lead follow-up and customer operations.', features: ['Everything in Starter', 'WhatsApp-ready follow-up workflows', 'Sales & revenue dashboard'] },
  { id: 'scale', name: 'Scale', price: 11999, cycle: 'monthly', description: 'A connected operating system for an ambitious team.', features: ['Everything in Growth', 'Advanced workflow setup', 'Priority implementation support'] }
];
const razorpayPlanIds = { starter: RAZORPAY_PLAN_STARTER_MONTHLY, growth: RAZORPAY_PLAN_GROWTH_MONTHLY, scale: RAZORPAY_PLAN_SCALE_MONTHLY };
app.get('/public/plans', (_req, res) => res.json({ plans: publicPlans, checkoutConfigured: Boolean(RAZORPAY_KEY_ID && RAZORPAY_KEY_SECRET && Object.values(razorpayPlanIds).every(Boolean)) }));
app.post('/public/lead-capture', rateLimit({ windowMs: 10 * 60_000, limit: 6, standardHeaders: 'draft-7', legacyHeaders: false }), (req, res) => {
  const b = req.body || {};
  if (safeText(b.website, 180)) return res.status(400).json({ error: 'Invalid enquiry.' }); // honeypot
  const name = safeText(b.name, 160), email = safeText(b.email, 180).toLowerCase(), phone = safeText(b.phone, 40);
  if (!name || (!email && !phone) || b.consent !== true || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) return res.status(400).json({ error: 'Please provide your name and a valid email or phone number.' });
  db.leads ||= [];
  const duplicate = db.leads.find(x => (email && x.email?.toLowerCase() === email) || (phone && x.phone === phone));
  if (duplicate) return res.status(200).json({ ok: true, message: 'Your enquiry is already with our team. We will follow up shortly.' });
  const lead = { id: id(), name, website: '', industry: safeText(b.industry, 100), location: safeText(b.location, 160) || 'India', contact: safeText(b.contact, 120), email, phone, need: safeText(b.need, 1000), evidence: '', sourceUrl: 'Public ShrikantAI enquiry page', fitScore: 65, estimatedValue: 0, status: 'new', notes: `Inbound enquiry · ${safeText(b.service, 120) || 'General'} · Consent: ${b.consent === true ? 'yes' : 'not recorded'}`, leadSource: 'public_website', createdAt: now(), updatedAt: now() };
  ensureWhatsapp(lead); ensureOutreach(lead); db.leads.unshift(lead); log('public_enquiry_received', { leadId: lead.id, service: safeText(b.service, 120) }); save();
  res.status(201).json({ ok: true, message: 'Thank you. Your enquiry has been sent to ShrikantAI Innovation.' });
});
app.post('/public/checkout', rateLimit({ windowMs: 10 * 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res) => {
  const b = req.body || {}, plan = publicPlans.find(x => x.id === safeText(b.plan, 30));
  const email = safeText(b.email, 180), phone = safeText(b.phone, 40), customer = safeText(b.name, 120);
  if (!plan || !customer || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Choose a plan and enter your name and valid email.' });
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET || !razorpayPlanIds[plan.id]) return res.status(503).json({ error: 'Online subscription checkout is not configured yet. Please send an enquiry and our team will help you activate the plan.' });
  try {
    const authHeader = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString('base64');
    const response = await fetch('https://api.razorpay.com/v1/subscriptions', { method: 'POST', headers: { Authorization: `Basic ${authHeader}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ plan_id: razorpayPlanIds[plan.id], total_count: 120, quantity: 1, customer_notify: 1, notes: { customer, email, phone, local_plan: plan.id, company: COMPANY_NAME } }) });
    const result = await response.json();
    if (!response.ok) return res.status(502).json({ error: result.error?.description || 'Could not create a subscription. Please try again.' });
    ensureRevenue();
    db.subscriptions.unshift({ id: id(), customer, email, phone, plan: plan.name, planKey: plan.id, amount: plan.price, billing: 'monthly', status: 'pending', startedAt: now(), nextBillingAt: '', notes: 'Awaiting customer authorisation in Razorpay', provider: 'razorpay', providerSubscriptionId: result.id, shortUrl: result.short_url || '' });
    save(); log('subscription_checkout_created', { providerSubscriptionId: result.id, plan: plan.id });
    res.status(201).json({ ok: true, checkoutUrl: result.short_url, subscriptionId: result.id });
  } catch (error) { res.status(502).json({ error: 'Payment provider is temporarily unavailable. Please try again.' }); }
});
app.post('/public/razorpay-webhook', (req, res) => {
  if (!RAZORPAY_WEBHOOK_SECRET) return res.status(503).json({ error: 'Webhook secret is not configured.' });
  const signature = req.headers['x-razorpay-signature'];
  const expected = crypto.createHmac('sha256', RAZORPAY_WEBHOOK_SECRET).update(req.rawBody || Buffer.from('')).digest('hex');
  const a = Buffer.from(String(signature || '')), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Invalid webhook signature.' });
  const event = req.body?.event, entity = req.body?.payload?.subscription?.entity, payment = req.body?.payload?.payment?.entity;
  const providerId = entity?.id || payment?.subscription_id;
  ensureRevenue();
  const sub = db.subscriptions.find(x => x.providerSubscriptionId === providerId);
  if (sub && ['subscription.activated', 'subscription.charged', 'subscription.paused', 'subscription.halted', 'subscription.cancelled'].includes(event)) {
    if (event === 'subscription.activated' || event === 'subscription.charged') sub.status = 'active';
    if (event === 'subscription.paused' || event === 'subscription.halted') sub.status = 'paused';
    if (event === 'subscription.cancelled') sub.status = 'cancelled';
    if (entity?.current_end) sub.nextBillingAt = new Date(entity.current_end * 1000).toISOString();
    if (event === 'subscription.charged' && payment) {
      const paymentId = payment.id;
      if (!db.payments.some(x => x.reference === paymentId)) db.payments.unshift({ id: id(), customer: sub.customer, amount: Number(payment.amount || 0) / 100, service: `${sub.plan} subscription`, status: 'paid', dueAt: '', reference: paymentId, createdAt: now(), paidAt: now(), provider: 'razorpay' });
    }
    save(); log('subscription_webhook_processed', { event, providerSubscriptionId: providerId });
  }
  res.json({ ok: true });
});

app.use('/api', auth);

app.get('/api/bootstrap', (_req, res) => {
  res.json({ company: COMPANY_NAME, city: COMPANY_CITY, services, model: 'Free public-data engine', counts: {
    leads: db.leads.length,
    qualified: db.leads.filter(x => ['qualified', 'contacted', 'proposal', 'negotiation', 'won'].includes(x.status)).length,
    proposals: db.proposals.length,
    followupsDue: db.followups.filter(x => !x.done && x.dueAt <= now()).length,
    won: db.leads.filter(x => x.status === 'won').length,
    pipelineValue: db.leads.filter(x => !['lost', 'won'].includes(x.status)).reduce((s, x) => s + (Number(x.estimatedValue) || 0), 0)
  }, outreach: outreachSummary(db), marketPresets: presetList(), activity: db.activity.slice(0, 8) });
});

// One-time upgrades: Autopilot used to ship with a short list of markets, and older leads have no WhatsApp or outreach data yet.
if (JSON.stringify(db.autopilot?.markets) === JSON.stringify(OLD_DEFAULT_MARKETS)) db.autopilot.markets = [...MARKET_PRESETS.india_all.cities];
if (backfill(db)) save();

registerGrowth(app, () => db);
registerSocial(app, { getDb: () => db, save, log, id });
registerOutreach(app, { getDb: () => db, save, log, id });
app.get('/api/insights', (_req, res) => res.json(rankLeads(db)));

// Founder-only sales intelligence. Scores are derived from saved CRM records;
// optional AI adds coaching language but never invents contact facts or outcomes.
app.post('/api/sales/intelligence', async (_req, res) => {
  const current = now();
  const openLeads = db.leads.filter(x => !['won', 'lost'].includes(x.status));
  const followupsByLead = new Map();
  for (const item of db.followups.filter(x => !x.done)) {
    const list = followupsByLead.get(item.leadId) || [];
    list.push(item); followupsByLead.set(item.leadId, list);
  }
  const scored = openLeads.map(lead => {
    const statusWeight = ({ negotiation: 30, proposal: 26, qualified: 22, contacted: 16, new: 12 })[lead.status] || 8;
    const fit = Math.max(0, Math.min(100, Number(lead.fitScore) || 0));
    const value = Math.max(0, Number(lead.estimatedValue) || 0);
    const ageDays = Math.max(0, (Date.now() - Date.parse(lead.updatedAt || lead.createdAt || current)) / 86400000);
    const pending = followupsByLead.get(lead.id) || [];
    const overdue = pending.filter(x => Date.parse(x.dueAt) <= Date.now()).length;
    const recency = Math.max(0, 18 - Math.min(18, ageDays * 1.5));
    const valuePoints = value > 0 ? Math.min(15, Math.log10(value + 1) * 4) : 0;
    const score = Math.round(Math.min(100, statusWeight + fit * .25 + recency + valuePoints + Math.min(20, overdue * 10)));
    let action = 'Review the business and identify one specific problem to discuss.';
    if (overdue) action = `Complete the ${overdue} overdue follow-up${overdue > 1 ? 's' : ''} first.`;
    else if (lead.status === 'proposal') action = 'Ask whether the proposal was reviewed and clarify the decision timeline.';
    else if (lead.status === 'negotiation') action = 'Resolve the remaining objection and confirm the next decision step.';
    else if (lead.status === 'qualified') action = 'Book a short discovery call and confirm needs, budget and decision-maker.';
    else if (lead.status === 'contacted') action = 'Send a relevant follow-up based on the last conversation.';
    else if (lead.status === 'new') action = 'Research the business and send a personalized first introduction.';
    return { id: lead.id, name: lead.name, industry: lead.industry || 'Not specified', status: lead.status, score, fitScore: fit, estimatedValue: value, ageDays: Math.floor(ageDays), overdueFollowups: overdue, action, evidence: safeText(lead.need || lead.evidence || '', 400) };
  }).sort((a, b) => b.score - a.score).slice(0, 12);

  const base = {
    mode: 'rules', generatedAt: current,
    summary: { openLeads: openLeads.length, prioritized: scored.length, overdueFollowups: db.followups.filter(x => !x.done && Date.parse(x.dueAt) <= Date.now()).length },
    priorities: scored,
    dailyPlan: scored.slice(0, 3).map(x => ({ leadId: x.id, leadName: x.name, task: x.action })),
    coaching: 'Priorities are based on saved lead status, fit score, estimated value, record recency and overdue follow-ups. Verify the business context before contacting anyone.'
  };
  if (scored.length && aiConfigured()) {
    const ai = await askJson(
      'You are a careful B2B sales coach. Use only supplied CRM facts. Never invent facts, contact details, customer intent, revenue, or guarantees. Return JSON with dailyPlan (array of objects with leadId, leadName, task), coaching (string), and opportunities (array of strings). Keep tasks specific, respectful and non-spammy.',
      JSON.stringify({ leads: scored.slice(0, 8), company: COMPANY_NAME, targetMarket: 'Dental and local service businesses in Pune' })
    );
    if (ai?.data) {
      const allowedIds = new Set(scored.map(x => x.id));
      const dailyPlan = Array.isArray(ai.data.dailyPlan) ? ai.data.dailyPlan.filter(x => allowedIds.has(x.leadId)).slice(0, 5).map(x => ({ leadId: x.leadId, leadName: scored.find(y => y.id === x.leadId)?.name || '', task: safeText(x.task, 500) })) : base.dailyPlan;
      return res.json({ ...base, mode: 'ai-assisted', dailyPlan, coaching: safeText(ai.data.coaching || base.coaching, 1000), opportunities: Array.isArray(ai.data.opportunities) ? ai.data.opportunities.slice(0, 5).map(x => safeText(x, 300)) : [], provider: ai.provider });
    }
  }
  res.json(base);
});

// Generate a human-reviewed, lead-specific sales draft. No outbound message is sent.
app.post('/api/sales/pitch', rateLimit({ windowMs: 10 * 60_000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res) => {
  const leadId = safeText(req.body?.leadId, 100);
  if (!leadId) return res.status(400).json({ error: 'A lead ID is required.' });
  const lead = db.leads.find(item => item.id === leadId);
  if (!lead) return res.status(404).json({ error: 'Prospect not found in your CRM.' });
  if (['won', 'lost'].includes(lead.status)) return res.status(409).json({ error: 'Sales drafts are available only for open prospects.' });

  const context = {
    businessName: safeText(lead.name, 160), industry: safeText(lead.industry, 100) || 'local business',
    location: safeText(lead.location, 160), website: safeText(lead.website, 300),
    statedNeed: safeText(lead.need, 700), verifiedEvidence: safeText(lead.evidence, 700),
    currentStage: lead.status, contactName: safeText(lead.contact, 100),
    company: COMPANY_NAME, senderLocation: COMPANY_CITY,
    services: services
  };
  const fallback = {
    whatsapp: `Hello ${context.contactName || 'there'}, I’m reaching out from ${COMPANY_NAME}. We help ${context.industry} businesses improve their digital enquiries and customer follow-up. I’d be happy to understand how ${context.businessName} currently handles new enquiries and share one or two relevant ideas. Would a brief 10-minute conversation this week be convenient?`,
    emailSubject: `A practical growth idea for ${context.businessName}`,
    emailBody: `Hello ${context.contactName || 'there'},\n\nI’m Shrikant from ${COMPANY_NAME}. We work on practical digital solutions for businesses, including websites, WhatsApp automation and CRM workflows.\n\nI’d like to understand how ${context.businessName} currently attracts and follows up with enquiries, then suggest only the improvements that are relevant to your workflow.\n\nWould you be open to a short 10-minute conversation?\n\nRegards,\nShrikant\n${COMPANY_NAME}`,
    callOpener: `Hello, this is Shrikant from ${COMPANY_NAME}. Is this a convenient time for one quick question about how ${context.businessName} manages new customer enquiries?`,
    objections: [
      { objection: 'We already have someone handling this.', response: 'That makes sense. I’m not suggesting replacing what works. If useful, we can briefly review whether there are any gaps in enquiry response or follow-up.' },
      { objection: 'Please share details first.', response: 'Certainly. Which area is most relevant right now: website enquiries, WhatsApp follow-up, or organising leads? I’ll send only the relevant details.' }
    ],
    nextFollowup: 'If there is no reply, wait 3–4 business days, then send one brief, relevant follow-up. Stop if they decline.'
  };
  let draft = fallback;
  let mode = 'template';
  let provider = '';
  if (aiConfigured()) {
    const ai = await askJson(
      'You are a thoughtful B2B sales copywriter for a small Indian technology company. Create a concise, respectful and specific first-contact draft. Use only the supplied CRM facts. Do not invent clinic problems, technology stack, results, patient volumes, contact names, existing tools or buying intent. If no verified need is supplied, ask a discovery question instead of claiming a problem. No medical claims, guarantees, pressure, false urgency or deceptive personalization. Return JSON: whatsapp (under 650 characters), emailSubject (under 100 characters), emailBody (under 1200 characters), callOpener (under 350 characters), objections (2-3 objects with objection and response), nextFollowup (under 300 characters).',
      JSON.stringify(context)
    );
    if (ai?.data) {
      const data = ai.data;
      draft = {
        whatsapp: safeText(data.whatsapp, 650) || fallback.whatsapp,
        emailSubject: safeText(data.emailSubject, 100) || fallback.emailSubject,
        emailBody: safeText(data.emailBody, 1200) || fallback.emailBody,
        callOpener: safeText(data.callOpener, 350) || fallback.callOpener,
        objections: Array.isArray(data.objections) ? data.objections.slice(0, 3).map(item => ({ objection: safeText(item?.objection, 180), response: safeText(item?.response, 350) })).filter(item => item.objection && item.response) : fallback.objections,
        nextFollowup: safeText(data.nextFollowup, 300) || fallback.nextFollowup
      };
      mode = 'ai-assisted'; provider = ai.provider || '';
    }
  }
  res.json({ lead: { id: lead.id, name: lead.name }, mode, provider, generatedAt: now(), draft, disclaimer: 'Draft only. Verify every detail, personalize it using your real conversation, and obtain approval before sending. This endpoint never sends messages.' });
});

// Founder acquisition audit: a structured opportunity brief based only on saved CRM facts.
// It is not a live website scan, SEO audit, or proof of a prospect's buying intent.
app.post('/api/acquisition/audit/:id', rateLimit({ windowMs: 10 * 60_000, limit: 25, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res) => {
  const lead = db.leads.find(item => item.id === safeText(req.params.id, 100));
  if (!lead) return res.status(404).json({ error: 'Prospect not found in your CRM.' });
  const context = {
    businessName: safeText(lead.name, 160), industry: safeText(lead.industry, 100) || 'Not specified',
    location: safeText(lead.location, 160), website: safeText(lead.website, 300),
    emailPublished: Boolean(safeText(lead.email, 180)), phonePublished: Boolean(safeText(lead.phone, 80)),
    statedNeed: safeText(lead.need, 700), recordedEvidence: safeText(lead.evidence, 700),
    sourceUrl: safeText(lead.sourceUrl, 400), verifiedAt: safeText(lead.verifiedAt, 60),
    fitScore: Math.max(0, Math.min(100, Number(lead.fitScore) || 0)),
    salesStage: safeText(lead.status, 30), company: COMPANY_NAME, services
  };
  const fallback = {
    executiveSummary: `${context.businessName} is a potential ${context.industry} prospect in ${context.location || 'an unconfirmed location'}. The CRM currently contains limited information, so validate the business's priorities before proposing a solution.`,
    observedFacts: [
      `Industry recorded: ${context.industry}.`,
      `Website recorded: ${context.website || 'No website URL recorded in CRM.'}.`,
      `Public contact details recorded: ${context.phonePublished ? 'phone' : ''}${context.phonePublished && context.emailPublished ? ' and ' : ''}${context.emailPublished ? 'email' : ''}${!context.phonePublished && !context.emailPublished ? 'none' : ''}.`,
      context.recordedEvidence ? `Existing CRM evidence: ${context.recordedEvidence}` : 'No additional verified evidence recorded.'
    ],
    opportunities: [
      { area: 'Enquiry capture', hypothesis: 'A simple enquiry journey may help make it easier for prospective customers to contact the business.', validation: 'Ask which channels currently bring enquiries and where enquiries are recorded.' },
      { area: 'Response and follow-up', hypothesis: 'A consistent response and follow-up workflow may reduce manual coordination.', validation: 'Ask who responds to new enquiries, typical response time and how follow-ups are tracked.' },
      { area: 'Online presence', hypothesis: 'The business may benefit from reviewing how clearly its services and contact options are presented online.', validation: 'Review the public website together with the business owner; no live website scan was performed by this report.' }
    ],
    recommendedService: 'Discovery call first; recommend website, WhatsApp automation or CRM only after a confirmed need.',
    discoveryQuestions: ['How do new customers currently discover and contact your business?', 'Where do you record enquiries and follow-ups today?', 'What is the one improvement you would prioritize this quarter?', 'Who would evaluate and approve a solution, and what budget or timeline should we plan around?'],
    experiment: ['Agree on one measurable enquiry or follow-up problem.', 'Record a baseline for the current process with the prospect.', 'Run a small, time-boxed workflow pilot with the prospect’s approval.', 'Review actual results together before discussing a paid rollout.'],
    proposalOutline: ['Confirmed business problem and current workflow', 'Agreed scope and exclusions', 'Implementation timeline and responsibilities', 'One-time and recurring fees, with assumptions', 'Success measures, support terms and review date'],
    confidence: 'Low until the prospect confirms a business problem and the relevant workflow.',
    caveats: ['This report uses saved CRM information only.', 'No live website, SEO, social profile, traffic, competitor or patient-volume audit was performed.', 'Opportunity statements are hypotheses, not claims about this business.', 'No buying intent, revenue impact or conversion outcome is guaranteed.']
  };
  let report = fallback, mode = 'rules', provider = '';
  if (aiConfigured()) {
    const ai = await askJson(
      'You are a careful B2B growth consultant for an Indian small technology company. Produce a practical prospect opportunity brief using ONLY supplied CRM facts. Never claim you visited or scanned a website. Never invent website features, SEO rankings, traffic, social activity, patient counts, revenue, pain points, competitors, buying intent or outcomes. Separate observed facts from hypotheses and give a validation question for each hypothesis. Recommend discovery before selling. No guarantees, medical claims, pressure or fabricated personalization. Return JSON: executiveSummary string; observedFacts array of strings; opportunities array of objects {area,hypothesis,validation}; recommendedService string; discoveryQuestions array of strings; experiment array of strings; proposalOutline array of strings; confidence string; caveats array of strings.',
      JSON.stringify(context)
    );
    if (ai?.data) {
      const d = ai.data;
      const strings = (v, max, limit) => Array.isArray(v) ? v.slice(0, limit).map(x => safeText(x, max)).filter(Boolean) : [];
      const opportunities = Array.isArray(d.opportunities) ? d.opportunities.slice(0, 5).map(x => ({ area: safeText(x?.area, 100), hypothesis: safeText(x?.hypothesis, 350), validation: safeText(x?.validation, 350) })).filter(x => x.area && x.hypothesis && x.validation) : [];
      report = {
        executiveSummary: safeText(d.executiveSummary, 700) || fallback.executiveSummary,
        observedFacts: strings(d.observedFacts, 300, 8).length ? strings(d.observedFacts, 300, 8) : fallback.observedFacts,
        opportunities: opportunities.length ? opportunities : fallback.opportunities,
        recommendedService: safeText(d.recommendedService, 350) || fallback.recommendedService,
        discoveryQuestions: strings(d.discoveryQuestions, 300, 7).length ? strings(d.discoveryQuestions, 300, 7) : fallback.discoveryQuestions,
        experiment: strings(d.experiment, 300, 6).length ? strings(d.experiment, 300, 6) : fallback.experiment,
        proposalOutline: strings(d.proposalOutline, 250, 7).length ? strings(d.proposalOutline, 250, 7) : fallback.proposalOutline,
        confidence: safeText(d.confidence, 250) || fallback.confidence,
        caveats: strings(d.caveats, 250, 6).length ? strings(d.caveats, 250, 6) : fallback.caveats
      };
      mode = 'ai-assisted'; provider = ai.provider || '';
    }
  }
  res.json({ lead: { id: lead.id, name: lead.name }, mode, provider, generatedAt: now(), report, disclaimer: 'Internal sales research aid only. Validate all hypotheses with the business before preparing or sending a proposal.' });
});

app.get('/api/leads', (req, res) => {
  const q = safeText(req.query.q, 120).toLowerCase();
  const status = safeText(req.query.status, 30);
  const wa = safeText(req.query.wa, 20), stage = safeText(req.query.stage, 30), lang = LANGS.includes(req.query.lang) ? req.query.lang : 'en';
  let items = [...db.leads];
  if (status && status !== 'all') items = items.filter(x => x.status === status);
  if (q) items = items.filter(x => [x.name, x.industry, x.location, x.need, x.email].join(' ').toLowerCase().includes(q));
  if (wa === 'ready') items = items.filter(x => isWhatsappReady(x.whatsapp));
  if (wa === 'none') items = items.filter(x => !isWhatsappReady(x.whatsapp));
  if (stage && stage !== 'all') items = items.filter(x => (x.outreach?.stage || 'not_started') === stage);
  res.json({ leads: items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(x => decorate(x, lang)) });
});

app.post('/api/leads', (req, res) => {
  const b = req.body ?? {};
  const name = safeText(b.name, 160);
  if (!name) return res.status(400).json({ error: 'Business name is required.' });
  const website = safeText(b.website, 500);
  const duplicate = db.leads.find(x => (website && x.website === website) || x.name.toLowerCase() === name.toLowerCase());
  if (duplicate) return res.status(409).json({ error: 'This business is already in your CRM.', lead: duplicate });
  const lead = {
    id: id(), name, website, industry: safeText(b.industry, 100), location: safeText(b.location, 160),
    contact: safeText(b.contact, 120), email: safeText(b.email, 180), phone: safeText(b.phone, 60),
    need: safeText(b.need, 1000), evidence: safeText(b.evidence, 1200), sourceUrl: safeText(b.sourceUrl, 600),
    fitScore: Math.max(0, Math.min(100, Number(b.fitScore) || 50)), estimatedValue: Math.max(0, Number(b.estimatedValue) || 0),
    status: ['new','qualified','contacted','proposal','negotiation','won','lost'].includes(b.status) ? b.status : 'new',
    notes: safeText(b.notes, 2000), createdAt: now(), updatedAt: now()
  };
  ensureWhatsapp(lead); ensureOutreach(lead);
  db.leads.unshift(lead); log('lead_created', { leadId: lead.id, name: lead.name });
  res.status(201).json({ lead: decorate(lead) });
});

app.patch('/api/leads/:id', (req, res) => {
  const lead = db.leads.find(x => x.id === req.params.id);
  if (!lead) return res.status(404).json({ error: 'Lead not found.' });
  const b = req.body ?? {};
  for (const key of ['name','website','industry','location','contact','email','phone','need','evidence','sourceUrl','notes']) {
    if (key in b) lead[key] = safeText(b[key], key === 'notes' || key === 'need' ? 2000 : 600);
  }
  if ('estimatedValue' in b) lead.estimatedValue = Math.max(0, Number(b.estimatedValue) || 0);
  if ('fitScore' in b) lead.fitScore = Math.max(0, Math.min(100, Number(b.fitScore) || 0));
  if ('status' in b && ['new','qualified','contacted','proposal','negotiation','won','lost'].includes(b.status)) lead.status = b.status;
  if (!['won', 'lost'].includes(lead.status)) delete lead.closedAt; else lead.closedAt ||= now();
  if ('phone' in b || 'location' in b) ensureWhatsapp(lead, { force: 'phone' in b });
  lead.updatedAt = now(); save();
  res.json({ lead: decorate(lead) });
});

app.delete('/api/leads/:id', (req, res) => {
  const before = db.leads.length;
  db.leads = db.leads.filter(x => x.id !== req.params.id);
  if (before === db.leads.length) return res.status(404).json({ error: 'Lead not found.' });
  db.followups = db.followups.filter(x => x.leadId !== req.params.id);
  save(); res.json({ ok: true });
});

// Free public-data discovery. Uses OpenStreetMap Nominatim + Overpass; no AI key or billing.
const geoCache = new Map();
const osmResultsCache = new Map();
const osmHeaders = { 'User-Agent': 'ShrikantAI-GrowthOS/3.0 (public OpenStreetMap business discovery)', 'Accept': 'application/json' };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function readJsonResponse(response, serviceName) {
  const contentType = response.headers.get('content-type') || '';
  const body = await response.text();

  if (!response.ok) {
    throw new Error(`${serviceName} returned HTTP ${response.status}.`);
  }

  const trimmed = body.trim();

  if (!trimmed || trimmed.startsWith('<') ||
      contentType.includes('xml') || contentType.includes('html')) {
    throw new Error(`${serviceName} returned XML/HTML instead of JSON.`);
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    throw new Error(`${serviceName} returned an invalid JSON response.`);
  }
}


async function geocodeMarket(city) {
  if (geoCache.has(city)) return geoCache.get(city);

  await sleep(1100);

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', city);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');

  const response = await fetch(url, {
    headers: osmHeaders,
    signal: AbortSignal.timeout(15000)
  });

  const rows = await readJsonResponse(response, 'Nominatim');

  if (!Array.isArray(rows) || !rows.length) {
    throw new Error(`Could not locate "${city}". Try a city name with country.`);
  }

  const point = {
    lat: Number(rows[0].lat),
    lon: Number(rows[0].lon),
    label: rows[0].display_name || city
  };

  if (!Number.isFinite(point.lat) || !Number.isFinite(point.lon)) {
    throw new Error('Map service returned invalid location coordinates.');
  }

  geoCache.set(city, point);
  return point;
}

function osmCategory(tags = {}) {
  const raw = tags.amenity || tags.healthcare || tags.office || tags.shop || tags.tourism || tags.craft || tags.building || 'business';
  return String(raw).replaceAll('_',' ').replace(/\b\w/g, c => c.toUpperCase());
}
function osmWebsite(tags = {}) {
  return safeText(tags.website || tags['contact:website'] || tags.url || '', 500);
}
function osmSource(element) { return `https://www.openstreetmap.org/${element.type}/${element.id}`; }

async function fetchOsmBusinesses(city, count) {
  const cached = osmResultsCache.get(city);

  if (cached && Date.now() - cached.at < 6 * 60 * 60 * 1000) {
    return cached.items.slice();
  }

  const point = await geocodeMarket(city);
  const radius = 12000;

  // Exact-key lookups use Overpass tag indexes (much lighter than key regex). Category is filtered below.
  const around = `(around:${radius},${point.lat},${point.lon})`;
  const query = `[out:json][timeout:25];(nwr["website"]["name"]${around};nwr["contact:website"]["name"]${around};);out center tags 600;`;
  const endpoints = (process.env.OVERPASS_URLS || 'https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter,https://maps.mail.ru/osm/tools/overpass/api/interpreter')
    .split(',').map(x => x.trim()).filter(Boolean);

  let lastError = 'Public map data service is busy.';

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          ...osmHeaders,
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(35000)
      });

      const data = await readJsonResponse(response, 'Overpass');

      if (!Array.isArray(data.elements)) {
        throw new Error('Overpass returned unexpected data.');
      }

      const isBusiness = el => ['amenity', 'healthcare', 'office', 'shop', 'craft', 'tourism'].some(k => el.tags?.[k]);
      const items = data.elements.filter(isBusiness).map(el => {
        const tags = el.tags || {};
        const category = osmCategory(tags);
        const website = osmWebsite(tags);
        const email = safeText(tags.email || tags['contact:email'] || '', 180);
        const phone = safeText(tags.phone || tags['contact:phone'] || '', 60);
        const address = [
          tags['addr:housenumber'],
          tags['addr:street'],
          tags['addr:city'] || tags['addr:suburb']
        ].filter(Boolean).join(' ');

        const name = safeText(tags.name || tags['name:en'], 160);

        return {
          element: el,
          name,
          category,
          website,
          email,
          phone,
          address,
          tags
        };
      }).filter(x => x.name && x.name.length > 1);

      osmResultsCache.set(city, {
        at: Date.now(),
        items
      });

      return items.slice();

    } catch (error) {
      lastError = error.name === 'TimeoutError'
        ? 'Public map data service timed out.'
        : `${error.message}${error.cause?.code ? ` (${error.cause.code})` : ''}`;

      console.warn(`Overpass endpoint failed (${endpoint}):`, lastError);
    }
  }

  throw new Error(
    `${lastError} Free discovery can be retried later; no paid service was used.`
  );
}
  
// SerpApi first (if configured), OpenStreetMap as backup. Rotates industry and result page to find new businesses.
async function findCandidates(city, industry, count) {
  if (process.env.SERPAPI_KEY) {
    try {
      const terms = String(industry || '').split(/[,;]+|\band\b/).map(x => x.trim()).filter(Boolean);
      db.serpCursor ||= {};
      const turn = db.serpCursor[city] || 0;
      const term = terms[turn % (terms.length || 1)] || 'businesses';
      const start = (Math.floor(turn / (terms.length || 1)) % 5) * 20;
      const { items, cached } = await serpBusinesses({ query: term, point: await geocodeMarket(city), start });
      db.serpCursor[city] = turn + 1;
      if (items.length) return { items, source: 'Google Maps (SerpApi)' };
      console.warn(`SerpApi returned no results (cached: ${cached}).`);
    } catch (error) { console.warn('SerpApi failed:', error.message); }
  }
  return { items: await fetchOsmBusinesses(city, count), source: 'OpenStreetMap' };
}

// contact 'whatsapp' keeps only businesses with a WhatsApp-capable number (a mobile, or a number their own website links to WhatsApp).
// contact 'any' keeps every verified business that publishes a phone or email.
const parseWaLink = (digits, country) => { const p = parsePhone(`+${digits}`, country); return p?.iso ? p : parsePhone(digits, country) || p; };

async function discoverForMarket({ city, service, industry, count, contact = 'any', onStep = () => {} }) {
  const added = []; const seen = new Set();
  const country = countryOfMarket(city), wantWa = contact === 'whatsapp';
  const industryWords = String(industry || '').toLowerCase().split(/[,;\s]+/).filter(x => x.length > 3);
  const keyOf = n => n.toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  db.noWhatsapp ||= [];
  const known = new Set([...db.leads.map(x => keyOf(x.name)), ...db.rejected]);
  const noWa = new Set(db.noWhatsapp);
  const relevant = item => industryWords.some(w => `${item.category} ${item.name}`.toLowerCase().includes(w));
  const listingWa = item => bestWhatsapp([{ raw: item.phone, source: 'Mobile number on their Google Maps listing' }], country);
  // Search more pages until the target is met. SERP_MAX_PER_RUN caps credits spent per run.
  const rounds = Math.max(1, Number(process.env.SERP_MAX_PER_RUN) || 8);
  let source = '', totalFound = 0, skippedNoWhatsapp = 0, listingOnly = 0;
  for (let round = 0; round < rounds && added.length < count; round++) {
    let batch;
    onStep(`${city}: searching (page ${round + 1})`);
    try { batch = await findCandidates(city, industry, count); }
    catch (error) { if (!round) throw error; break; }
    source = batch.source; totalFound += batch.items.length;
    const queue = batch.items.filter(item => {
      const key = keyOf(item.name);
      if (!key || seen.has(key) || known.has(key) || (wantWa && noWa.has(key))) return false;
      // A business with no website can still be messaged on WhatsApp when its map listing shows a mobile number.
      if (!item.website && !(wantWa && isWhatsappReady(listingWa(item)))) return false;
      seen.add(key); return true;
    }).sort((a, b) => (relevant(b) - relevant(a)) || (wantWa ? isWhatsappReady(listingWa(b)) - isWhatsappReady(listingWa(a)) : 0));
    for (let i = 0; i < queue.length && added.length < count; i += 5) {
      onStep(`${city}: checking businesses (${added.length} of ${count} saved)`);
      const checked = await Promise.all(queue.slice(i, i + 5).map(async item => ({ item, site: item.website ? await verifyBusiness(item, { country, wantWhatsapp: wantWa }) : null })));
      for (const { item, site } of checked) {
        const key = keyOf(item.name);
        const listing = listingWa(item), listingOk = wantWa && isWhatsappReady(listing);
        if (!site && !listingOk) { if (item.website) db.rejected = [...db.rejected, key].slice(-2000); continue; }
        if (added.length >= count || db.leads.some(x => keyOf(x.name) === key)) continue;
        const wa = bestWhatsapp([
          ...(site?.whatsapp || []).map(d => ({ parsed: parseWaLink(d, country), confirmed: true })),
          ...(site?.phones || []).map(p => ({ parsed: p, source: 'Mobile number on their website' })),
          { raw: item.phone, source: 'Mobile number on their Google Maps listing' }
        ], country);
        if (wantWa && !isWhatsappReady(wa)) { skippedNoWhatsapp++; db.noWhatsapp = [...db.noWhatsapp, key].slice(-3000); continue; }
        const ai = site ? await qualify(item, site, service) : null;
        if (!site) listingOnly++;
        const lead = {
          id: id(), name: item.name, website: site?.website || item.website || '', industry: item.category,
          location: item.address ? `${item.address}, ${city}` : city, country,
          contact: '', email: site?.email || item.email || '', phone: wa.display || site?.phone || item.phone || '',
          whatsapp: { status: wa.status, number: wa.number, display: wa.display, type: wa.type, country: wa.country, source: wa.source },
          outreach: { stage: 'not_started', nextStepAt: '', history: [] },
          need: ai ? ai.need : `Potential fit for ${service}. Need not yet assessed.`,
          evidence: site
            ? `Website live and contact published on it. WhatsApp: ${wa.source}.${ai ? ` Site says: "${ai.quote}"` : ''}`
            : `Listed on Google Maps with a mobile number (${wa.source}). Website could not be verified.`,
          sourceUrl: item.sourceUrl || osmSource(item.element), fitScore: Math.min(100, (ai ? ai.fitScore : site ? 50 : 40) + (wa.status === 'confirmed' ? 10 : 0)), estimatedValue: 0, status: 'new',
          notes: `Target industry: ${industry}. ${ai ? `AI assessment by ${ai.provider}.` : 'AI assessment unavailable.'} Buying intent is not verified.`,
          ...(site ? { verifiedAt: now() } : {}), createdAt: now(), updatedAt: now()
        };
        db.leads.unshift(lead); added.push(lead);
      }
    }
    save();
    if (source === 'OpenStreetMap') break;
  }
  const whatsappReady = added.filter(l => isWhatsappReady(l.whatsapp)).length;
  log('opportunities_discovered', { count: added.length, whatsappReady, skippedNoWhatsapp, service, city, source });
  const uri = source === 'OpenStreetMap' ? 'https://www.openstreetmap.org/copyright' : 'https://serpapi.com/google-maps-api';
  return { added, totalFound, whatsappReady, skippedNoWhatsapp, listingOnly, sources: [{ title: source, uri }], city, source, note: 'Verify each business before outreach.' };
}

// Discovery for one or more cities. Each city gets an equal share of the target, and one failing city does not stop the others.
async function discoverCities({ cities, service, industry, count, contact, onStep }) {
  const per = Math.max(1, Math.ceil(count / cities.length)), out = { added: [], totalFound: 0, whatsappReady: 0, skippedNoWhatsapp: 0, listingOnly: 0, perCity: [], errors: [], sources: [] };
  for (const city of cities) {
    try {
      const r = await discoverForMarket({ city, service, industry, count: per, contact, onStep });
      out.added.push(...r.added); out.totalFound += r.totalFound; out.whatsappReady += r.whatsappReady; out.skippedNoWhatsapp += r.skippedNoWhatsapp; out.listingOnly += r.listingOnly;
      out.perCity.push({ city, found: r.totalFound, added: r.added.length, whatsappReady: r.whatsappReady, skipped: r.skippedNoWhatsapp });
      for (const s of r.sources) if (s.title && !out.sources.some(x => x.title === s.title)) out.sources.push(s);
    } catch (error) {
      out.errors.push({ city, message: safeText(error.message, 300) });
      out.perCity.push({ city, found: 0, added: 0, whatsappReady: 0, skipped: 0 });
    }
  }
  return out;
}

const discoverJobs = new Map();
const readCities = body => [...new Set((Array.isArray(body?.cities) ? body.cities : [body?.city || COMPANY_CITY]).map(x => safeText(x, 120)).filter(Boolean))].slice(0, 5);

app.post('/api/agents/discover', (req, res) => {
  const cities = readCities(req.body);
  const service = safeText(req.body?.service || services[0], 160);
  const industry = safeText(req.body?.industry || 'businesses with visible digital or operational needs', 160);
  const count = Math.max(3, Math.min(50, Number(req.body?.count) || 20));
  const contact = req.body?.contact === 'any' ? 'any' : 'whatsapp';
  if (!cities.length) return res.status(400).json({ error: 'Add at least one city.' });
  if ([...discoverJobs.values()].some(j => j.status === 'working')) return res.status(409).json({ error: 'A discovery run is already in progress. Wait for it to finish.' });
  for (const [k, j] of discoverJobs) if (Date.now() - j.at > 3600000) discoverJobs.delete(k);
  // Discovery takes minutes, longer than a hosting proxy waits for one request, so it runs as a job that the page checks.
  const jobId = id(), job = { status: 'working', step: 'Starting…', at: Date.now() };
  discoverJobs.set(jobId, job);
  discoverCities({ cities, service, industry, count, contact, onStep: step => { job.step = step; } }).then(r => {
    if (!r.added.length && r.errors.length === cities.length) return Object.assign(job, { status: 'failed', error: r.errors[0].message || 'Discovery failed. Retry later.' });
    Object.assign(job, { status: 'done', step: 'Done', result: { ...r, note: `Source: ${r.sources.map(s => s.title).join(', ') || 'public map data'}. Verify the business and need before contacting.` } });
  }).catch(error => Object.assign(job, { status: 'failed', error: safeText(error.message, 300) || 'Discovery failed. Retry later.' }));
  res.status(202).json({ jobId });
});
app.get('/api/agents/discover/:jobId', (req, res) => {
  const job = discoverJobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: 'Discovery job not found. Start again.' });
  res.json({ status: job.status, step: job.step, error: job.error || '', result: job.result || null });
});

app.post('/api/agents/proposal', async (req, res) => {
  const leadId = safeText(req.body?.leadId, 80);
  const service = safeText(req.body?.service, 180);
  const offer = safeText(req.body?.offer || 'A short discovery call and tailored implementation plan', 500);
  const lead = db.leads.find(x => x.id === leadId);
  if (!lead || !service) return res.status(400).json({ error: 'Choose a valid lead and service.' });
  const proposalText = `PROPOSAL DRAFT — ${COMPANY_NAME}\n\nPrepared for: ${lead.name}\nLocation: ${lead.location || 'To confirm'}\nService: ${service}\nDate: ${new Date().toLocaleDateString('en-IN')}\n\n1. INTRODUCTION\nHello ${lead.name} team,\n\nWe are reaching out from ${COMPANY_NAME}. We help organizations improve digital operations through practical software, automation and technology solutions.\n\n2. POSSIBLE OPPORTUNITY (TO VALIDATE)\nBased on the public business listing, ${lead.name} may be a potential fit for ${service}. This is an initial hypothesis only; your actual priorities and current systems need to be understood in a discussion.\n\n3. PROPOSED APPROACH\n• Discovery discussion to understand current workflow and goals.\n• Agree on a small, measurable first phase.\n• Share scope, deliverables, timeline and commercials for approval.\n• Implement, test and hand over with documentation.\n\n4. INITIAL OFFER\n${offer}\n\n5. ITEMS TO CONFIRM\n• Current process and key challenges\n• Required integrations and users\n• Scope, success measures and timeline\n• Budget and decision process\n\n6. COMMERCIALS\nPricing: To be estimated after scope confirmation. No commitment is implied by this draft.\n\n7. NEXT STEP\nIf this is relevant, we would welcome a short conversation to understand your requirements and decide whether a small pilot makes sense.\n\nRegards,\n${COMPANY_NAME}\n${COMPANY_CITY}\n\n--- INTERNAL NOTE ---\nThis draft was generated from a local template (no AI API). Verify every statement and personalize it before sending.`;
    const proposal = { id: id(), leadId, leadName: lead.name, service, content: proposalText, status: 'draft', createdAt: now() };
    db.proposals.unshift(proposal); lead.status = lead.status === 'new' ? 'qualified' : lead.status; lead.updatedAt = now();
    log('proposal_created', { proposalId: proposal.id, leadId, service, generator: 'free_template' });
  res.status(201).json({ proposal });
});

app.get('/api/proposals', (_req, res) => res.json({ proposals: db.proposals }));
app.patch('/api/proposals/:id', (req, res) => {
  const proposal = db.proposals.find(x => x.id === req.params.id);
  if (!proposal) return res.status(404).json({ error: 'Proposal not found.' });
  if (typeof req.body?.content === 'string') proposal.content = req.body.content.slice(0, 16000);
  if (['draft','approved','sent','accepted','rejected'].includes(req.body?.status)) proposal.status = req.body.status;
  save(); res.json({ proposal });
});

app.get('/api/followups', (_req, res) => res.json({ followups: db.followups.sort((a,b) => a.dueAt.localeCompare(b.dueAt)) }));
app.post('/api/followups', (req, res) => {
  const lead = db.leads.find(x => x.id === req.body?.leadId);
  const dueAt = safeText(req.body?.dueAt, 40);
  if (!lead || !dueAt || Number.isNaN(Date.parse(dueAt))) return res.status(400).json({ error: 'Choose a lead and valid follow-up date.' });
  const item = { id: id(), leadId: lead.id, leadName: lead.name, note: safeText(req.body?.note || 'Follow up with this prospect', 500), dueAt: new Date(dueAt).toISOString(), done: false, createdAt: now() };
  db.followups.push(item); log('followup_scheduled', { leadId: lead.id, dueAt: item.dueAt }); res.status(201).json({ followup: item });
});
app.patch('/api/followups/:id', (req, res) => {
  const item = db.followups.find(x => x.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Follow-up not found.' });
  if (typeof req.body?.done === 'boolean') item.done = req.body.done;
  save(); res.json({ followup: item });
});

app.post('/api/agents/daily-plan', async (_req, res) => {
  const due = db.followups.filter(x => !x.done && x.dueAt <= now());
  const fresh = db.leads.filter(x => x.status === 'new').slice(0, 5);
  const active = db.leads.filter(x => ['qualified','contacted','proposal','negotiation'].includes(x.status)).slice(0, 5);
  const actions = [];
  due.slice(0, 3).forEach(x => actions.push(`Follow up with ${x.leadName}: ${x.note} (10–15 min).`));
  const o = outreachSummary(db);
  if (o.replied) actions.unshift(`Answer ${o.replied} WhatsApp ${o.replied === 1 ? 'reply' : 'replies'} first and offer the audit call.`);
  if (o.due) actions.push(`Send ${o.due} WhatsApp follow-up${o.due === 1 ? '' : 's'} that ${o.due === 1 ? 'is' : 'are'} due (Outreach tab).`);
  if (o.ready && o.sentToday < o.dailyLimit) actions.push(`Send the first WhatsApp message to the top ${Math.min(o.ready, o.dailyLimit - o.sentToday)} ready leads (${o.sentToday} sent today, limit ${o.dailyLimit} a day).`);
  fresh.slice(0, 3).forEach(x => actions.push(`Verify ${x.name}'s website, decision-maker and actual need before qualifying (15 min).`));
  active.slice(0, 3).forEach(x => actions.push(`Move ${x.name} forward: confirm next step and update CRM status (15 min).`));
  if (!actions.length) actions.push('Add 3 manually verified target businesses to CRM, then research their needs and identify the right contact.');
  actions.push('Prepare one tailored proposal for the strongest qualified opportunity.');
  actions.push('Record every conversation outcome and schedule the next follow-up.');
  const plan = `TODAY'S FOUNDER ACTION PLAN — ${new Date().toLocaleDateString('en-IN')}\n\nPriority actions\n${actions.slice(0,8).map((x,i)=>`${i+1}. ${x}`).join('\n')}\n\nEnd-of-day target\n• Complete all due follow-ups.\n• Verify at least 3 prospects.\n• Send only human-reviewed, personalized outreach.\n• Update CRM and schedule next steps.\n\nThis plan is assembled locally from your CRM and follow-ups. No AI API or billing is used.`;
  res.json({ plan, dueFollowups: due.length, generatedAt: now(), generator: 'free_rules' });
});

// Autonomous opportunity research: discovery only. It never contacts prospects or sends messages. The owner sends each WhatsApp message by hand from the Outreach tab.
const autopilotState = { running: false };
const localDateKey = (date = new Date(), timezone = 'Asia/Kolkata') => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const localClock = (date = new Date(), timezone = 'Asia/Kolkata') => new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);

async function runAutopilot(trigger = 'manual') {
  if (autopilotState.running) return { skipped: true, reason: 'A run is already in progress.' };
  autopilotState.running = true;
  const config = db.autopilot;
  const startedAt = now();
  const run = { id: id(), startedAt, finishedAt: '', trigger, status: 'running', markets: [], added: 0, whatsappReady: 0, skippedNoWhatsapp: 0, errors: [] };
  config.runs.unshift(run); config.runs = config.runs.slice(0, 30);
  const today = localDateKey(new Date(), config.timezone || 'Asia/Kolkata');
  config.lastRunAt = startedAt; save();
  try {
    const markets = Array.isArray(config.markets) ? config.markets.filter(Boolean) : [];
    if (!markets.length) throw new Error('Add at least one target market before running Autopilot.');
    const count = Math.max(1, Math.min(10, Number(config.dailyTargets) || 2));
    const startIndex = Number(config.marketCursor || 0) % markets.length;
    const selectedMarkets = Array.from({ length: Math.min(count, markets.length) }, (_, i) => markets[(startIndex + i) % markets.length]);
    config.marketCursor = (startIndex + selectedMarkets.length) % markets.length;
    for (const city of selectedMarkets) {
      try {
        const result = await discoverForMarket({
          city,
          service: safeText(config.service || services[0], 160),
          industry: safeText(config.industry || 'businesses with visible digital or operational needs', 300),
          count: Math.max(3, Math.min(10, Number(config.countPerMarket) || 3)),
          contact: config.contactMode === 'any' ? 'any' : 'whatsapp'
        });
        run.markets.push({ city, found: result.totalFound, added: result.added.length, whatsappReady: result.whatsappReady, skipped: result.skippedNoWhatsapp, sources: result.sources.slice(0, 8) });
        run.added += result.added.length; run.whatsappReady += result.whatsappReady; run.skippedNoWhatsapp += result.skippedNoWhatsapp;
      } catch (error) {
        run.errors.push({ city, message: safeText(error.message, 300) });
        run.markets.push({ city, found: 0, added: 0, sources: [] });
      }
      save();
      await sleep(1200);
    }
    run.status = run.errors.length === selectedMarkets.length ? 'failed' : run.errors.length ? 'partial' : 'completed';
    const o = outreachSummary(db);
    run.report = `${run.added} new prospects saved (${run.whatsappReady} WhatsApp-ready) from ${selectedMarkets.length} cities${run.skippedNoWhatsapp ? `; ${run.skippedNoWhatsapp} skipped for having no WhatsApp-capable number` : ''}. Outreach queue: ${o.ready} ready for a first message, ${o.due} follow-ups due, ${o.replied} replies waiting. Messages are never sent automatically.`;
    run.finishedAt = now();
    if (run.status === 'completed' || run.status === 'partial') config.lastRunDate = today;
    save();
    log('autopilot_run_completed', { runId: run.id, added: run.added, markets: selectedMarkets.length, status: run.status });
    return run;
  } catch (error) {
    run.status = 'failed'; run.errors.push({ message: safeText(error.message, 300) }); run.finishedAt = now(); save();
    return run;
  } finally {
    autopilotState.running = false;
  }
}

async function maybeScheduleAutopilot(trigger = 'scheduler') {
  const config = db.autopilot;
  if (!config?.enabled || autopilotState.running) return;
  const timezone = config.timezone || 'Asia/Kolkata';
  const today = localDateKey(new Date(), timezone);
  if (config.lastRunDate === today || localClock(new Date(), timezone) < (config.runAt || '09:00')) return;
  if (config.lastRunAt && Date.now() - Date.parse(config.lastRunAt) < 2 * 60 * 60 * 1000) return;
  console.log(`Autopilot due for ${today}; starting (${trigger}).`);
  void runAutopilot(trigger);
}

app.get('/api/autopilot', (_req, res) => {
  const { runs = [], ...settings } = db.autopilot || defaultAutopilot();
  res.json({ settings, runs, running: autopilotState.running, presets: presetList(), outreach: outreachSummary(db) });
});
app.put('/api/autopilot', (req, res) => {
  const b = req.body || {};
  const current = db.autopilot || defaultAutopilot();
  const markets = Array.isArray(b.markets) ? [...new Set(b.markets.map(x => safeText(x, 120)).filter(Boolean))].slice(0, 40) : current.markets;
  if (!markets.length) return res.status(400).json({ error: 'Keep at least one target market in the rotation.' });
  const runAt = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.runAt || '') ? b.runAt : current.runAt;
  db.autopilot = {
    ...current,
    enabled: typeof b.enabled === 'boolean' ? b.enabled : current.enabled,
    runAt,
    dailyTargets: Math.max(1, Math.min(10, Number(b.dailyTargets) || current.dailyTargets || 2)),
    countPerMarket: Math.max(3, Math.min(10, Number(b.countPerMarket) || current.countPerMarket || 3)),
    contactMode: ['whatsapp', 'any'].includes(b.contactMode) ? b.contactMode : current.contactMode || 'whatsapp',
    markets,
    industry: safeText(b.industry ?? current.industry, 300),
    service: safeText(b.service ?? current.service ?? services[0], 160)
  };
  save(); res.json({ settings: db.autopilot, running: autopilotState.running });
});
app.post('/api/autopilot/run', async (_req, res) => {
  if (autopilotState.running) return res.status(409).json({ error: 'Autopilot is already running.' });
  const result = await runAutopilot('manual');
  res.json({ run: result });
});

// Kept for backward compatibility with the original secure text utility.
app.post('/automate', auth, async (req, res) => {
  const tasks = { summarize: 'Summarize the text in 5 concise bullet points.', extract: 'Extract key entities, dates and action items.', email: 'Draft a professional reply email.', classify: 'Classify the text by topic, urgency and sentiment.' };
  const { task, text } = req.body ?? {};
  if (!tasks[task] || typeof text !== 'string' || !text.trim() || text.length > 8000) return res.status(400).json({ error: 'Invalid input' });
  const content = text.trim();
  let result = content;
  if (task === 'summarize') result = content.split(/(?<=[.!?])\s+/).filter(Boolean).slice(0,5).map((x,i)=>`${i+1}. ${x}`).join('\n') || content.slice(0,1000);
  if (task === 'extract') result = JSON.stringify({ emails: content.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [], phones: content.match(/(?:\+?\d[\d\s()-]{7,}\d)/g) || [], dates: content.match(/\b(?:\d{1,2}[/-]){1,2}\d{2,4}\b/g) || [], text: content.slice(0,1500) }, null, 2);
  if (task === 'email') result = `Subject: Following up\n\nHello,\n\n${content.slice(0,3000)}\n\nPlease let me know a convenient next step.\n\nRegards,\n${COMPANY_NAME}`;
  if (task === 'classify') result = JSON.stringify({ topic: 'Needs human review', urgency: /urgent|asap|immediately|today/i.test(content) ? 'high' : 'normal', sentiment: /thank|great|good|happy/i.test(content) ? 'positive' : /angry|complaint|problem|issue/i.test(content) ? 'negative' : 'neutral' }, null, 2);
  res.json({ result, generator: 'free_local_rules' });
});

app.use((err, _req, res, _next) => {
  console.error(err.message);
  const status = err.message === 'Origin not allowed' ? 403 : err.status || 500;
  res.status(status).json({ error: status === 403 ? 'Request blocked by security policy.' : status < 500 ? 'Invalid request.' : 'Server error. Please retry.' });
});
// Revenue desk: manual payment ledger, recurring service plans, and a deterministic first-response sales assistant.
const ensureRevenue = () => {
  db.payments ||= [];
  db.subscriptions ||= [];
  db.salesConversations ||= [];
};
const revenueSummary = () => {
  ensureRevenue();
  const paid = db.payments.filter(x => x.status === 'paid').reduce((s, x) => s + Number(x.amount || 0), 0);
  const pending = db.payments.filter(x => x.status === 'pending').reduce((s, x) => s + Number(x.amount || 0), 0);
  const activeMrr = db.subscriptions.filter(x => x.status === 'active').reduce((s, x) => s + Number(x.amount || 0) / (x.billing === 'yearly' ? 12 : 1), 0);
  return { paid, pending, activeMrr, subscriptions: db.subscriptions.filter(x => x.status === 'active').length, overdue: db.payments.filter(x => x.status === 'pending' && x.dueAt && new Date(x.dueAt) < new Date()).length };
};
app.get('/api/revenue', (_req, res) => { ensureRevenue(); res.json({ summary: revenueSummary(), payments: db.payments, subscriptions: db.subscriptions }); });
app.post('/api/revenue/payments', (req, res) => {
  ensureRevenue(); const body = req.body || {};
  const customer = safeText(body.customer, 120), amount = Number(body.amount);
  if (!customer || !Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Customer and a valid positive amount are required.' });
  const item = { id: id(), customer, amount: Math.round(amount * 100) / 100, service: safeText(body.service, 120), status: body.status === 'paid' ? 'paid' : 'pending', dueAt: safeText(body.dueAt, 40), reference: safeText(body.reference, 120), createdAt: now(), paidAt: body.status === 'paid' ? now() : '' };
  db.payments.unshift(item); save(); log('payment_recorded', { paymentId: item.id, amount: item.amount, status: item.status }); res.status(201).json({ payment: item, summary: revenueSummary() });
});
app.patch('/api/revenue/payments/:id', (req, res) => {
  ensureRevenue(); const item = db.payments.find(x => x.id === req.params.id); if (!item) return res.status(404).json({ error: 'Payment not found.' });
  if (['paid', 'pending', 'refunded', 'cancelled'].includes(req.body?.status)) { item.status = req.body.status; item.paidAt = item.status === 'paid' ? now() : ''; }
  if (req.body?.reference !== undefined) item.reference = safeText(req.body.reference, 120);
  save(); res.json({ payment: item, summary: revenueSummary() });
});
app.post('/api/revenue/subscriptions', (req, res) => {
  ensureRevenue(); const body = req.body || {}; const customer = safeText(body.customer, 120), plan = safeText(body.plan, 120), amount = Number(body.amount);
  if (!customer || !plan || !Number.isFinite(amount) || amount <= 0) return res.status(400).json({ error: 'Customer, plan and a valid amount are required.' });
  const item = { id: id(), customer, plan, amount: Math.round(amount * 100) / 100, billing: body.billing === 'yearly' ? 'yearly' : 'monthly', status: 'active', startedAt: now(), nextBillingAt: safeText(body.nextBillingAt, 40), notes: safeText(body.notes, 300) };
  db.subscriptions.unshift(item); save(); log('subscription_created', { subscriptionId: item.id, plan }); res.status(201).json({ subscription: item, summary: revenueSummary() });
});
app.patch('/api/revenue/subscriptions/:id', (req, res) => {
  ensureRevenue(); const item = db.subscriptions.find(x => x.id === req.params.id); if (!item) return res.status(404).json({ error: 'Subscription not found.' });
  if (['active', 'paused', 'cancelled'].includes(req.body?.status)) item.status = req.body.status;
  if (req.body?.nextBillingAt !== undefined) item.nextBillingAt = safeText(req.body.nextBillingAt, 40);
  save(); res.json({ subscription: item, summary: revenueSummary() });
});
app.post('/api/sales/assistant', (req, res) => {
  ensureRevenue(); const message = safeText(req.body?.message, 1600); const customer = safeText(req.body?.customer, 120) || 'Website visitor';
  if (!message) return res.status(400).json({ error: 'Enter the customer message first.' });
  const text = message.toLowerCase();
  const catalog = [
    { keys: ['website', 'web development', 'website development'], service: 'Website Development', reply: 'We can help you build a fast, mobile-friendly business website with clear service pages and enquiry capture. To suggest the right scope, may I know your business type and whether you need a new website or a redesign?' },
    { keys: ['whatsapp', 'automation', 'chatbot'], service: 'WhatsApp Automation', reply: 'We can set up WhatsApp enquiry handling, lead capture and follow-up workflows. Which process would you like to automate first: new enquiries, appointment booking or sales follow-ups?' },
    { keys: ['crm', 'customer management', 'sales pipeline'], service: 'CRM Software', reply: 'We can configure a CRM around your sales process, customer records and follow-up stages. How many team members will use it, and what do you currently track in spreadsheets?' },
    { keys: ['laundry', 'dry clean'], service: 'Laundry App', reply: 'We can develop a laundry workflow for orders, pickup and delivery, order status and customer updates. Do you already operate a laundry business, and do you need a customer app, an admin panel or both?' },
    { keys: ['illaj', 'health app', 'clinic app'], service: 'Illaj Sathi AI App', reply: 'We can discuss an AI-enabled healthcare information product with clear safety boundaries and human review. What user problem are you aiming to solve? We do not position AI as a replacement for a clinician.' },
    { keys: ['marketing', 'seo', 'social media', 'digital marketing'], service: 'Digital Marketing', reply: 'We can help with a measurable digital marketing plan covering local visibility, content and lead generation. Which outcome matters most right now: more calls, website enquiries or store visits?' }
  ];
  const match = catalog.find(x => x.keys.some(k => text.includes(k)));
  const intent = /price|cost|budget|quote|quotation|rate/.test(text) ? 'pricing' : /demo|meeting|call|talk/.test(text) ? 'meeting' : match ? 'service' : 'general';
  const reply = intent === 'pricing' ? `Thanks for your interest${match ? ` in ${match.service}` : ''}. Pricing depends on scope and integrations. Could you share the key features you need and your expected launch timeline? We will prepare a clear, itemised quotation.` : intent === 'meeting' ? 'Absolutely. Please share your preferred day and time, your time zone and a contact number/email. Our team will confirm the meeting.' : match?.reply || 'Thanks for contacting ShrikantAI Innovation. We build business websites, WhatsApp automation, CRM systems, laundry applications, Illaj Sathi AI solutions and digital marketing services. Could you briefly describe your business and the result you want to achieve?';
  const record = { id: id(), customer, message, reply, service: match?.service || '', intent, createdAt: now(), reviewed: false };
  db.salesConversations.unshift(record); db.salesConversations = db.salesConversations.slice(0, 200); save();
  res.json({ conversation: record, disclaimer: 'Suggested draft only. A human must review it before sending. This assistant does not diagnose, promise pricing or send messages automatically.' });
});


// Start only after every route and middleware has been registered.
app.listen(PORT, () => {
  console.log(`ShrikantAI Growth OS API listening on ${PORT}; data directory: ${DATA_DIR}`);
  void maybeScheduleAutopilot('startup');
  setInterval(() => void maybeScheduleAutopilot('scheduler'), 60_000).unref();
});
