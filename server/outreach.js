// WhatsApp outreach tracker. The owner sends every message by hand from their own WhatsApp (one tap, text prefilled);
// this module records what was sent, works out the next step and when it is due, and keeps the follow-up reminders in sync.
// Nothing here sends a message. WhatsApp's rules and India's privacy law both expect cold messages to be human, few and easy to stop.
import { bestWhatsapp, countryOfMarket, isWhatsappReady, parsePhone, waLink, COUNTRY_NAME } from './phone.js';

export const DAY = 86400000, IST = 19800000;
const limit = () => Math.max(1, Number(process.env.OUTREACH_DAILY_LIMIT) || 20);
const owner = () => process.env.OWNER_NAME || 'Shrikant';
const company = () => process.env.COMPANY_NAME || 'ShrikantAI Innovation';
const home = () => String(process.env.COMPANY_CITY || 'Pune').split(',')[0].trim();

export const STAGES = {
  not_started: { label: 'Not contacted yet', next: 'Send the first WhatsApp message' },
  sent1: { label: 'First message sent', next: 'Wait for a reply, then send follow-up 1', wait: 3 },
  sent2: { label: 'Follow-up 1 sent', next: 'Wait for a reply, then send follow-up 2', wait: 4 },
  sent3: { label: 'Follow-up 2 sent', next: 'No reply yet. Wait, then close this lead or try a call', wait: 7 },
  replied: { label: 'Replied', next: 'Reply to them and offer the 30-minute audit call' },
  call_booked: { label: 'Call booked', next: 'Hold the call, then send a proposal' },
  proposal_sent: { label: 'Proposal sent', next: 'Follow up on the proposal', wait: 3 },
  no_reply: { label: 'No reply (closed)', next: 'Closed. Try again in about 60 days' },
  not_interested: { label: 'Not interested', next: 'Closed' },
  bad_number: { label: 'Not on WhatsApp', next: 'Reach them another way: call or email' }
};
const STEP_OF = { not_started: 'first', sent1: 'followup1', sent2: 'followup2' }; // the message to send NEXT
const AFTER_SENT = { not_started: 'sent1', sent1: 'sent2', sent2: 'sent3', sent3: 'sent3', no_reply: 'sent1', replied: 'replied', call_booked: 'call_booked', proposal_sent: 'proposal_sent' };
const ACTIONS = ['sent', 'replied', 'call_booked', 'proposal_sent', 'no_reply', 'not_interested', 'bad_number', 'reset'];

// ---------- Messages: short, honest about where the number came from, and always easy to stop ----------
const TEXT = {
  en: {
    first: (n, o, c, h) => `Hello ${n} team, this is ${o} from ${c}, ${h}. I found your business number on your public listing. We help businesses stop losing customer enquiries by replying on WhatsApp and calls instantly. Can I offer you a free 30-minute enquiry audit to show where enquiries get missed? Reply STOP and I won't message again.`,
    followup1: n => `Hi ${n} team, a quick follow-up on my earlier message about a free 30-minute enquiry audit. It shows where your enquiries get missed and how to fix it. Would you like a slot this week? Reply STOP to opt out.`,
    followup2: n => `Last message from me, ${n} team. If missed enquiries are a priority, reply AUDIT and I'll book your free audit. If not, no problem at all. Thank you! Reply STOP to opt out.`
  },
  mr: {
    first: (n, o, c, h) => `नमस्कार ${n} टीम, मी ${o}, ${c}, ${h} कडून बोलतोय. तुमचा बिझनेस नंबर तुमच्या सार्वजनिक लिस्टिंगवर मिळाला. WhatsApp आणि कॉलवर लगेच उत्तर देऊन enquiry वाया जाऊ न देण्यासाठी आम्ही बिझनेसना मदत करतो. तुमच्या enquiry कुठे हरवतात हे दाखवणारं फ्री 30 मिनिटांचं enquiry audit देऊ का? मेसेज नको असल्यास STOP लिहा.`,
    followup1: n => `नमस्कार ${n} टीम, फ्री 30 मिनिटांच्या enquiry audit बद्दल माझ्या आधीच्या मेसेजचा हा छोटा फॉलो-अप. यात तुमची enquiry कुठे हरवते आणि ती कशी सुधारायची ते दाखवतो. या आठवड्यात वेळ देऊ का? मेसेज नको असल्यास STOP लिहा.`,
    followup2: n => `${n} टीम, माझा हा शेवटचा मेसेज. enquiry वाया जाणं तुमच्यासाठी महत्त्वाचं असेल तर AUDIT लिहा, मी तुमचं फ्री audit बुक करतो. नसेल तर काहीच हरकत नाही. धन्यवाद! मेसेज नको असल्यास STOP लिहा.`
  },
  hi: {
    first: (n, o, c, h) => `नमस्ते ${n} टीम, मैं ${o}, ${c}, ${h} से बोल रहा हूँ। आपका बिज़नेस नंबर आपकी पब्लिक लिस्टिंग पर मिला। हम WhatsApp और कॉल पर तुरंत जवाब देकर enquiry बेकार जाने से रोकने में बिज़नेस की मदद करते हैं। क्या मैं आपको फ्री 30 मिनट का enquiry audit दे सकता हूँ, जो दिखाएगा कि आपकी enquiry कहाँ छूट रही हैं? मैसेज नहीं चाहिए तो STOP लिखें।`,
    followup1: n => `नमस्ते ${n} टीम, फ्री 30 मिनट के enquiry audit के बारे में मेरे पिछले मैसेज का छोटा फॉलो-अप। यह दिखाता है कि आपकी enquiry कहाँ छूटती हैं और उन्हें कैसे सुधारें। क्या इस हफ़्ते समय मिलेगा? मैसेज नहीं चाहिए तो STOP लिखें।`,
    followup2: n => `${n} टीम, मेरा यह आख़िरी मैसेज है। अगर enquiry का छूटना आपके लिए ज़रूरी है तो AUDIT लिखें, मैं आपका फ्री audit बुक कर दूँगा। नहीं तो कोई बात नहीं। धन्यवाद! मैसेज नहीं चाहिए तो STOP लिखें।`
  }
};
export const LANGS = Object.keys(TEXT);
export const messageFor = (lead, step, lang = 'en') => (TEXT[lang] || TEXT.en)[step]?.(lead.name, owner(), company(), home()) || '';

// ---------- WhatsApp readiness of a lead ----------
export const countryOf = lead => lead.country || countryOfMarket(lead.location);

// Works out lead.whatsapp from lead.phone. A confirmed number (linked on the business's own website) stays confirmed
// while the number is unchanged, and a number the owner marked "not on WhatsApp" stays invalid.
export function ensureWhatsapp(lead, { force = false } = {}) {
  const iso = countryOf(lead), parsed = parsePhone(lead.phone, iso), prev = lead.whatsapp;
  if (prev && !force && prev.number && parsed && prev.number === parsed.digits && prev.status && prev.status !== 'none') return lead;
  if (prev?.status === 'invalid' && parsed && prev.number === parsed.digits && !force) return lead;
  const next = bestWhatsapp([{ parsed, source: 'Mobile number on their listing' }], iso);
  if (prev?.status === 'confirmed' && parsed && prev.number === parsed.digits) next.status = 'confirmed', next.source = prev.source;
  lead.whatsapp = next;
  if (parsed?.iso) lead.country = parsed.iso;
  return lead;
}
export function ensureOutreach(lead) {
  lead.outreach ||= { stage: 'not_started', nextStepAt: '', history: [] };
  return lead.outreach;
}
export function backfill(db) {
  let changed = 0;
  for (const lead of db.leads) {
    if (!lead.whatsapp) { ensureWhatsapp(lead); changed++; }
    if (!lead.outreach) { ensureOutreach(lead); changed++; }
  }
  return changed;
}

// A lead as the app shows it: the saved lead plus the WhatsApp link, the message to send now and the next step.
export function decorate(lead, lang = 'en') {
  const wa = lead.whatsapp || { status: 'none', number: '', display: '', source: '', type: '', country: '' };
  const o = lead.outreach || { stage: 'not_started', nextStepAt: '', history: [] };
  const stage = STAGES[o.stage] ? o.stage : 'not_started', step = STEP_OF[stage] || 'none';
  const canMessage = wa.number && ['confirmed', 'likely', 'unknown'].includes(wa.status);
  const message = step === 'none' || !canMessage ? '' : messageFor(lead, step, lang);
  return {
    ...lead,
    wa: {
      status: wa.status, number: wa.number || '', display: wa.display || lead.phone || '', source: wa.source || '', type: wa.type || '', country: wa.country || '',
      link: canMessage ? waLink(wa.number, message) : '', message, step, stage, stageLabel: STAGES[stage].label, nextStep: wa.status === 'invalid' ? STAGES.bad_number.next : !canMessage && stage === 'not_started' ? 'No WhatsApp-capable number. Call or email instead' : STAGES[stage].next,
      nextStepAt: o.nextStepAt || '', due: Boolean(o.nextStepAt && Date.parse(o.nextStepAt) <= Date.now() && ['sent1', 'sent2', 'sent3', 'proposal_sent', 'replied'].includes(stage)),
      lastActionAt: o.history?.[0]?.at || '', history: (o.history || []).slice(0, 12)
    }
  };
}

const closed = lead => ['won', 'lost'].includes(lead.status);
const istDayKey = ms => Math.floor((ms + IST) / DAY);
const tenAmIst = ms => new Date(istDayKey(ms) * DAY - IST + 10 * 3600000).toISOString(); // 10:00 India time

export function sentToday(db) {
  const today = istDayKey(Date.now()); let n = 0;
  for (const l of db.leads) for (const h of l.outreach?.history || []) if (h.action === 'sent' && istDayKey(Date.parse(h.at)) === today) n++;
  return n;
}

export function summary(db) {
  const live = db.leads.filter(l => !closed(l));
  const stage = l => l.outreach?.stage || 'not_started';
  const due = l => l.outreach?.nextStepAt && Date.parse(l.outreach.nextStepAt) <= Date.now();
  return {
    ready: live.filter(l => stage(l) === 'not_started' && isWhatsappReady(l.whatsapp)).length,
    due: live.filter(l => ['sent1', 'sent2', 'sent3', 'proposal_sent'].includes(stage(l)) && due(l)).length,
    replied: live.filter(l => stage(l) === 'replied').length,
    waiting: live.filter(l => ['sent1', 'sent2', 'sent3', 'proposal_sent'].includes(stage(l)) && !due(l)).length,
    booked: live.filter(l => stage(l) === 'call_booked').length,
    noWhatsapp: live.filter(l => stage(l) === 'not_started' && !isWhatsappReady(l.whatsapp) && l.whatsapp?.status !== 'unknown').length,
    sentToday: sentToday(db), dailyLimit: limit()
  };
}

export function queue(db, lang = 'en') {
  const live = db.leads.filter(l => !closed(l)), stage = l => l.outreach?.stage || 'not_started';
  const rank = l => (l.whatsapp?.status === 'confirmed' ? 1000 : 0) + (Number(l.fitScore) || 0);
  const out = l => decorate(l, lang), isDue = l => l.outreach?.nextStepAt && Date.parse(l.outreach.nextStepAt) <= Date.now();
  const byDue = (a, b) => String(a.outreach?.nextStepAt).localeCompare(String(b.outreach?.nextStepAt));
  const sending = ['sent1', 'sent2', 'sent3', 'proposal_sent'];
  return {
    summary: summary(db),
    replied: live.filter(l => stage(l) === 'replied').sort(byDue).map(out),
    due: live.filter(l => sending.includes(stage(l)) && isDue(l)).sort(byDue).map(out),
    ready: live.filter(l => stage(l) === 'not_started' && isWhatsappReady(l.whatsapp)).sort((a, b) => rank(b) - rank(a)).slice(0, 60).map(out),
    booked: live.filter(l => stage(l) === 'call_booked').map(out),
    waiting: live.filter(l => sending.includes(stage(l)) && !isDue(l)).sort(byDue).map(out),
    other: live.filter(l => stage(l) === 'not_started' && !isWhatsappReady(l.whatsapp)).slice(0, 40).map(out),
    closed: db.leads.filter(l => ['no_reply', 'not_interested', 'bad_number'].includes(stage(l))).slice(0, 30).map(out)
  };
}

// Applies one owner action to a lead. Returns { lead } or { error, status }.
export function record(db, lead, action, note, { id, log }) {
  if (!ACTIONS.includes(action)) return { error: 'Unknown action.', status: 400 };
  const o = ensureOutreach(lead), from = STAGES[o.stage] ? o.stage : 'not_started';
  let to = from;
  if (action === 'sent') {
    if (['not_interested', 'bad_number'].includes(from)) return { error: 'Reset this lead before messaging it again.', status: 409 };
    if (!lead.whatsapp?.number) return { error: 'This lead has no phone number.', status: 400 };
    to = AFTER_SENT[from] || 'sent1';
  } else if (action === 'reset') to = 'not_started';
  else to = action === 'replied' ? 'replied' : action;

  const at = new Date().toISOString();
  o.stage = to; o.history = [{ at, action, from, to, ...(note ? { note: String(note).slice(0, 300) } : {}) }, ...(o.history || [])].slice(0, 40);
  const wait = STAGES[to].wait;
  o.nextStepAt = wait ? tenAmIst(Date.now() + wait * DAY) : to === 'replied' ? at : '';

  if (action === 'bad_number' && lead.whatsapp) lead.whatsapp.status = 'invalid';
  if (action === 'reset') { o.nextStepAt = ''; if (lead.whatsapp?.status === 'invalid') ensureWhatsapp(lead, { force: true }); }

  // Lead status follows the conversation, but only forward and never over a closed deal.
  if (!closed(lead)) {
    if (['sent', 'replied'].includes(action) && ['new', 'qualified'].includes(lead.status)) lead.status = 'contacted';
    if (action === 'call_booked' && ['new', 'contacted'].includes(lead.status)) lead.status = 'qualified';
    if (action === 'proposal_sent' && ['new', 'qualified', 'contacted'].includes(lead.status)) lead.status = 'proposal';
    if (action === 'not_interested') { lead.status = 'lost'; lead.closedAt = at; }
  }

  // Reminders: finish the old WhatsApp reminders for this lead, then add the next one.
  for (const f of db.followups) if (f.leadId === lead.id && f.source === 'outreach' && !f.done) f.done = true;
  const reminder = { sent1: `WhatsApp follow-up 1 for ${lead.name} is due.`, sent2: `WhatsApp follow-up 2 for ${lead.name} is due.`, sent3: `${lead.name} has not replied to 3 messages. Close the lead or try a call.`, proposal_sent: `Follow up with ${lead.name} on the proposal.`, replied: `${lead.name} replied on WhatsApp. Answer and offer the audit call.` }[to];
  if (reminder && o.nextStepAt) db.followups.push({ id: id(), leadId: lead.id, leadName: lead.name, note: reminder, dueAt: o.nextStepAt, done: false, createdAt: at, source: 'outreach' });

  lead.updatedAt = at;
  log('outreach_recorded', { leadId: lead.id, name: lead.name, action, stage: to });
  return { lead };
}

export function registerOutreach(app, { getDb, save, log, id }) {
  const lang = req => (LANGS.includes(req.query.lang) ? req.query.lang : 'en');
  app.get('/api/outreach/queue', (req, res) => res.json(queue(getDb(), lang(req))));
  app.post('/api/leads/:id/outreach', (req, res) => {
    const db = getDb(), lead = db.leads.find(l => l.id === req.params.id);
    if (!lead) return res.status(404).json({ error: 'Lead not found.' });
    const r = record(db, lead, String(req.body?.action || ''), typeof req.body?.note === 'string' ? req.body.note : '', { id, log });
    if (r.error) return res.status(r.status).json({ error: r.error });
    save();
    res.json({ lead: decorate(lead, LANGS.includes(req.body?.lang) ? req.body.lang : 'en'), summary: summary(db) });
  });
}

export { COUNTRY_NAME };
