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
import { registerRevenue } from './revenue.js';
import { registerCofounder } from './cofounder.js';
import { verifyBusiness, qualify } from './verify.js';
import { aiConfigured } from './llm.js';
import { serpBusinesses } from './serp.js';
import { registerVoice } from './voice.js';

const {
  JWT_SECRET: RAW_JWT_SECRET, ADMIN_USER: RAW_ADMIN_USER, ADMIN_HASH: RAW_ADMIN_HASH,
  ALLOWED_ORIGINS = '', PORT = 3000,
  DATA_DIR = path.join(process.cwd(), 'data'), COMPANY_NAME = 'ShrikantAI Innovation',
  COMPANY_CITY = 'Pune, Maharashtra, India',
  COMPANY_SERVICES = 'AI Agents & Business Automation, Custom Software Development, Web & Mobile App Development, Healthcare Technology Solutions, WhatsApp & CRM Automation, AI Consulting & Integration',
  SUPABASE_URL = '', SUPABASE_SERVICE_ROLE_KEY = ''
} = process.env;

const JWT_SECRET = RAW_JWT_SECRET || crypto.createHash('sha256').update(`${process.cwd()}:aistudio-dev-jwt`).digest('hex');
const ADMIN_USER = RAW_ADMIN_USER || 'admin';
const ADMIN_HASH = RAW_ADMIN_HASH || bcrypt.hashSync('admin', 10);
if (!RAW_JWT_SECRET || !RAW_ADMIN_USER || !RAW_ADMIN_HASH) {
  console.warn('[AI Studio] JWT_SECRET, ADMIN_USER, or ADMIN_HASH not set — using local dev defaults (user: admin / pass: admin).');
}

const allowedOrigins = new Set([
  'http://localhost', 'https://localhost', 'capacitor://localhost',
  'http://localhost:3000', 'http://localhost:5173',
  ...[process.env.APP_URL, process.env.PUBLIC_URL, process.env.RENDER_EXTERNAL_URL, ...ALLOWED_ORIGINS.split(',')]
    .map(x => String(x || '').trim().replace(/\/$/, ''))
    .filter(Boolean)
]);
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: false,
  frameguard: false,
  crossOriginOpenerPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
const corsMiddleware = cors((req, cb) => {
  const origin = String(req.headers.origin || '').replace(/\/$/, '');
  const host = String(req.get('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
  const sameHost = Boolean(origin && host && (origin === `https://${host}` || origin === `http://${host}`));
  const isPreviewHost = /^https:\/\/[a-z0-9.-]+\.run\.app$/i.test(origin);
  const isStaticOrMedia = !/^\/(?:api|auth|public|automate)(?:\/|$)/.test(req.path || '');
  const ok = !origin || !ALLOWED_ORIGINS || sameHost || isPreviewHost || isStaticOrMedia || allowedOrigins.has(origin);
  cb(ok ? null : new Error('Origin not allowed'), { origin: ok });
});
app.use(corsMiddleware);
app.use(express.json({ limit: '80kb', verify: (req, _res, buf) => { req.rawBody = buf; } })); // rawBody is needed to verify Razorpay / Meta webhook signatures
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));

fs.mkdirSync(DATA_DIR, { recursive: true });
const dbFile = path.join(DATA_DIR, 'growth-os.json');
const defaultAutopilot = () => ({
  enabled: false,
  timezone: 'Asia/Kolkata',
  runAt: '09:00',
  dailyTargets: 2,
  countPerMarket: 3,
  markets: ['Pune, Maharashtra, India', 'Mumbai, Maharashtra, India', 'Bengaluru, Karnataka, India', 'London, United Kingdom', 'Dubai, United Arab Emirates', 'Singapore'],
  industry: 'clinics, hospitals, real estate, professional services, manufacturers and SMEs',
  service: servicesPlaceholder(),
  lastRunDate: '',
  lastRunAt: '',
  marketCursor: 0,
  runs: []
});
function servicesPlaceholder() { return process.env.COMPANY_SERVICES?.split(',')[0]?.trim() || 'AI Agents & Business Automation'; }
const emptyDb = () => ({ users: [], leads: [], proposals: [], followups: [], activity: [], rejected: [], social: [], socialEvents: [], outreach: {}, outreachEvents: [], revenuePayments: [], revenueSubscriptions: [], publicEnquiries: [], autopilot: defaultAutopilot() });
let db = emptyDb();
try {
  if (fs.existsSync(dbFile)) { const loaded = JSON.parse(fs.readFileSync(dbFile, 'utf8')); db = { ...emptyDb(), ...loaded, outreach: loaded.outreach || {}, revenuePayments: loaded.revenuePayments || [], revenueSubscriptions: loaded.revenueSubscriptions || [], publicEnquiries: loaded.publicEnquiries || [], autopilot: { ...defaultAutopilot(), ...(loaded.autopilot || {}) } }; }
} catch (error) {
  console.error('Could not read local data store. Starting with an empty store.', error.message);
}
const supabaseEnabled = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
const supabaseHeaders = supabaseEnabled ? { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' } : {};
let supabaseWritable = false;
if (supabaseEnabled) {
  try {
    const response = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/growth_os?id=eq.1&select=data`, { headers: supabaseHeaders, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Supabase read failed (${response.status})`);
    const rows = await response.json();
    if (rows[0]?.data) db = { ...emptyDb(), ...rows[0].data, autopilot: { ...defaultAutopilot(), ...(rows[0].data.autopilot || {}) } };
    else {
      const seed = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/rest/v1/growth_os`, { method: 'POST', headers: { ...supabaseHeaders, Prefer: 'return=minimal' }, body: JSON.stringify({ id: 1, data: db }), signal: AbortSignal.timeout(8000) });
      if (!seed.ok) throw new Error(`Supabase initialization failed (${seed.status})`);
    }
    supabaseWritable = true;
    console.log('Supabase persistent storage connected.');
  } catch (error) {
    // Keep remote writes disabled so an offline fallback never overwrites real remote data.
    console.warn('Supabase unavailable; using local JSON store only:', error.message);
  }
}
let remoteWriteQueue = Promise.resolve();
const save = () => {
  const tmp = `${dbFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, dbFile);
  if (supabaseWritable) {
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
const log = (event, details = {}) => {
  db.activity.unshift({ id: id(), event, at: now(), ...details });
  db.activity = db.activity.slice(0, 250);
  save();
  console.log(JSON.stringify({ event, at: now(), ...details }));
};
const safeText = (v, max = 500) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const services = COMPANY_SERVICES.split(',').map(x => x.trim()).filter(Boolean);

app.get('/health', (_req, res) => res.json({ ok: true, service: 'ShrikantAI Growth OS API', timestamp: now(), aiConfigured: aiConfigured(), freeDiscovery: true }));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REGISTRATION_OPEN = String(process.env.REGISTRATION_OPEN ?? 'true').toLowerCase() !== 'false';

app.post('/auth/register', rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res) => {
  if (!REGISTRATION_OPEN) return res.status(403).json({ error: 'Registration is closed. Contact the workspace owner.' });
  const email = safeText(req.body?.email, 200).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 8 || password.length > 200) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (email === String(ADMIN_USER).toLowerCase() || db.users.some(u => u.email === email)) return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
  db.users.push({ id: id(), email, hash: await bcrypt.hash(password, 10), createdAt: now() });
  log('register', { user: email });
  res.status(201).json({ ok: true, email });
});

app.post('/auth/login', rateLimit({ windowMs: 15 * 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false }), async (req, res) => {
  const { user, password } = req.body ?? {};
  if (typeof user !== 'string' || typeof password !== 'string') return res.status(401).json({ error: 'Invalid credentials' });
  let who = '';
  if (user === ADMIN_USER && await bcrypt.compare(password, ADMIN_HASH)) who = ADMIN_USER;
  else {
    const account = db.users.find(u => u.email === user.trim().toLowerCase());
    if (account && await bcrypt.compare(password, account.hash)) who = account.email;
  }
  if (!who) return res.status(401).json({ error: 'Invalid credentials' });
  log('login', { user: who });
  res.json({ token: jwt.sign({ sub: who }, JWT_SECRET, { expiresIn: '12h' }), user: who });
});

const auth = (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) throw new Error('Missing token');
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Session expired. Please sign in again.' }); }
};
app.use('/api', auth);
registerVoice(app);

app.get('/api/bootstrap', (_req, res) => {
  res.json({ company: COMPANY_NAME, city: COMPANY_CITY, services, model: 'Free public-data engine', counts: {
    leads: db.leads.length,
    qualified: db.leads.filter(x => ['qualified', 'contacted', 'proposal', 'negotiation', 'won'].includes(x.status)).length,
    proposals: db.proposals.length,
    followupsDue: db.followups.filter(x => !x.done && x.dueAt <= now()).length,
    won: db.leads.filter(x => x.status === 'won').length,
    pipelineValue: db.leads.filter(x => !['lost', 'won'].includes(x.status)).reduce((s, x) => s + (Number(x.estimatedValue) || 0), 0)
  }, activity: db.activity.slice(0, 8) });
});

registerGrowth(app, () => db);
registerSocial(app, { getDb: () => db, save, log, id });
registerRevenue(app, { getDb: () => db, save, log, id });
registerCofounder(app, { getDb: () => db, save, log, id });
app.get('/api/insights', (_req, res) => res.json(rankLeads(db)));

app.get('/api/leads', (req, res) => {
  const q = safeText(req.query.q, 120).toLowerCase();
  const status = safeText(req.query.status, 30);
  let items = [...db.leads];
  if (status && status !== 'all') items = items.filter(x => x.status === status);
  if (q) items = items.filter(x => [x.name, x.industry, x.location, x.need, x.email].join(' ').toLowerCase().includes(q));
  res.json({ leads: items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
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
    notes: safeText(b.notes, 2000),
    reelId: safeText(b.reelId, 80),
    campaignId: safeText(b.campaignId, 80),
    ctaUsed: safeText(b.ctaUsed, 40),
    leadSource: safeText(b.leadSource, 60),
    createdAt: now(), updatedAt: now()
  };
  db.leads.unshift(lead); log('lead_created', { leadId: lead.id, name: lead.name });
  res.status(201).json({ lead });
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
  lead.updatedAt = now(); save();
  res.json({ lead });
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

async function discoverForMarket({ city, service, industry, count }) {
  const added = []; const seen = new Set();
  const industryWords = String(industry || '').toLowerCase().split(/[,;\s]+/).filter(x => x.length > 3);
  const keyOf = n => n.toLocaleLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
  const known = new Set([...db.leads.map(x => keyOf(x.name)), ...db.rejected]);
  const relevant = item => industryWords.some(w => `${item.category} ${item.name}`.toLowerCase().includes(w));
  // Search more pages until the target is met. SERP_MAX_PER_RUN caps credits spent per run.
  const rounds = Math.max(1, Number(process.env.SERP_MAX_PER_RUN) || 8);
  let source = '', totalFound = 0;
  for (let round = 0; round < rounds && added.length < count; round++) {
    let batch;
    try { batch = await findCandidates(city, industry, count); }
    catch (error) { if (!round) throw error; break; }
    source = batch.source; totalFound += batch.items.length;
    const candidates = batch.items;
    const queue = candidates.filter(item => {
      const key = keyOf(item.name);
      if (!item.website || !key || seen.has(key) || known.has(key)) return false;
      seen.add(key); return true;
    }).sort((a, b) => relevant(b) - relevant(a));
    for (let i = 0; i < queue.length && added.length < count; i += 5) {
      const checked = await Promise.all(queue.slice(i, i + 5).map(async item => ({ item, site: await verifyBusiness(item) })));
      for (const { item, site } of checked) {
        if (!site) { db.rejected = [...db.rejected, keyOf(item.name)].slice(-2000); continue; }
        if (added.length >= count || db.leads.some(x => keyOf(x.name) === keyOf(item.name))) continue;
        const ai = await qualify(item, site, service);
        const lead = {
          id: id(), name: item.name, website: site.website, industry: item.category,
          location: item.address ? `${item.address}, ${city}` : city,
          contact: '', email: site.email, phone: site.phone,
          need: ai ? ai.need : `Potential fit for ${service}. Need not yet assessed.`,
          evidence: `Website live and contact published on it.${ai ? ` Site says: "${ai.quote}"` : ''}`,
          sourceUrl: item.sourceUrl || osmSource(item.element), fitScore: ai ? ai.fitScore : 50, estimatedValue: 0, status: 'new',
          notes: `Target industry: ${industry}. ${ai ? `AI assessment by ${ai.provider}.` : 'AI assessment unavailable.'} Buying intent is not verified.`,
          verifiedAt: now(), createdAt: now(), updatedAt: now()
        };
        db.leads.unshift(lead); added.push(lead);
      }
    }
    save();
    if (source === 'OpenStreetMap') break;
  }
  log('opportunities_discovered', { count: added.length, service, city, source });
  const uri = source === 'OpenStreetMap' ? 'https://www.openstreetmap.org/copyright' : 'https://serpapi.com/google-maps-api';
  return { added, totalFound, sources: [{ title: source, uri }], city, source, note: 'Verify each business before outreach.' };
}

app.post('/api/agents/discover', async (req, res) => {
  const city = safeText(req.body?.city || COMPANY_CITY, 120);
  const service = safeText(req.body?.service || services[0], 160);
  const industry = safeText(req.body?.industry || 'businesses with visible digital or operational needs', 160);
  const count = Math.max(3, Math.min(50, Number(req.body?.count) || 50));
  try {
    const result = await discoverForMarket({ city, service, industry, count });
    res.json({ ...result, note: `Source: ${result.source}. Verify the business and need before contacting.` });
  } catch (error) {
    console.error('Discovery failed:', error.message);
    res.status(502).json({ error: error.message || 'Free public-data discovery failed. Retry later.' });
  }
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
  fresh.slice(0, 3).forEach(x => actions.push(`Verify ${x.name}'s website, decision-maker and actual need before qualifying (15 min).`));
  active.slice(0, 3).forEach(x => actions.push(`Move ${x.name} forward: confirm next step and update CRM status (15 min).`));
  if (!actions.length) actions.push('Add 3 manually verified target businesses to CRM, then research their needs and identify the right contact.');
  actions.push('Prepare one tailored proposal for the strongest qualified opportunity.');
  actions.push('Record every conversation outcome and schedule the next follow-up.');
  const plan = `TODAY'S FOUNDER ACTION PLAN — ${new Date().toLocaleDateString('en-IN')}\n\nPriority actions\n${actions.slice(0,8).map((x,i)=>`${i+1}. ${x}`).join('\n')}\n\nEnd-of-day target\n• Complete all due follow-ups.\n• Verify at least 3 prospects.\n• Send only human-reviewed, personalized outreach.\n• Update CRM and schedule next steps.\n\nThis plan is assembled locally from your CRM and follow-ups. No AI API or billing is used.`;
  res.json({ plan, dueFollowups: due.length, generatedAt: now(), generator: 'free_rules' });
});

// Autonomous opportunity research: discovery only. It never contacts prospects or sends messages.
const autopilotState = { running: false };
const localDateKey = (date = new Date(), timezone = 'Asia/Kolkata') => new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
const localClock = (date = new Date(), timezone = 'Asia/Kolkata') => new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);

async function runAutopilot(trigger = 'manual') {
  if (autopilotState.running) return { skipped: true, reason: 'A run is already in progress.' };
  autopilotState.running = true;
  const config = db.autopilot;
  const startedAt = now();
  const run = { id: id(), startedAt, finishedAt: '', trigger, status: 'running', markets: [], added: 0, errors: [] };
  config.runs.unshift(run); config.runs = config.runs.slice(0, 30);
  const today = localDateKey(new Date(), config.timezone || 'Asia/Kolkata');
  config.lastRunAt = startedAt; save();
  try {
    const markets = Array.isArray(config.markets) ? config.markets.filter(Boolean) : [];
    if (!markets.length) throw new Error('Add at least one target market before running Autopilot.');
    const count = Math.max(1, Math.min(5, Number(config.dailyTargets) || 2));
    const startIndex = Number(config.marketCursor || 0) % markets.length;
    const selectedMarkets = Array.from({ length: Math.min(count, markets.length) }, (_, i) => markets[(startIndex + i) % markets.length]);
    config.marketCursor = (startIndex + selectedMarkets.length) % markets.length;
    for (const city of selectedMarkets) {
      try {
        const result = await discoverForMarket({
          city,
          service: safeText(config.service || services[0], 160),
          industry: safeText(config.industry || 'businesses with visible digital or operational needs', 300),
          count: Math.max(3, Math.min(5, Number(config.countPerMarket) || 3))
        });
        run.markets.push({ city, found: result.totalFound, added: result.added.length, sources: result.sources.slice(0, 8) });
        run.added += result.added.length;
      } catch (error) {
        run.errors.push({ city, message: safeText(error.message, 300) });
        run.markets.push({ city, found: 0, added: 0, sources: [] });
      }
      save();
      await sleep(1200);
    }
    run.status = run.errors.length === selectedMarkets.length ? 'failed' : run.errors.length ? 'partial' : 'completed';
    run.report = `${run.added} new prospects saved from ${selectedMarkets.length} rotating markets. Review evidence and prioritize high-fit prospects before outreach.`;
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
  res.json({ settings, runs, running: autopilotState.running });
});
app.put('/api/autopilot', (req, res) => {
  const b = req.body || {};
  const current = db.autopilot || defaultAutopilot();
  const markets = Array.isArray(b.markets) ? [...new Set(b.markets.map(x => safeText(x, 120)).filter(Boolean))].slice(0, 20) : current.markets;
  if (!markets.length) return res.status(400).json({ error: 'Keep at least one target market in the rotation.' });
  const runAt = /^([01]\d|2[0-3]):[0-5]\d$/.test(b.runAt || '') ? b.runAt : current.runAt;
  db.autopilot = {
    ...current,
    enabled: typeof b.enabled === 'boolean' ? b.enabled : current.enabled,
    runAt,
    dailyTargets: Math.max(1, Math.min(5, Number(b.dailyTargets) || current.dailyTargets || 2)),
    countPerMarket: Math.max(3, Math.min(5, Number(b.countPerMarket) || current.countPerMarket || 3)),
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

// Public-facing plans and enquiry capture. Checkout stays disabled until a payment provider is configured.
const publicPlans = [
  { id: 'starter', name: 'Starter', price: 4999, description: 'A focused starting point for improving your digital operations.', features: ['Monthly growth review', 'One core improvement area', 'Email support'] },
  { id: 'growth', name: 'Growth', price: 9999, description: 'Ongoing digital growth support for an active business.', features: ['Growth strategy and review', 'Website or automation improvements', 'Lead journey recommendations', 'Priority support'] },
  { id: 'scale', name: 'Scale', price: 19999, description: 'A broader technology and growth partnership.', features: ['Multi-workflow improvement', 'CRM and automation support', 'Monthly performance review', 'Dedicated planning'] }
];
app.get('/public/plans', (_req, res) => res.json({ plans: publicPlans, checkoutConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) }));
app.post('/public/enquiry', rateLimit({ windowMs: 60_000, limit: 5 }), (req, res) => {
  const b = req.body || {};
  if (safeText(b.website, 200)) return res.json({ ok: true, message: 'Thank you. Your enquiry has been received.' });
  const name = safeText(b.name, 120), email = safeText(b.email, 180), phone = safeText(b.phone, 40);
  if (!name || (!email && !phone) || b.consent !== true) return res.status(400).json({ error: 'Name, email or phone, and contact consent are required.' });
  const enquiry = { id: id(), name, email, phone, industry: safeText(b.industry, 120), location: safeText(b.location, 120), service: safeText(b.service, 120), need: safeText(b.need, 1200), createdAt: now(), status: 'new' };
  db.publicEnquiries.unshift(enquiry); save(); log('public_enquiry_received', { enquiryId: enquiry.id, service: enquiry.service });
  res.status(201).json({ ok: true, message: 'Thank you. Your enquiry has been received. Our team will contact you.' });
});
app.post('/public/checkout', (_req, res) => res.status(503).json({ error: 'Online checkout is not configured yet. Please send a project enquiry instead.' }));

// Human-led WhatsApp outreach queue. The server only prepares links and records the owner's actions.
const waMessage = (lead, lang, step) => {
  const name = lead.contact || lead.name;
  const text = {
    en: [`Hello ${name}, I’m reaching out from ${COMPANY_NAME}, Pune. We help businesses improve operations and generate better enquiries with practical digital solutions. Would you be open to a brief conversation? Reply STOP if you’d prefer no further messages.`, `Hello ${name}, just following up on my earlier note. Is improving your digital workflow or customer enquiries a current priority? Reply STOP to opt out.`, `Hello ${name}, one last follow-up from my side. If this is not relevant, no problem — I’ll close this here. Reply STOP to opt out.`],
    mr: [`नमस्कार ${name}, मी ${COMPANY_NAME}, पुणे येथून संपर्क करत आहे. डिजिटल सोल्यूशन्सच्या मदतीने व्यवसायाची कामे आणि ग्राहक चौकशी सुधारण्यात आम्ही मदत करतो. थोडक्यात बोलण्यासाठी वेळ मिळेल का? पुढील संदेश नको असल्यास STOP लिहा.`, `नमस्कार ${name}, आधीच्या संदेशाबाबत हा छोटासा follow-up. डिजिटल कामकाज किंवा ग्राहक चौकशी सुधारणे सध्या तुमच्यासाठी महत्त्वाचे आहे का? संदेश नको असल्यास STOP लिहा.`, `नमस्कार ${name}, हा शेवटचा follow-up. सध्या गरज नसेल तर काही हरकत नाही. पुढील संदेश नको असल्यास STOP लिहा.`],
    hi: [`नमस्ते ${name}, मैं ${COMPANY_NAME}, पुणे से संपर्क कर रहा हूँ। हम डिजिटल समाधानों से व्यवसाय की प्रक्रियाएँ और ग्राहक पूछताछ बेहतर बनाने में मदद करते हैं। क्या संक्षिप्त बातचीत संभव है? आगे संदेश नहीं चाहिए तो STOP लिखें।`, `नमस्ते ${name}, पिछले संदेश के संदर्भ में छोटा सा follow-up। क्या डिजिटल कामकाज या ग्राहक पूछताछ सुधारना अभी आपकी प्राथमिकता है? संदेश रोकने के लिए STOP लिखें।`, `नमस्ते ${name}, यह मेरी ओर से आखिरी follow-up है। अभी ज़रूरत न हो तो कोई बात नहीं। आगे संदेश नहीं चाहिए तो STOP लिखें।`]
  };
  return (text[lang] || text.en)[step];
};
const buildWaLead = (lead, lang) => {
  const state = db.outreach[lead.id] || { stage: 'not_started', sentAt: '', nextStepAt: '' };
  const digits = String(lead.phone || '').replace(/\D/g, '');
  const valid = digits.length >= 10 && digits.length <= 13;
  const step = state.stage === 'not_started' ? 'first' : state.stage === 'sent1' ? 'followup1' : state.stage === 'sent2' ? 'followup2' : 'none';
  const message = step === 'none' ? '' : waMessage(lead, lang, step === 'first' ? 0 : step === 'followup1' ? 1 : 2);
  const labels = { not_started: 'Not contacted', sent1: 'First message sent', sent2: 'Follow-up 1 sent', sent3: 'Follow-up 2 sent', replied: 'Replied', call_booked: 'Call booked', proposal_sent: 'Proposal sent', no_reply: 'Closed · no reply', not_interested: 'Not interested', bad_number: 'Bad number' };
  const next = { not_started: 'Send first message', sent1: 'Wait before follow-up', sent2: 'Wait before final follow-up', sent3: 'Await response', replied: 'Reply and qualify', call_booked: 'Hold the call', proposal_sent: 'Follow up on proposal', no_reply: 'Closed', not_interested: 'Closed', bad_number: 'Use another channel' };
  return { ...lead, wa: { status: !digits ? 'none' : valid ? 'likely' : 'invalid', source: 'Phone format only; not verified on WhatsApp', display: lead.phone || '', link: valid ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}${message ? `?text=${encodeURIComponent(message)}` : ''}` : '', message, step, stage: state.stage, stageLabel: labels[state.stage] || labels.not_started, nextStep: next[state.stage] || next.not_started, nextStepAt: state.nextStepAt || '' } };
};
app.get('/api/outreach', (req, res) => {
  const lang = ['en','mr','hi'].includes(req.query.lang) ? req.query.lang : 'en';
  const items = db.leads.map(l => buildWaLead(l, lang));
  const today = new Date().toISOString().slice(0,10);
  const sentToday = (db.outreachEvents || []).filter(x => x.action === 'sent' && x.at.slice(0,10) === today).length;
  const groups = { replied: [], due: [], ready: [], booked: [], waiting: [], other: [], closed: [] };
  for (const l of items) {
    const st = l.wa.stage;
    if (['no_reply','not_interested','bad_number'].includes(st)) groups.closed.push(l);
    else if (st === 'replied') groups.replied.push(l);
    else if (st === 'call_booked' || st === 'proposal_sent') groups.booked.push(l);
    else if (['sent1','sent2','sent3'].includes(st)) {
      if (l.wa.nextStepAt && l.wa.nextStepAt <= now() && st !== 'sent3') groups.due.push(l); else groups.waiting.push(l);
    } else if (!l.phone || !l.wa.link) groups.other.push(l); else groups.ready.push(l);
  }
  res.json({ summary: { replied: groups.replied.length, due: groups.due.length, ready: groups.ready.length, waiting: groups.waiting.length, booked: groups.booked.length, sentToday, dailyLimit: 20 }, ...groups });
});
app.post('/api/outreach/:id', (req, res) => {
  const lead = db.leads.find(x => x.id === req.params.id); if (!lead) return res.status(404).json({ error: 'Lead not found.' });
  const action = safeText(req.body?.action, 30), allowed = ['sent','replied','call_booked','proposal_sent','no_reply','not_interested','bad_number','reset'];
  if (!allowed.includes(action)) return res.status(400).json({ error: 'Unsupported outreach action.' });
  const previous = db.outreach[lead.id] || { stage: 'not_started' };
  const stages = { sent: previous.stage === 'sent1' ? 'sent2' : previous.stage === 'sent2' ? 'sent3' : 'sent1', replied: 'replied', call_booked: 'call_booked', proposal_sent: 'proposal_sent', no_reply: 'no_reply', not_interested: 'not_interested', bad_number: 'bad_number', reset: 'not_started' };
  const stage = stages[action];
  const nextStepAt = action === 'sent' ? new Date(Date.now() + 48*3600*1000).toISOString() : '';
  db.outreach[lead.id] = { stage, sentAt: action === 'sent' ? now() : previous.sentAt, nextStepAt };
  db.outreachEvents ||= []; db.outreachEvents.unshift({ id: id(), leadId: lead.id, action, at: now() });
  if (action === 'sent') { lead.status = 'contacted'; lead.updatedAt = now(); }
  if (action === 'call_booked') db.followups.unshift({ id: id(), leadId: lead.id, leadName: lead.name, note: 'Hold booked discovery call', dueAt: new Date(Date.now()+24*3600*1000).toISOString(), done: false, createdAt: now() });
  save(); res.json({ ok: true });
});

// Revenue ledger: manual tracking only; no automatic charges or recurring payment collection.
const revenueSummary = () => {
  const payments = db.revenuePayments || [], subs = db.revenueSubscriptions || [];
  return { paid: payments.filter(x=>x.status==='paid').reduce((s,x)=>s+Number(x.amount||0),0), pending: payments.filter(x=>x.status==='pending').reduce((s,x)=>s+Number(x.amount||0),0), overdue: payments.filter(x=>x.status==='pending' && x.dueAt && x.dueAt < new Date().toISOString().slice(0,10)).length, activeMrr: subs.filter(x=>x.status==='active').reduce((s,x)=>s+Number(x.amount||0)/(x.billing==='yearly'?12:1),0), subscriptions: subs.filter(x=>x.status==='active').length };
};
app.get('/api/revenue', (_req,res)=>res.json({ summary: revenueSummary(), payments: db.revenuePayments || [], subscriptions: db.revenueSubscriptions || [] }));
app.post('/api/revenue/payments', (req,res)=>{ const b=req.body||{}, customer=safeText(b.customer,140), amount=Number(b.amount); if(!customer||!Number.isFinite(amount)||amount<=0) return res.status(400).json({error:'Customer and a positive amount are required.'}); const payment={id:id(),customer,amount,service:safeText(b.service,160),dueAt:safeText(b.dueAt,20),reference:safeText(b.reference,120),reelId:safeText(b.reelId,80),leadId:safeText(b.leadId,80),status:'pending',createdAt:now()}; db.revenuePayments.unshift(payment); save(); res.status(201).json({payment}); });
app.patch('/api/revenue/payments/:id',(req,res)=>{ const p=(db.revenuePayments||[]).find(x=>x.id===req.params.id); if(!p)return res.status(404).json({error:'Payment not found.'}); if(!['paid','pending'].includes(req.body?.status))return res.status(400).json({error:'Invalid payment status.'}); p.status=req.body.status; save(); res.json({payment:p}); });
app.post('/api/revenue/subscriptions',(req,res)=>{ const b=req.body||{}, customer=safeText(b.customer,140), plan=safeText(b.plan,100), amount=Number(b.amount); if(!customer||!plan||!Number.isFinite(amount)||amount<=0)return res.status(400).json({error:'Customer, plan and a positive amount are required.'}); const subscription={id:id(),customer,plan,amount,billing:b.billing==='yearly'?'yearly':'monthly',nextBillingAt:safeText(b.nextBillingAt,20),status:'active',createdAt:now()}; db.revenueSubscriptions.unshift(subscription); save(); res.status(201).json({subscription}); });
app.patch('/api/revenue/subscriptions/:id',(req,res)=>{ const sub=(db.revenueSubscriptions||[]).find(x=>x.id===req.params.id); if(!sub)return res.status(404).json({error:'Subscription not found.'}); if(!['active','paused'].includes(req.body?.status))return res.status(400).json({error:'Invalid subscription status.'}); sub.status=req.body.status; save(); res.json({subscription:sub}); });
app.post('/api/revenue/assistant',(req,res)=>{ const customer=safeText(req.body?.customer,100), message=safeText(req.body?.message,2000); if(!message)return res.status(400).json({error:'Customer message is required.'}); const reply=`Hello${customer?` ${customer}`:''}, thank you for contacting ShrikantAI Innovation. We can help you explore a practical solution for this requirement. To guide you accurately, could you share your business type, the main challenge you want to solve, and your preferred timeline? Our team will review this and suggest the next step.\n\nRegards,\n${COMPANY_NAME}`; res.json({conversation:{reply}}); });

// Rules-based sales intelligence and editable outreach drafts derived only from saved CRM records.
app.get('/api/sales/intelligence', (_req,res)=>{
  const open=db.leads.filter(l=>!['won','lost'].includes(l.status)); const today=Date.now();
  const overdueIds=new Set(db.followups.filter(f=>!f.done && Date.parse(f.dueAt)<=today).map(f=>f.leadId));
  const priorities=open.map(l=>{ const ageDays=Math.max(0,Math.floor((today-Date.parse(l.updatedAt||l.createdAt||now()))/86400000)); const overdueFollowups=db.followups.filter(f=>f.leadId===l.id&&!f.done&&Date.parse(f.dueAt)<=today).length; const score=Math.min(99,Math.round((Number(l.fitScore)||50)*.55 + ({new:10,qualified:25,contacted:35,proposal:55,negotiation:70}[l.status]||0) + (overdueFollowups?10:0))); const action=overdueFollowups?'Complete the overdue follow-up today':({new:'Verify the need and qualify this prospect',qualified:'Make a personalized first contact',contacted:'Arrange a discovery call or share a proposal',proposal:'Follow up on the proposal',negotiation:'Clarify decision and agree on next step'}[l.status]||'Review this prospect'); return {id:l.id,name:l.name,score,status:l.status,industry:l.industry,fitScore:Number(l.fitScore)||0,ageDays,action,evidence:l.evidence||l.need||'',estimatedValue:Number(l.estimatedValue)||0,overdueFollowups}; }).sort((a,b)=>b.score-a.score).slice(0,12);
  const dailyPlan=priorities.slice(0,5).map(l=>({leadId:l.id,leadName:l.name,task:l.action}));
  res.json({mode:'rules-based',generatedAt:now(),summary:{openLeads:open.length,prioritized:priorities.length,overdueFollowups:priorities.reduce((s,l)=>s+l.overdueFollowups,0)},dailyPlan,priorities,opportunities:open.length?['Review prospects with no verified phone or email.','Validate each prospect’s business need before pitching.','Record outcomes after every call or message.']:[],coaching:'This report uses saved CRM fields and simple rules. Treat scores as prioritization guidance, not a prediction of conversion or guaranteed revenue.'});
});
app.post('/api/sales/pitch',(req,res)=>{ const lead=db.leads.find(x=>x.id===safeText(req.body?.leadId,100)); if(!lead)return res.status(404).json({error:'Lead not found.'}); const draft={whatsapp:`Hello ${lead.contact||lead.name}, I’m reaching out from ${COMPANY_NAME}. We help businesses with ${lead.need||'practical digital growth and automation solutions'}. Would you be open to a short conversation to understand your current priorities?`,emailSubject:`A practical growth idea for ${lead.name}`,emailBody:`Hello ${lead.contact||lead.name},\n\nI’m reaching out from ${COMPANY_NAME}. We work with businesses on practical digital systems, automation and growth improvements.\n\n${lead.need?`I noticed this possible area: ${lead.need}.\n\n`:''}Would you be available for a brief discovery conversation?\n\nRegards,\n${COMPANY_NAME}`,callOpener:`Hello, this is ${COMPANY_NAME}. Is now a good time for a brief conversation about ${lead.name}'s digital growth priorities?`,objections:[{objection:'We already have a provider.',response:'That makes sense. We can review one specific workflow and only suggest changes if there is a measurable gap.'},{objection:'Please send details.',response:'Certainly. Which business outcome should the overview focus on so it stays relevant?'}],nextFollowup:'If there is no response, follow up once after 2–3 business days; stop if they decline.'}; res.json({mode:'rules-based',lead:{name:lead.name},draft,disclaimer:'Draft generated from saved CRM information. Review all facts and personalize before sending.'}); });
app.post('/api/sales/audit',(req,res)=>{ const lead=db.leads.find(x=>x.id===safeText(req.body?.leadId,100)); if(!lead)return res.status(404).json({error:'Lead not found.'}); const facts=[`Industry: ${lead.industry||'Not recorded'}`,`Location: ${lead.location||'Not recorded'}`,`Website: ${lead.website||'Not recorded'}`,`Recorded need: ${lead.need||'No specific need recorded'}`]; const report={executiveSummary:`A preliminary opportunity brief for ${lead.name}, based only on information saved in your CRM. Validate the assumptions directly with the business.`,observedFacts:facts,recommendedService:lead.need||'Conduct a discovery call before recommending a service.',confidence:'Low to moderate — CRM evidence only; no direct customer validation.',opportunities:[{area:'Digital presence and enquiries',hypothesis:'There may be an opportunity to improve how prospects discover and contact the business.',validation:'Ask how enquiries arrive today and where potential customers drop off.'},{area:'Workflow automation',hypothesis:'A repetitive administrative workflow may be suitable for automation.',validation:'Ask which repeated task consumes the most staff time each week.'}],discoveryQuestions:['What is the most important business outcome this quarter?','How do new customers currently find and contact you?','Which process is most time-consuming or error-prone?'],experiment:['Select one measurable workflow problem.','Agree on a small baseline and a short pilot.','Compare results before proposing a larger engagement.'],proposalOutline:['Confirmed business problem','Current process and baseline','Recommended scoped solution','Delivery milestones and responsibilities','Commercial terms and success measures'],caveats:['The recorded details may be incomplete or outdated.','Opportunities are hypotheses, not confirmed requirements.','No revenue or conversion outcome is guaranteed.']}; res.json({mode:'rules-based',lead:{name:lead.name},report,disclaimer:'Prepared from CRM records only. Verify facts and obtain the prospect’s consent before further contact.'}); });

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

const distDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/(?:api|auth|public|health|automate)(?:\/|$)).*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err.message);
  const status = err.message === 'Origin not allowed' ? 403 : err.status || 500;
  res.status(status).json({ error: status === 403 ? 'Request blocked by security policy.' : status < 500 ? 'Invalid request.' : 'Server error. Please retry.' });
});
app.listen(3000, '0.0.0.0', () => {
  console.log(`ShrikantAI Growth OS API listening on 3000; data directory: ${DATA_DIR}`);
  void maybeScheduleAutopilot('startup');
  setInterval(() => void maybeScheduleAutopilot('scheduler'), 60_000).unref();
});
