import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { askJson } from './llm.js';
import { registerAutonomousVoice } from './voice-autonomous.js';

const clean = (v, max = 500) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const xml = v => String(v ?? '').replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const now = () => new Date().toISOString();

export function registerVoice(app) {
  registerAutonomousVoice(app);
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const storePath = path.join(dataDir, 'voice-calls.json');
  let calls = [];
  try { calls = JSON.parse(fs.readFileSync(storePath, 'utf8')); if (!Array.isArray(calls)) calls = []; } catch { calls = []; }
  const persist = () => { const tmp = `${storePath}.tmp`; fs.writeFileSync(tmp, JSON.stringify(calls.slice(0, 500), null, 2)); fs.renameSync(tmp, storePath); };
  const update = (id, patch) => { const i = calls.findIndex(c => c.id === id); if (i < 0) return null; calls[i] = { ...calls[i], ...patch, updatedAt: now() }; persist(); return calls[i]; };
  const twilioReady = () => Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER && process.env.PUBLIC_BASE_URL);
  const sarvamReady = () => Boolean(process.env.SARVAM_API_KEY);

  
async function transcribe(buffer, mime = 'audio/webm', languageCode = '') {
  if (!sarvamReady()) {
    throw new Error('Sarvam voice is not configured on the server.');
  }

  // Remove codec parameters such as ;codecs=opus
  const normalizedMime = String(mime || 'audio/webm')
    .split(';')[0]
    .trim()
    .toLowerCase();

  const allowedMimes = [
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/wav',
    'audio/mpeg',
    'audio/aac',
    'audio/opus'
  ];

  if (!allowedMimes.includes(normalizedMime)) {
    throw new Error(`Unsupported audio format: ${normalizedMime}`);
  }

  const ext = {
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/mp4': 'm4a',
    'audio/wav': 'wav',
    'audio/mpeg': 'mp3',
    'audio/aac': 'aac',
    'audio/opus': 'opus'
  }[normalizedMime];

  const form = new FormData();

  form.append(
    'file',
    new Blob([buffer], { type: normalizedMime }),
    `voice.${ext}`
  );

  form.append('model', 'saaras:v4');
  form.append('mode', 'codemix');

  if (languageCode && /^[a-z]{2}-IN$/i.test(languageCode)) {
    form.append('language_code', languageCode);
  }

  const r = await fetch(
    'https://api.sarvam.ai/speech-to-text',
    {
      method: 'POST',
      headers: {
        'api-subscription-key': process.env.SARVAM_API_KEY
      },
      body: form,
      signal: AbortSignal.timeout(35000)
    }
  );

  const data = await r.json().catch(() => ({}));

  if (!r.ok) {
    throw new Error(
      data.message ||
      data.error?.message ||
      `Sarvam transcription failed (${r.status}).`
    );
  }

  return clean(data.transcript, 4000);
}

  async function speak(text, languageCode = 'en-IN') {
    if (!sarvamReady()) throw new Error('Sarvam voice is not configured on the server.');
    const lang = ['en-IN','hi-IN','mr-IN','gu-IN','ta-IN','te-IN','kn-IN','ml-IN','bn-IN','pa-IN','od-IN'].includes(languageCode) ? languageCode : 'en-IN';
    const speaker = lang === 'mr-IN' ? (process.env.SARVAM_MR_FEMALE_SPEAKER || 'neha_mr_narration') : lang === 'hi-IN' ? (process.env.SARVAM_HI_FEMALE_SPEAKER || 'ritu_hi_sales') : (process.env.SARVAM_EN_FEMALE_SPEAKER || 'simran_en_sales');
    const r = await fetch('https://api.sarvam.ai/text-to-speech', { method: 'POST', headers: { 'Content-Type': 'application/json', 'api-subscription-key': process.env.SARVAM_API_KEY }, body: JSON.stringify({ text: clean(text, 2400), language_code: lang, model: process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash', speaker, speech_sample_rate: 24000, output_audio_codec: 'wav', pace: 1.04 }), signal: AbortSignal.timeout(35000) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.audios?.[0]) throw new Error(data.message || data.error?.message || `Sarvam speech generation failed (${r.status}).`);
    return data.audios[0];
  }

  async function agentReply(message, history = [], context = 'You are ShrikantAI Voice Agent. Be helpful, concise and natural. Speak in the caller\'s language (Marathi, Hindi or English). Ask one question at a time. Never claim to have completed an action you cannot perform. For sales, qualify the business need, current process, urgency and next step. Respect a clear refusal and end politely.') {
    const recent = history.slice(-8).map(x => `${x.role === 'assistant' ? 'Agent' : 'Customer'}: ${clean(x.text, 1200)}`).join('\n');
    const result = await askJson(`${context}\nReturn JSON with one field: reply (string).`, `Conversation so far:\n${recent}\nCustomer: ${message}\nReply in 1-3 short spoken sentences.`, { prefer: 'gemini' });
    if (result?.data?.reply) return clean(result.data.reply, 1800);
    return 'Thank you. Could you please tell me a little more about what you are looking for so I can guide you correctly?';
  }

  app.get('/api/voice/status', (_req, res) => res.json({ sarvamConfigured: sarvamReady(), outboundConfigured: twilioReady(), inAppCalling: sarvamReady(), outboundProvider: twilioReady() ? 'Twilio' : null }));
  app.get('/api/voice/calls', (_req, res) => res.json({ calls: calls.slice(0, 100).map(({ webhookToken, ...c }) => c) }));

  // In-app voice: Android/browser microphone audio is sent to the server; the Sarvam key never reaches the APK.
  app.post('/api/voice/transcribe', expressRawAudio(), async (req, res) => {
    try {
      if (!Buffer.isBuffer(req.body) || req.body.length < 100) return res.status(400).json({ error: 'No audio received. Please record a short message.' });
      if (req.body.length > 8 * 1024 * 1024) return res.status(413).json({ error: 'Audio is too large. Keep each turn under 25 seconds.' });
      const audioMime = String(req.headers['content-type'] || 'audio/webm')
  .split(';')[0]
  .trim()
  .toLowerCase();

const transcript = await transcribe(
  req.body,
  audioMime,
  clean(req.query.language, 10)
);
      if (!transcript) return res.status(422).json({ error: 'I could not hear clear speech. Please try again.' });
      res.json({ transcript });
    } catch (e) { res.status(502).json({ error: e.message || 'Speech recognition failed.' }); }
  });
  app.post('/api/voice/speak', async (req, res) => {
    try { const text = clean(req.body?.text, 2400); if (!text) return res.status(400).json({ error: 'Text is required.' }); const language = clean(req.body?.language, 10) || 'en-IN'; const audio = await speak(text, language); res.json({ audio, audioMime: 'audio/wav' }); }
    catch (e) { res.status(502).json({ error: e.message || 'Speech generation failed.' }); }
  });

  app.post('/api/voice/respond', async (req, res) => {
    try {
      const message = clean(req.body?.message, 4000);
      if (!message) return res.status(400).json({ error: 'Message is required.' });
      const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
      const language = clean(req.body?.language, 10) || 'en-IN';
      const reply = await agentReply(message, history);
      const audio = await speak(reply, language);
      res.json({ reply, audio, audioMime: 'audio/wav' });
    } catch (e) { res.status(502).json({ error: e.message || 'Voice agent could not respond.' }); }
  });

  app.post('/api/voice/calls', async (req, res) => {
    if (!twilioReady()) return res.status(503).json({ error: 'Outbound calling is not configured. Add TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER and PUBLIC_BASE_URL to Render.' });
    const to = clean(req.body?.to, 24).replace(/[\s()-]/g, '');
    const consent = req.body?.consent === true;
    const purpose = clean(req.body?.purpose, 500) || 'Introduce ShrikantAI services and understand the customer\'s requirements.';
    const language = clean(req.body?.language, 10) || 'en-IN';
    if (!/^\+[1-9]\d{7,14}$/.test(to)) return res.status(400).json({ error: 'Enter the customer number in international format, e.g. +919876543210.' });
    if (!consent) return res.status(400).json({ error: 'Confirm that this contact has consented to receive a call.' });
    const call = { id: crypto.randomUUID(), to, purpose, language, status: 'queued', direction: 'outbound', createdAt: now(), updatedAt: now(), transcript: [], webhookToken: crypto.randomBytes(24).toString('hex') };
    calls.unshift(call); persist();
    const base = process.env.PUBLIC_BASE_URL.replace(/\/$/, '');
    const callback = `${base}/voice/twilio/${call.id}?token=${call.webhookToken}`;
    try {
      const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
      const form = new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER, Url: callback, Method: 'POST', StatusCallback: `${callback}&event=status`, StatusCallbackMethod: 'POST' });
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Calls.json`, { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form, signal: AbortSignal.timeout(20000) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.message || `Twilio call request failed (${r.status}).`);
      update(call.id, { status: data.status || 'queued', providerCallSid: data.sid });
      res.status(201).json({ call: { ...calls[0], webhookToken: undefined } });
    } catch (e) { update(call.id, { status: 'failed', error: e.message }); res.status(502).json({ error: e.message || 'Could not start the phone call.' }); }
  });

  app.post('/api/voice/calls/:id/hangup', async (req, res) => {
    const call = calls.find(c => c.id === req.params.id);
    if (!call) return res.status(404).json({ error: 'Call not found.' });
    if (!call.providerCallSid || !process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN) return res.status(409).json({ error: 'This call cannot be stopped through the configured provider.' });
    const auth = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const form = new URLSearchParams({ Status: 'completed' });
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Calls/${call.providerCallSid}.json`, { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form });
    if (!r.ok) return res.status(502).json({ error: 'The telephony provider could not end this call.' });
    update(call.id, { status: 'completed', endedAt: now() });
    res.json({ ok: true });
  });

  // Twilio callbacks are protected by an unguessable per-call token; no browser/JWT token is exposed to the carrier.
  app.post('/voice/twilio/:id', express.urlencoded({ extended: false, limit: '32kb' }), async (req, res) => {
    const call = calls.find(c => c.id === req.params.id);
    if (!call || !req.query.token || req.query.token !== call.webhookToken) return res.status(403).send('Forbidden');
    if (req.query.event === 'status') {
      const status = clean(req.body?.CallStatus, 40) || call.status;
      update(call.id, { status, ...(status === 'completed' || status === 'failed' || status === 'busy' || status === 'no-answer' ? { endedAt: now() } : {}) });
      return res.type('text/xml').send('<Response/>');
    }
    const speech = clean(req.body?.SpeechResult, 1200);
    const gatherUrl = `${process.env.PUBLIC_BASE_URL.replace(/\/$/, '')}/voice/twilio/${call.id}?token=${call.webhookToken}`;
    if (!speech) {
      const first = call.language === 'mr-IN'
        ? 'नमस्कार, मी ShrikantAI चा AI सहाय्यक बोलत आहे. हा AI द्वारे केलेला कॉल आहे. आत्ता बोलण्यासाठी योग्य वेळ आहे का?'
        : call.language === 'hi-IN'
          ? 'नमस्ते, मैं ShrikantAI का AI सहायक बोल रहा हूँ। यह AI द्वारा किया गया कॉल है। क्या अभी बात करने का सही समय है?'
          : 'Hello, this is the ShrikantAI AI assistant. This is an AI-generated call. Is this a good time to speak?';
      return res.type('text/xml').send(`<Response><Gather input="speech" action="${xml(gatherUrl)}" method="POST" speechTimeout="auto" language="${call.language === 'mr-IN' ? 'mr-IN' : call.language === 'hi-IN' ? 'hi-IN' : 'en-IN'}" timeout="6"><Say>${xml(first)}</Say></Gather><Say>Thank you. We will not continue this call now. Goodbye.</Say><Hangup/></Response>`);
    }
    const history = call.transcript || [];
    const reply = await agentReply(speech, history, `You are an AI phone assistant calling on behalf of ShrikantAI Innovations Pune. Clearly identify yourself as an AI assistant if asked. The call purpose is: ${call.purpose}. Do not mislead the recipient, do not pressure them, and immediately respect requests to stop calling. Keep replies short for a phone call.`);
    history.push({ role: 'user', text: speech, at: now() });
    history.push({ role: 'assistant', text: reply, at: now() });
    update(call.id, { transcript: history.slice(-40), lastTranscript: speech });
    if (/\b(stop calling|do not call|don't call|not interested|goodbye|bye)\b/i.test(speech)) {
      return res.type('text/xml').send(`<Response><Say>${xml(reply)}</Say><Hangup/></Response>`);
    }
    return res.type('text/xml').send(`<Response><Gather input="speech" action="${xml(gatherUrl)}" method="POST" speechTimeout="auto" language="${call.language === 'mr-IN' ? 'mr-IN' : call.language === 'hi-IN' ? 'hi-IN' : 'en-IN'}" timeout="6"><Say>${xml(reply)}</Say></Gather><Say>Thank you for your time. Goodbye.</Say><Hangup/></Response>`);
  });
}

function expressRawAudio() {
  // express.json skips audio/*; this parser reads only the raw microphone upload.
  return (req, res, next) => {
    let size = 0; const chunks = [];
    req.on('data', chunk => { size += chunk.length; if (size <= 8 * 1024 * 1024) chunks.push(chunk); });
    req.on('end', () => { if (size > 8 * 1024 * 1024) return res.status(413).json({ error: 'Audio exceeds 8 MB.' }); req.body = Buffer.concat(chunks); next(); });
    req.on('error', () => res.status(400).json({ error: 'Audio upload failed.' }));
  };
}
