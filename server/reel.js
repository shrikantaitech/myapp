// Premium 1080x1920 vertical Reel creative engine & sequential FFmpeg renderer.
// Preserves Sarvam TTS voice-over, Marathi/Hindi/English Devanagari rendering, and low-RAM queue execution.
import { execFile } from 'child_process';
import { promisify } from 'util';
import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Resvg } from '@resvg/resvg-js';
import * as fontkitNs from 'fontkit';
const fontkit = fontkitNs.default || fontkitNs;

const run = promisify(execFile);
const require = createRequire(import.meta.url);
let ffmpeg;
try { ffmpeg = require('ffmpeg-static') || process.env.FFMPEG_BINARY || 'ffmpeg'; }
catch { ffmpeg = process.env.FFMPEG_BINARY || 'ffmpeg'; }

const fontDir = path.join(path.dirname(new URL(import.meta.url).pathname), 'fonts');
const CACHE_DIR = path.join(os.tmpdir(), 'shrikantai-reel-cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

const QUERIES = [
  'AI automation for small business India',
  'WhatsApp Business automation India',
  'AI voice agents for business India',
  'business lead generation automation India'
];

export const CREATIVE_STYLES = {
  clinic_authority: {
    id: 'clinic_authority',
    label: 'Clinic Authority',
    description: 'Clean clinical ivory & medical teal editorial layouts with appointment schedules',
    bgTop: '#F8FAFC',
    bgBottom: '#EBF4F6',
    surface: '#FFFFFF',
    surfaceAlt: '#F0F9FA',
    ink: '#0F172A',
    muted: '#475569',
    accent: '#0D9488',
    accentDark: '#0F766E',
    highlightBg: '#CCFBF1',
    border: '#CBD5E1',
    darkBand: '#0F172A',
    darkText: '#F8FAFC'
  },
  whatsapp_live: {
    id: 'whatsapp_live',
    label: 'WhatsApp Live Flow',
    description: 'Interactive smartphone messaging threads showing instant enquiry replies',
    bgTop: '#0B141A',
    bgBottom: '#13232C',
    surface: '#FFFFFF',
    surfaceAlt: '#EFEAE2',
    ink: '#111B21',
    muted: '#54656F',
    accent: '#16A34A',
    accentDark: '#15803D',
    highlightBg: '#D9FDD3',
    border: '#D1D7DB',
    darkBand: '#075E54',
    darkText: '#FFFFFF'
  },
  missed_call_rescue: {
    id: 'missed_call_rescue',
    label: 'Missed-Call Rescue',
    description: 'High-contrast lock-screen alerts & instant callback automation cards',
    bgTop: '#090D16',
    bgBottom: '#171E2E',
    surface: '#111827',
    surfaceAlt: '#1F2937',
    ink: '#F9FAFB',
    muted: '#9CA3AF',
    accent: '#F97316',
    accentDark: '#C2410C',
    highlightBg: '#7C2D12',
    border: '#334155',
    darkBand: '#B91C1C',
    darkText: '#FFFFFF'
  },
  crm_pipeline: {
    id: 'crm_pipeline',
    label: 'CRM Pipeline Board',
    description: 'Enterprise slate & cobalt SaaS dashboard demonstrating lead-to-booking stages',
    bgTop: '#EEF2FF',
    bgBottom: '#E0E7FF',
    surface: '#FFFFFF',
    surfaceAlt: '#F8FAFC',
    ink: '#0A1A4F',
    muted: '#475569',
    accent: '#1248D6',
    accentDark: '#0C38AB',
    highlightBg: '#DBEAFE',
    border: '#CBD5E1',
    darkBand: '#0A1A4F',
    darkText: '#FFFFFF'
  },
  executive_kinetic: {
    id: 'executive_kinetic',
    label: 'Executive Editorial',
    description: 'Swiss architectural navy & amber commercial frame with side-by-side comparison',
    bgTop: '#0A1A4F',
    bgBottom: '#0F256E',
    surface: '#FFFFFF',
    surfaceAlt: '#F1F5F9',
    ink: '#0A1A4F',
    muted: '#475569',
    accent: '#D97706',
    accentDark: '#B45309',
    highlightBg: '#FEF3C7',
    border: '#CBD5E1',
    darkBand: '#061136',
    darkText: '#FFFFFF'
  }
};

const jobs = new Map();
// Output size. Default 1080x1920. On a Render FREE instance (0.1 CPU) set REEL_WIDTH=720 for ~2x faster renders.
const OUT_W = Number(process.env.REEL_WIDTH) === 720 ? 720 : 1080;
const OUT_H = OUT_W === 720 ? 1280 : 1920;
const renderQueue = [];
let workerBusy = false;

export function getRenderJob(id) {
  return jobs.get(id) || null;
}

export function listRenderJobs() {
  return [...jobs.values()].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).slice(0, 40);
}

export async function trendingHeadlines() {
  const lists = await Promise.all(QUERIES.map(async q => {
    try {
      const res = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:7d`)}&hl=en-IN&gl=IN&ceid=IN:en`, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return [];
      return [...(await res.text()).matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)]
        .slice(0, 4)
        .map(m => m[1].replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').slice(0, 160));
    } catch { return []; }
  }));
  return lists.flat();
}

const xmlEsc = s => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// --- Correct Devanagari/Latin text shaping ------------------------------------------------
// resvg's built-in <text> layout (rustybuzz) mis-shapes Devanagari: matras and conjuncts get
// dropped or duplicated (e.g. "हाताने" -> "हत्तमे"), independent of font-family/fontDirs setup.
// Fix: shape text ourselves with fontkit (full Indic shaping engine, pure JS, no native build —
// safe on a Render free Node instance) and bake the already-shaped glyphs into SVG <path>
// elements. resvg only has to composite paths/shapes, which it does correctly.
const DEVA_SCRIPT_RE = code => (code >= 0x0900 && code <= 0x097F) || (code >= 0xA8E0 && code <= 0xA8FF) || (code >= 0x1CD0 && code <= 0x1CFF);
const LETTER_OR_MARK_RE = /[\p{L}\p{M}]/u;

function classifyChar(ch, prevScript) {
  const code = ch.codePointAt(0);
  if (DEVA_SCRIPT_RE(code)) return 'deva';
  if (LETTER_OR_MARK_RE.test(ch)) return 'latin';
  // Neutral characters (spaces, digits, punctuation) stay attached to whatever script run
  // they're adjacent to, so a run never gets split in the middle of a word.
  return prevScript || 'latin';
}

function splitScriptRuns(text) {
  const runs = [];
  let current = '';
  let currentScript = null;
  for (const ch of text) {
    const script = classifyChar(ch, currentScript);
    if (currentScript === null || script === currentScript) {
      current += ch;
    } else {
      runs.push({ text: current, script: currentScript });
      current = ch;
    }
    currentScript = script;
  }
  if (current) runs.push({ text: current, script: currentScript });
  return runs;
}

const SHAPING_FONT_FILES = {
  deva: { regular: 'NotoSansDevanagari-Regular.ttf', bold: 'NotoSansDevanagari-Bold.ttf' },
  latin: { regular: 'DejaVuSans.ttf', bold: 'DejaVuSans-Bold.ttf' }
};
const shapingFontCache = new Map();
function getShapingFont(script, bold) {
  const key = `${script}:${bold ? 'bold' : 'regular'}`;
  let font = shapingFontCache.get(key);
  if (!font) {
    const file = SHAPING_FONT_FILES[script][bold ? 'bold' : 'regular'];
    font = fontkit.openSync(path.join(fontDir, file));
    shapingFontCache.set(key, font);
  }
  return font;
}

// Shapes `text` and returns an SVG fragment of positioned <path> glyphs plus its total width,
// both anchored at the group's local (0, 0) baseline origin.
function shapeToGlyphPaths(text, fontSize, bold) {
  let penX = 0;
  let body = '';
  for (const run of splitScriptRuns(String(text ?? ''))) {
    if (!run.text) continue;
    const font = getShapingFont(run.script, bold);
    const glyphRun = font.layout(run.text);
    const scale = fontSize / font.unitsPerEm;
    for (let i = 0; i < glyphRun.glyphs.length; i++) {
      const glyph = glyphRun.glyphs[i];
      const pos = glyphRun.positions[i];
      const d = glyph.path && glyph.path.toSVG();
      if (d) {
        const gx = penX + pos.xOffset * scale;
        const gy = -pos.yOffset * scale;
        body += `<path transform="translate(${gx.toFixed(2)},${gy.toFixed(2)}) scale(${scale.toFixed(6)},${(-scale).toFixed(6)})" d="${d}"/>`;
      }
      penX += pos.xAdvance * scale;
    }
  }
  return { body, width: penX };
}

// Drop-in replacement for an SVG <text> element that may contain Devanagari.
function shapedText(x, y, text, { fontSize, fill, weight = '400', anchor = 'start' } = {}) {
  const bold = Number(weight) >= 600;
  const { body, width } = shapeToGlyphPaths(text, fontSize, bold);
  let tx = x;
  if (anchor === 'middle') tx = x - width / 2;
  else if (anchor === 'end') tx = x - width;
  return `<g transform="translate(${tx.toFixed(2)},${y.toFixed(2)})" fill="${fill}">${body}</g>`;
}
// --------------------------------------------------------------------------------------------

const cleanAss = s => String(s ?? '').replace(/[{}\\]/g, '').replace(/\r?\n/g, ' ').trim();
const clock = sec => `0:${String(Math.floor(sec / 60)).padStart(2, '0')}:${(sec % 60).toFixed(2).padStart(5, '0')}`;

const wavDuration = buffer => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) return 0;
  if (buffer.subarray(0, 4).toString() !== 'RIFF' || buffer.subarray(8, 12).toString() !== 'WAVE') return 0;
  const sampleRate = buffer.readUInt32LE(24);
  const channels = buffer.readUInt16LE(22);
  const bits = buffer.readUInt16LE(34);
  const dataAt = buffer.indexOf('data');
  if (!sampleRate || !channels || !bits || dataAt < 0 || dataAt + 8 > buffer.length) return 0;
  const bytes = Math.min(buffer.readUInt32LE(dataAt + 4), buffer.length - dataAt - 8);
  return bytes / (sampleRate * channels * (bits / 8));
};

// Build a clean mono 24 kHz WAV track (gentle soft pulse at scene transitions, never harsh) when Sarvam TTS is unavailable.
function buildFallbackWav(totalSeconds = 24) {
  const sampleRate = 24000;
  const numSamples = Math.max(sampleRate * 4, Math.round(totalSeconds * sampleRate));
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  // Subtle ultra-low-gain ambient bed so mobile browsers treat audio stream as valid stereo/mono track.
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t / 0.6) * Math.min(1, Math.max(0, (totalSeconds - t) / 0.8));
    const sample = Math.round(Math.sin(2 * Math.PI * 220 * t) * 85 * env);
    buf.writeInt16LE(sample, 44 + i * 2);
  }
  return buf;
}

export async function speak(script, settings = {}) {
  const text = String(script || '').trim().slice(0, 2500);
  if (!text) throw new Error('Add a voice-over script before rendering this Reel.');
  if (!process.env.SARVAM_API_KEY) {
    return null;
  }
  const normalized = typeof settings === 'string' ? { styleNote: settings } : (settings || {});
  const language = ['mr-IN', 'hi-IN', 'en-IN'].includes(normalized.languageCode) ? normalized.languageCode : 'mr-IN';
  const speaker = String(normalized.speaker || process.env.SARVAM_SPEAKER || 'shubh_enhi_ads').slice(0, 80);
  const pace = Math.min(1.35, Math.max(0.85, Number(normalized.pace) || 1.08));
  const payload = {
    text,
    language_code: language,
    model: process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash',
    speaker,
    pace,
    pitch: Number.isFinite(Number(normalized.pitch)) ? Math.min(0.5, Math.max(-0.5, Number(normalized.pitch))) : 0,
    loudness: 1.2,
    temperature: Math.min(1, Math.max(0.01, Number(normalized.temperature) || 0.78)),
    speech_sample_rate: 24000,
    output_audio_codec: 'wav',
    enable_preprocessing: true
  };
  const res = await fetch('https://api.sarvam.ai/text-to-speech', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'api-subscription-key': process.env.SARVAM_API_KEY },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(90000)
  });
  const data = await res.json().catch(() => ({}));
  const encoded = data.audios?.[0];
  if (!res.ok || !encoded) {
    throw new Error(data.error?.message || data.message || `Sarvam TTS failed (HTTP ${res.status}).`);
  }
  return Buffer.from(encoded, 'base64');
}

function wrapLines(text, maxChars = 24, maxLines = 4) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if ((cur ? `${cur} ${w}` : w).length <= maxChars) {
      cur = cur ? `${cur} ${w}` : w;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines.length ? lines : ['ShrikantAI Growth OS'];
}

function renderTextLines(lines, x, yStart, lineHeight, fontSize, fill, weight = '700', anchor = 'start', maxLines = 4) {
  return lines.slice(0, maxLines).map((line, idx) =>
    shapedText(x, yStart + idx * lineHeight, line, { fontSize, fill, weight, anchor })
  ).join('');
}

function pickPalette(styleId) {
  return CREATIVE_STYLES[styleId] || CREATIVE_STYLES.executive_kinetic;
}

function inferIndustryVisualCue(industry = '', sceneType = '') {
  const lower = `${industry} ${sceneType}`.toLowerCase();
  if (/dental|dentist|orthodont/.test(lower)) {
    return { entity: 'SmileCare Dental Clinic', role: 'Front Desk · Pune', msgIn: 'Is Dr. available tomorrow at 5 PM for scaling?', msgOut: 'Yes! Confirmed for 5:00 PM tomorrow. Reminder sent.', metricLabel: 'Appointments Confirmed', slotA: '10:30 AM · Root Canal', slotB: '05:00 PM · Consultation' };
  }
  if (/derma|skin|clinic|health|hospital|doctor/.test(lower)) {
    return { entity: 'Skin & Clinic Care Pune', role: 'Patient Reception', msgIn: 'Hi, do you have weekend skin consultation slots?', msgOut: 'Slots open Sat 11 AM & 4 PM. Tap 1 to confirm.', metricLabel: 'Patient Enquiries Handled', slotA: '11:00 AM · New Consult', slotB: '04:00 PM · Follow-up' };
  }
  if (/real estate|property|builder/.test(lower)) {
    return { entity: 'Pune Property Desk', role: 'Site Visit Coordinator', msgIn: 'Are 2 BHK floor plans & pricing available?', msgOut: 'Shared brochure + booked Sunday 11 AM site visit.', metricLabel: 'Site Visits Scheduled', slotA: '11:00 AM · Site Visit', slotB: '03:30 PM · Call Back' };
  }
  if (/laundry|dry clean/.test(lower)) {
    return { entity: 'FreshPress Laundry Pune', role: 'Order Status Desk', msgIn: 'Are my dry-clean clothes ready for pickup?', msgOut: 'Order #412 is ready! Pickup slot booked for 6 PM.', metricLabel: 'Zero Status Calls', slotA: 'Order #412 · Ready', slotB: '06:00 PM · Delivery' };
  }
  return { entity: 'ShrikantAI Growth Desk', role: 'AI Lead Reception · Pune', msgIn: 'Can we see a quick demo for our enquiry workflow?', msgOut: 'Shared 30-min audit slots. Booked for Tomorrow 4 PM.', metricLabel: 'Enquiries Qualified', slotA: '11:30 AM · Discovery', slotB: '04:00 PM · Live Demo' };
}

function buildSceneGraphic(scene, index, totalScenes, palette, industry, cta) {
  const type = scene.sceneType || (index === 0 ? 'cinematic_opening' : index === totalScenes - 1 ? 'cta_ending' : index === 1 ? 'problem_demo' : index === 2 ? 'split_comparison' : index === 3 ? 'product_ui_demo' : 'infographic_workflow');
  const cue = inferIndustryVisualCue(industry, type);
  const darkBg = palette.id === 'whatsapp_live' || palette.id === 'missed_call_rescue' || palette.id === 'executive_kinetic';
  const cardBg = palette.surface;
  const cardBorder = palette.border;
  const primaryText = darkBg && palette.id === 'missed_call_rescue' ? '#F9FAFB' : '#0F172A';
  const subText = darkBg && palette.id === 'missed_call_rescue' ? '#94A3B8' : '#475569';

  // Build crisp commercial product/domain visual modules inside y: 690..1460
  if (type === 'problem_demo' || palette.id === 'missed_call_rescue' && index <= 1) {
    return `
      <rect x="84" y="700" width="912" height="690" rx="28" fill="#111827" stroke="#334155" stroke-width="2"/>
      <rect x="116" y="736" width="848" height="72" rx="14" fill="#1E293B"/>
      <text x="148" y="782" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="26" font-weight="700" fill="#F87171">MISSED ENQUIRY LOG · AFTER HOURS</text>
      <text x="932" y="782" text-anchor="end" font-family="DejaVu Sans" font-size="24" font-weight="700" fill="#94A3B8">19:45 IST</text>

      <rect x="116" y="838" width="848" height="144" rx="18" fill="#1F2937" stroke="#EF4444" stroke-width="2"/>
      <rect x="142" y="868" width="84" height="84" rx="18" fill="#7F1D1D"/>
      <text x="184" y="922" text-anchor="middle" font-family="DejaVu Sans" font-size="36" font-weight="800" fill="#FCA5A5">!</text>
      <text x="252" y="896" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="32" font-weight="700" fill="#FFFFFF">Missed Call — New Prospect</text>
      <text x="252" y="942" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="25" fill="#CBD5E1">No instant callback or WhatsApp reply sent</text>

      <rect x="116" y="1008" width="848" height="144" rx="18" fill="#1F2937" stroke="#475569" stroke-width="1.5"/>
      <rect x="142" y="1038" width="84" height="84" rx="18" fill="#78350F"/>
      <text x="184" y="1092" text-anchor="middle" font-family="DejaVu Sans" font-size="32" font-weight="800" fill="#FCD34D">?</text>
      <text x="252" y="1066" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="32" font-weight="700" fill="#FFFFFF">WhatsApp Message Unread (4 hrs)</text>
      <text x="252" y="1112" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="25" fill="#CBD5E1">Buyer moves on to next local provider</text>

      <rect x="116" y="1182" width="848" height="164" rx="18" fill="#0F172A" stroke="#334155" stroke-width="1.5"/>
      <text x="148" y="1236" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="26" font-weight="700" fill="#F59E0B">RESULT WITHOUT AUTOMATION</text>
      <text x="148" y="1284" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="30" font-weight="700" fill="#F8FAFC">Ad spend wasted · Enquiries go cold</text>
      <text x="148" y="1324" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="24" fill="#94A3B8">Every unanswered message is a lost conversation</text>
    `;
  }

  if (type === 'product_ui_demo' || palette.id === 'whatsapp_live') {
    const inLines = wrapLines(cue.msgIn, 34, 2);
    const outLines = wrapLines(cue.msgOut, 34, 2);
    return `
      <rect x="114" y="688" width="852" height="712" rx="34" fill="#FFFFFF" stroke="${cardBorder}" stroke-width="2"/>
      <rect x="114" y="688" width="852" height="106" rx="34" fill="${palette.id === 'whatsapp_live' ? '#075E54' : palette.darkBand}"/>
      <rect x="114" y="758" width="852" height="36" fill="${palette.id === 'whatsapp_live' ? '#075E54' : palette.darkBand}"/>
      <rect x="150" y="714" width="54" height="54" rx="16" fill="#22C55E"/>
      <text x="177" y="751" text-anchor="middle" font-family="DejaVu Sans" font-size="28" font-weight="800" fill="#FFFFFF">S</text>
      ${shapedText(224, 739, cue.entity, { fontSize: 30, fill: '#FFFFFF', weight: '700' })}
      ${shapedText(224, 772, `${cue.role} · Instant Reply Active`, { fontSize: 22, fill: '#D1FAE5' })}

      <rect x="148" y="832" width="660" height="132" rx="22" fill="#F1F5F9" stroke="#E2E8F0" stroke-width="1.5"/>
      <text x="176" y="868" font-family="DejaVu Sans" font-size="21" font-weight="700" fill="#64748B">NEW ENQUIRY · SAMPLE FLOW</text>
      ${renderTextLines(inLines, 176, 908, 34, 27, '#0F172A', '600')}

      <rect x="256" y="994" width="676" height="148" rx="22" fill="#DCFCE7" stroke="#86EFAC" stroke-width="1.5"/>
      <text x="284" y="1032" font-family="DejaVu Sans" font-size="21" font-weight="700" fill="#15803D">SHRIKANTAI WHATSAPP AGENT · 4 SEC</text>
      ${renderTextLines(outLines, 284, 1074, 34, 27, '#052E16', '700')}

      <rect x="148" y="1174" width="784" height="184" rx="20" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/>
      <text x="178" y="1216" font-family="DejaVu Sans" font-size="22" font-weight="700" fill="${palette.accentDark}">SYNCED TO CRM CALENDAR</text>
      <rect x="178" y="1238" width="346" height="90" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5"/>
      <text x="200" y="1276" font-family="DejaVu Sans" font-size="23" font-weight="700" fill="#0F172A">${xmlEsc(cue.slotA)}</text>
      <text x="200" y="1308" font-family="DejaVu Sans" font-size="20" fill="#16A34A">Auto-confirmed</text>
      <rect x="546" y="1238" width="356" height="90" rx="14" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1.5"/>
      <text x="568" y="1276" font-family="DejaVu Sans" font-size="23" font-weight="700" fill="#0F172A">${xmlEsc(cue.slotB)}</text>
      <text x="568" y="1308" font-family="DejaVu Sans" font-size="20" fill="${palette.accentDark}">Reminder queued</text>
    `;
  }

  if (type === 'split_comparison') {
    return `
      <rect x="84" y="698" width="440" height="690" rx="24" fill="#FEF2F2" stroke="#FECACA" stroke-width="2"/>
      <rect x="84" y="698" width="440" height="76" rx="24" fill="#991B1B"/>
      <rect x="84" y="742" width="440" height="32" fill="#991B1B"/>
      <text x="304" y="747" text-anchor="middle" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="800" fill="#FFFFFF">MANUAL PROCESS</text>
      <text x="120" y="838" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="700" fill="#7F1D1D">01 · Delayed replies</text>
      <text x="120" y="878" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="23" fill="#991B1B">Prospect waits hours</text>
      <line x1="120" y1="920" x2="488" y2="920" stroke="#FECACA" stroke-width="2"/>
      <text x="120" y="980" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="700" fill="#7F1D1D">02 · Scattered notes</text>
      <text x="120" y="1020" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="23" fill="#991B1B">Calls &amp; DMs unlogged</text>
      <line x1="120" y1="1062" x2="488" y2="1062" stroke="#FECACA" stroke-width="2"/>
      <text x="120" y="1122" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="700" fill="#7F1D1D">03 · Zero follow-up</text>
      <text x="120" y="1162" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="23" fill="#991B1B">Warm leads forgotten</text>
      <rect x="116" y="1226" width="376" height="122" rx="16" fill="#FFFFFF" stroke="#FCA5A5" stroke-width="1.5"/>
      <text x="304" y="1282" text-anchor="middle" font-family="DejaVu Sans" font-size="26" font-weight="800" fill="#B91C1C">LEAKY FUNNEL</text>
      <text x="304" y="1318" text-anchor="middle" font-family="DejaVu Sans" font-size="22" fill="#7F1D1D">Missed revenue opportunities</text>

      <rect x="556" y="698" width="440" height="690" rx="24" fill="#ECFDF5" stroke="#A7F3D0" stroke-width="2"/>
      <rect x="556" y="698" width="440" height="76" rx="24" fill="#065F46"/>
      <rect x="556" y="742" width="440" height="32" fill="#065F46"/>
      <text x="776" y="747" text-anchor="middle" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="800" fill="#FFFFFF">AI GROWTH SYSTEM</text>
      <text x="592" y="838" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="700" fill="#064E3B">01 · Instant response</text>
      <text x="592" y="878" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="23" fill="#047857">24/7 WhatsApp &amp; Voice AI</text>
      <line x1="592" y1="920" x2="960" y2="920" stroke="#A7F3D0" stroke-width="2"/>
      <text x="592" y="980" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="700" fill="#064E3B">02 · Unified CRM</text>
      <text x="592" y="1020" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="23" fill="#047857">Every lead scored &amp; tagged</text>
      <line x1="592" y1="1062" x2="960" y2="1062" stroke="#A7F3D0" stroke-width="2"/>
      <text x="592" y="1122" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="28" font-weight="700" fill="#064E3B">03 · Guided booking</text>
      <text x="592" y="1162" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="23" fill="#047857">Auto-reminders &amp; demos</text>
      <rect x="588" y="1226" width="376" height="122" rx="16" fill="#FFFFFF" stroke="#6EE7B7" stroke-width="1.5"/>
      <text x="776" y="1282" text-anchor="middle" font-family="DejaVu Sans" font-size="26" font-weight="800" fill="#047857">CONSISTENT FLOW</text>
      <text x="776" y="1318" text-anchor="middle" font-family="DejaVu Sans" font-size="22" fill="#065F46">Trackable enquiries &amp; ROI</text>
    `;
  }

  if (type === 'infographic_workflow' || palette.id === 'crm_pipeline') {
    const steps = [
      { n: '01', title: 'Instagram Reel / Call Enquiry', sub: 'High-intent buyer triggers DM keyword or call' },
      { n: '02', title: 'WhatsApp & Voice Qualification', sub: 'Captures industry, requirement & preferred slot' },
      { n: '03', title: 'CRM & Demo Attribution', sub: 'Logs source Reel, schedules demo & reminders' }
    ];
    return `
      <rect x="84" y="698" width="912" height="690" rx="28" fill="${cardBg}" stroke="${cardBorder}" stroke-width="2"/>
      <rect x="116" y="732" width="848" height="66" rx="14" fill="${palette.highlightBg}"/>
      <text x="144" y="774" font-family="DejaVu Sans" font-size="24" font-weight="800" fill="${palette.accentDark}">CUSTOMER ACQUISITION WORKFLOW · SHRIKANTAI</text>
      ${steps.map((st, idx) => {
        const top = 826 + idx * 178;
        return `
          <rect x="116" y="${top}" width="848" height="142" rx="20" fill="${palette.surfaceAlt}" stroke="${cardBorder}" stroke-width="1.5"/>
          <rect x="142" y="${top + 31}" width="80" height="80" rx="18" fill="${palette.accent}"/>
          <text x="182" y="${top + 82}" text-anchor="middle" font-family="DejaVu Sans" font-size="30" font-weight="800" fill="#FFFFFF">${st.n}</text>
          ${shapedText(248, top + 64, st.title, { fontSize: 30, fill: primaryText, weight: '700' })}
          ${shapedText(248, top + 106, st.sub, { fontSize: 24, fill: subText })}
        `;
      }).join('')}
    `;
  }

  if (type === 'cta_ending') {
    const keyword = String(cta || 'DM GROWTH').trim().slice(0, 28);
    return `
      <rect x="84" y="704" width="912" height="682" rx="30" fill="${palette.darkBand}"/>
      <rect x="122" y="746" width="836" height="598" rx="22" fill="${palette.surface}" stroke="${palette.accent}" stroke-width="3"/>
      <text x="540" y="838" text-anchor="middle" font-family="DejaVu Sans" font-size="25" font-weight="800" fill="${palette.accentDark}">NEXT PRACTICAL STEP FOR YOUR BUSINESS</text>
      <text x="540" y="914" text-anchor="middle" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="44" font-weight="800" fill="#0F172A">Book Your Enquiry Audit</text>
      ${shapedText(540, 968, `Tailored workflow map for ${cue.entity}`, { fontSize: 27, fill: '#475569', anchor: 'middle' })}

      <rect x="190" y="1028" width="700" height="126" rx="22" fill="${palette.accent}"/>
      ${shapedText(540, 1104, keyword.toUpperCase(), { fontSize: 44, fill: '#FFFFFF', weight: '800', anchor: 'middle' })}

      <text x="540" y="1218" text-anchor="middle" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="25" font-weight="700" fill="#0F172A">ShrikantAI Innovations · Pune, India</text>
      <text x="540" y="1260" text-anchor="middle" font-family="DejaVu Sans" font-size="22" fill="#64748B">AI Automation · WhatsApp Agents · Voice AI · CRM</text>
    `;
  }

  // Default: cinematic_opening or social_proof
  const visualLines = wrapLines(scene.visual || `${cue.entity} automation showcase`, 36, 3);
  return `
    <rect x="84" y="698" width="912" height="690" rx="28" fill="${cardBg}" stroke="${cardBorder}" stroke-width="2"/>
    <rect x="118" y="736" width="844" height="250" rx="20" fill="${palette.darkBand}"/>
    <text x="152" y="788" font-family="DejaVu Sans" font-size="22" font-weight="700" fill="#93C5FD">SCENE DIRECTION · ${xmlEsc(cue.entity.toUpperCase())}</text>
    ${renderTextLines(visualLines, 152, 846, 42, 31, '#FFFFFF', '700')}

    <rect x="118" y="1018" width="406" height="164" rx="20" fill="${palette.surfaceAlt}" stroke="${cardBorder}" stroke-width="1.5"/>
    <text x="148" y="1064" font-family="DejaVu Sans" font-size="21" font-weight="700" fill="${subText}">FOCUS AREA</text>
    ${shapedText(148, 1116, industry.slice(0, 22) || 'Clinic & SMBs', { fontSize: 30, fill: primaryText, weight: '800' })}
    <text x="148" y="1152" font-family="DejaVu Sans" font-size="21" fill="${palette.accentDark}">Zero missed enquiries</text>

    <rect x="556" y="1018" width="406" height="164" rx="20" fill="${palette.surfaceAlt}" stroke="${cardBorder}" stroke-width="1.5"/>
    <text x="586" y="1064" font-family="DejaVu Sans" font-size="21" font-weight="700" fill="${subText}">DEPLOYMENT HUB</text>
    <text x="586" y="1116" font-family="DejaVu Sans" font-size="30" font-weight="800" fill="${primaryText}">ShrikantAI Pune</text>
    <text x="586" y="1152" font-family="DejaVu Sans" font-size="21" fill="${palette.accentDark}">Custom AI Growth OS</text>

    <rect x="118" y="1210" width="844" height="142" rx="20" fill="${palette.highlightBg}"/>
    <text x="150" y="1264" font-family="DejaVu Sans" font-size="22" font-weight="800" fill="${palette.accentDark}">${xmlEsc(cue.metricLabel.toUpperCase())}</text>
    <text x="150" y="1314" font-family="DejaVu Sans, Noto Sans Devanagari" font-size="29" font-weight="700" fill="#0F172A">WhatsApp · Voice Calls · CRM Pipeline Connected</text>
  `;
}

export function renderSceneSvg(scene, index, totalScenes, options = {}) {
  const palette = pickPalette(options.creativeStyle);
  const headlineText = scene.onScreenText || scene.screen || 'ShrikantAI Growth OS';
  const subText = scene.subtitle || scene.voiceover || scene.voice || '';
  const headlineLines = wrapLines(headlineText, 21, 3);
  const subLines = wrapLines(subText, 38, 2);
  const stepLabel = `SCENE ${String(index + 1).padStart(2, '0')} / ${String(totalScenes).padStart(2, '0')}`;
  const tagLabel = String(scene.sceneType || 'story').replace(/_/g, ' ').toUpperCase();
  const ctaLabel = options.cta || 'DM GROWTH';
  const headerTextColor = palette.id === 'whatsapp_live' || palette.id === 'missed_call_rescue' || palette.id === 'executive_kinetic' ? '#F8FAFC' : '#0F172A';
  const headerMutedColor = palette.id === 'whatsapp_live' || palette.id === 'missed_call_rescue' || palette.id === 'executive_kinetic' ? '#CBD5E1' : '#475569';

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.bgTop}"/>
      <stop offset="100%" stop-color="${palette.bgBottom}"/>
    </linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#bgGrad)"/>
  <rect x="0" y="0" width="1080" height="14" fill="${palette.accent}"/>

  <!-- Top Editorial Brand Header -->
  <rect x="84" y="88" width="912" height="86" rx="18" fill="${palette.darkBand}"/>
  <rect x="108" y="108" width="46" height="46" rx="12" fill="${palette.accent}"/>
  <text x="131" y="140" text-anchor="middle" font-family="DejaVu Sans" font-size="27" font-weight="800" fill="#FFFFFF">S</text>
  <text x="172" y="129" font-family="DejaVu Sans" font-size="24" font-weight="800" fill="#FFFFFF">SHRIKANTAI INNOVATIONS · PUNE</text>
  <text x="172" y="156" font-family="DejaVu Sans" font-size="18" fill="#CBD5E1">${xmlEsc(palette.label.toUpperCase())} · ${xmlEsc(tagLabel)}</text>
  <text x="966" y="140" text-anchor="end" font-family="DejaVu Sans" font-size="22" font-weight="700" fill="#93C5FD">${xmlEsc(stepLabel)}</text>

  <!-- Primary Hook / On-Screen Headline -->
  <rect x="84" y="218" width="10" height="230" rx="5" fill="${palette.accent}"/>
  ${renderTextLines(headlineLines, 118, 290, 82, 66, headerTextColor, '800', 'start', 3)}
  ${renderTextLines(subLines, 118, 530, 42, 30, headerMutedColor, '500', 'start', 2)}

  <!-- Contextual Visual Demonstration Module -->
  ${buildSceneGraphic(scene, index, totalScenes, palette, options.industry || '', ctaLabel)}

  <!-- Bottom Action & Safe-Area Bar (keeps clear of IG right/bottom UI) -->
  <rect x="84" y="1438" width="912" height="128" rx="22" fill="${palette.surface}" stroke="${palette.border}" stroke-width="2"/>
  <text x="122" y="1492" font-family="DejaVu Sans" font-size="21" font-weight="700" fill="${palette.accentDark}">CONVERSION GOAL</text>
  ${shapedText(122, 1536, ctaLabel, { fontSize: 31, fill: '#0F172A', weight: '800' })}
  <rect x="692" y="1464" width="272" height="76" rx="16" fill="${palette.accent}"/>
  <text x="828" y="1512" text-anchor="middle" font-family="DejaVu Sans" font-size="26" font-weight="800" fill="#FFFFFF">AI GROWTH OS</text>
</svg>`;
}

function renderScenePng(svgString, outPngPath) {
  const resvg = new Resvg(svgString, {
    fitTo: { mode: 'width', value: OUT_W },
    font: {
      loadSystemFonts: false,
      fontDirs: [fontDir],
      defaultFontFamily: 'Noto Sans Devanagari'
    }
  });
  const rendered = resvg.render();
  const pngBuffer = rendered.asPng();
  fs.writeFileSync(outPngPath, pngBuffer);
  return outPngPath;
}


// --- Real human footage (Pexels) ------------------------------------------------------------
// Instead of drawing the same UI cards for every Reel, each scene gets a real stock clip of people
// (owner worried on phone, customer waiting, relieved receptionist...). Needs PEXELS_API_KEY.
const HUMAN_QUERIES = {
  cinematic_opening: ['shop owner worried looking at phone', 'receptionist busy answering phone', 'woman frustrated checking smartphone'],
  problem_demo: ['person waiting impatiently for reply phone', 'man annoyed staring at smartphone', 'customer waiting at counter'],
  split_comparison: ['small business owner stressed paperwork', 'customer walking away disappointed', 'tired owner working late night'],
  product_ui_demo: ['woman smiling reading phone message', 'happy customer booking appointment phone', 'relieved person looking at smartphone'],
  infographic_workflow: ['business owner relaxed with coffee laptop', 'small team smiling working together', 'clinic staff talking with patient'],
  social_proof: ['happy customers talking in shop', 'entrepreneur proud in own shop'],
  cta_ending: ['confident smiling business owner', 'entrepreneur looking at camera smiling']
};
const INDUSTRY_PREFIX = [
  [/dental|dentist|orthodont/i, 'dentist clinic'], [/derma|skin|clinic|doctor|hospital|health/i, 'clinic'],
  [/real estate|property|builder/i, 'real estate agent'], [/laundry|dry clean/i, 'laundry shop'],
  [/salon|spa|beauty/i, 'salon'], [/restaurant|cafe|food/i, 'restaurant owner'], [/gym|fitness/i, 'gym']
];

function footageQueriesFor(scene, idx, industry = '') {
  const pool = HUMAN_QUERIES[scene.sceneType] || HUMAN_QUERIES.cinematic_opening;
  const prefix = (INDUSTRY_PREFIX.find(([re]) => re.test(industry)) || [])[1] || '';
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return [scene.footageQuery, pick, prefix && `${prefix} owner ${pick.split(' ').slice(0, 2).join(' ')}`, 'person using smartphone']
    .filter(Boolean).map(q => String(q).slice(0, 80));
}

// Local library: drop any .mp4 clips into server/footage/ (or FOOTAGE_DIR). File names help matching, e.g. "worried-owner-phone.mp4".
const LOCAL_FOOTAGE_DIR = process.env.FOOTAGE_DIR || path.join(path.dirname(new URL(import.meta.url).pathname), 'footage');
const localClips = () => { try { return fs.readdirSync(LOCAL_FOOTAGE_DIR).filter(f => /\.(mp4|mov|m4v)$/i.test(f)).map(f => path.join(LOCAL_FOOTAGE_DIR, f)); } catch { return []; } };
const footageEnabled = () => Boolean(process.env.PEXELS_API_KEY || process.env.PIXABAY_API_KEY || process.env.UNSPLASH_ACCESS_KEY || localClips().length);

function pickLocalClip(queries, used) {
  const clips = localClips().filter(f => !used.has(f));
  if (!clips.length) return null;
  const words = queries.join(' ').toLowerCase().split(/\W+/).filter(w => w.length > 3);
  const scored = clips.map(f => ({ f, score: words.filter(w => path.basename(f).toLowerCase().includes(w)).length }));
  const best = Math.max(...scored.map(c => c.score));
  const pool = scored.filter(c => c.score === best);
  return pool[Math.floor(Math.random() * pool.length)].f;
}

async function downloadClip(link, dir, idx, ext = 'mp4') {
  const dl = await fetch(link, { signal: AbortSignal.timeout(60000) });
  if (!dl.ok) return null;
  const buf = Buffer.from(await dl.arrayBuffer());
  if (buf.length < (ext === 'jpg' ? 10000 : 50000) || buf.length > 40 * 1024 * 1024) return null;
  const out = path.join(dir, `footage-${idx}.${ext}`);
  fs.writeFileSync(out, buf);
  return out;
}

// Each provider returns [{ id, link }] candidates for a query.
async function searchPexels(q) {
  const res = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&orientation=portrait&size=medium&per_page=15`, {
    headers: { Authorization: process.env.PEXELS_API_KEY }, signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) return [];
  return ((await res.json()).videos || []).filter(v => v.duration >= 4).map(v => {
    const files = (v.video_files || []).filter(f => f.file_type === 'video/mp4' && f.height >= f.width && f.width >= 540).sort((a, b) => a.width - b.width);
    const file = files.find(f => f.width >= 720) || files.at(-1);
    return file ? { id: `px${v.id}`, link: file.link, text: String(v.url || '').replace(/[-/]/g, ' ') } : null;
  }).filter(Boolean);
}

// Pixabay has no portrait filter; landscape clips are centre-cropped to 9:16 by the render step.
async function searchPixabay(q) {
  const res = await fetch(`https://pixabay.com/api/videos/?key=${encodeURIComponent(process.env.PIXABAY_API_KEY)}&q=${encodeURIComponent(q)}&video_type=film&per_page=20&safesearch=true`, {
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) return [];
  return ((await res.json()).hits || []).filter(h => h.duration >= 4).map(h => {
    const v = h.videos?.medium?.url ? h.videos.medium : (h.videos?.large?.url ? h.videos.large : h.videos?.small);
    return v?.url ? { id: `pb${h.id}`, link: v.url, text: String(h.tags || '') } : null;
  }).filter(Boolean);
}

// Unsplash: real photos of people (not video). Rendered with a slow camera pan. Attribution/download ping per API terms.
async function searchUnsplash(q) {
  const key = process.env.UNSPLASH_ACCESS_KEY;
  const res = await fetch(`https://api.unsplash.com/search/photos?query=${encodeURIComponent(q)}&orientation=portrait&content_filter=high&per_page=15`, {
    headers: { Authorization: `Client-ID ${key}` }, signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) return [];
  return ((await res.json()).results || []).filter(r => r.urls?.regular).map(r => ({ id: `un${r.id}`, link: r.urls.regular, image: true, ping: r.links?.download_location,
    text: [r.alt_description, r.description, ...(r.tags || []).map(t => t.title)].filter(Boolean).join(' ') }));
}

const STOP = new Set(['with', 'and', 'the', 'for', 'looking', 'at', 'in', 'of', 'a', 'on', 'his', 'her']);
const PEOPLE_RE = /\b(man|men|woman|women|person|people|girl|boy|doctor|nurse|dentist|patient|customer|owner|team|staff|receptionist|child|group|couple|businessman|businesswoman|entrepreneur|worker|colleague|smiling|portrait)\b/i;
const OBJECTS_ONLY_RE = /\b(logo|icon|illustration|vector|mockup|wallpaper|abstract|texture|3d render)\b/i;

// Relevance of a candidate to the query: matched words, +bonus for people. -1 = reject.
function relevance(query, c) {
  if (!c.text) return 0; // provider gave no description: cannot judge, keep neutral
  if (OBJECTS_ONLY_RE.test(c.text)) return -1;
  const words = String(query).toLowerCase().split(/\W+/).filter(w => w.length > 2 && !STOP.has(w));
  const text = c.text.toLowerCase();
  const hits = words.filter(w => text.includes(w.replace(/(ing|ed|s)$/, ''))).length;
  const people = PEOPLE_RE.test(c.text);
  if (!people) return -1;
  return hits + 1;
}

async function fetchFootage(queries, dir, idx, used) {
  const providers = [process.env.PEXELS_API_KEY && searchPexels, process.env.PIXABAY_API_KEY && searchPixabay, process.env.UNSPLASH_ACCESS_KEY && searchUnsplash].filter(Boolean);
  for (const q of queries) {
    for (const search of providers) {
      try {
        const options = (await search(q)).filter(c => !used.has(c.id))
          .map(c => ({ c, score: relevance(q, c) })).filter(x => x.score >= 0)
          .sort((a, b) => b.score - a.score);
        if (!options.length) continue;
        // Best-matching candidates only; a little randomness among the top 3 so reels still differ.
        const top = options.filter(x => x.score >= options[0].score - 1).slice(0, 3);
        const pick = top[Math.floor(Math.random() * top.length)].c;
        const out = await downloadClip(pick.link, dir, idx, pick.image ? 'jpg' : 'mp4');
        if (out) {
          used.add(pick.id);
          if (pick.ping) fetch(pick.ping, { headers: { Authorization: `Client-ID ${process.env.UNSPLASH_ACCESS_KEY}` } }).catch(() => {});
          return out;
        }
      } catch { /* try next provider/query */ }
    }
  }
  const local = pickLocalClip(queries, used);
  if (local) { used.add(local); return local; }
  return null;
}

// Transparent overlay on top of real footage: readable headline + scrims, last scene gets the DM keyword. No UI cards.
function renderHumanOverlaySvg(scene, index, total, { cta = 'DM GROWTH', backdrop = false } = {}) {
  const lines = wrapLines(scene.onScreenText || '', 20, 3);
  const last = index === total - 1;
  const keyword = String(cta).trim().slice(0, 28).toUpperCase();
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.62"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
    <linearGradient id="bot" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.78"/></linearGradient>
    <linearGradient id="bk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1b1b24"/><stop offset="1" stop-color="#0b0b10"/></linearGradient>
  </defs>
  ${backdrop ? '<rect width="1080" height="1920" fill="url(#bk)"/>' : ''}
  <rect x="0" y="0" width="1080" height="760" fill="url(#top)"/>
  <rect x="0" y="1100" width="1080" height="820" fill="url(#bot)"/>
  ${renderTextLines(lines, 70, 250, 84, 68, '#FFFFFF', '800', 'start', 3)}
  ${last ? `<rect x="190" y="1330" width="700" height="120" rx="60" fill="#FFFFFF"/>${shapedText(540, 1406, keyword, { fontSize: 46, fill: '#111111', weight: '800', anchor: 'middle' })}` : ''}
</svg>`;
}

const subtitlesAss = (scenes, times, cta = 'DM GROWTH') => {
  const end = clock(times.at(-1));
  return `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding
Style: Caption,Noto Sans Devanagari,46,&H00FFFFFF,&H0000FFFF,&H000F172A,&HA80B1420,-1,0,0,0,100,100,0,0,1,3,1,2,90,90,210,1
Style: CtaTag,DejaVu Sans,34,&H00FDE68A,&H0000FFFF,&H000F172A,&HA80B1420,-1,0,0,0,100,100,1,0,1,2,1,2,90,90,145,1

[Events]
Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text
${scenes.map((s, i) => `Dialogue: 1,${clock(times[i])},${clock(times[i + 1])},Caption,,0,0,0,,${cleanAss(s.voiceover || s.onScreenText || s)}`).join('\n')}
Dialogue: 2,${clock(Math.max(0, times.at(-1) - 3.5))},${end},CtaTag,,0,0,0,,${cleanAss(cta)}
`;
};

function computeContentHash(slides, voice, voiceSettings, scenesMeta, creativeStyle) {
  return crypto.createHash('sha256')
    .update(JSON.stringify({
      slides,
      voice,
      lang: voiceSettings?.languageCode || 'mr-IN',
      speaker: voiceSettings?.speaker || '',
      cta: voiceSettings?.cta || 'DM GROWTH',
      creativeStyle: creativeStyle || 'executive_kinetic',
      hasSarvam: Boolean(process.env.SARVAM_API_KEY),
      scenesMeta: (scenesMeta || []).map(s => ({
        t: s.sceneType,
        v: s.visual,
        d: s.durationSec,
        tr: s.transition,
        fq: s.footageQuery
      })),
      footage: footageEnabled()
    }))
    .digest('hex')
    .slice(0, 16);
}

const TRANSITION_MAP = {
  fade: 'fade',
  dissolve: 'dissolve',
  slideleft: 'slideleft',
  slideup: 'slideup',
  smoothleft: 'smoothleft',
  wipeleft: 'wipeleft'
};

async function executeRender(id, slides, voice, voiceSettings = {}, options = {}) {
  const normalizedScenes = Array.isArray(options.scenes) && options.scenes.length
    ? options.scenes.map((s, i) => ({
        onScreenText: s.onScreenText || slides[i] || `Scene ${i + 1}`,
        voiceover: s.voiceover || voice?.[i] || slides[i] || '',
        visual: s.visual || '',
        sceneType: s.sceneType || '',
        footageQuery: s.footageQuery || '',
        cameraMotion: s.cameraMotion || 'slow_zoom_in',
        transition: s.transition || (i % 2 ? 'smoothleft' : 'fade'),
        durationSec: Number(s.durationSec) || 0
      }))
    : slides.map((text, i) => ({
        onScreenText: String(text || `Scene ${i + 1}`),
        voiceover: String((Array.isArray(voice) && voice[i]) || text || ''),
        visual: '',
        sceneType: '',
        cameraMotion: 'slow_zoom_in',
        transition: i % 2 ? 'smoothleft' : 'fade',
        durationSec: 0
      }));

  const creativeStyle = options.creativeStyle || voiceSettings.creativeStyle || 'executive_kinetic';
  const hash = computeContentHash(
    normalizedScenes.map(s => s.onScreenText),
    normalizedScenes.map(s => s.voiceover),
    voiceSettings,
    normalizedScenes,
    creativeStyle
  );

  const cachedOut = path.join(CACHE_DIR, `reel-${id}-${hash}${OUT_W === 1080 ? '' : `-${OUT_W}`}.mp4`);
  const legacyOut = path.join(os.tmpdir(), `reel-${id}.mp4`);
  if (fs.existsSync(cachedOut)) {
    fs.copyFileSync(cachedOut, legacyOut);
    jobs.set(id, { id, status: 'completed', progress: 100, step: 'Loaded from render cache', out: legacyOut, hash, updatedAt: new Date().toISOString() });
    return legacyOut;
  }

  const updateJob = (patch) => {
    const prev = jobs.get(id) || { id, createdAt: new Date().toISOString() };
    const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
    jobs.set(id, next);
    return next;
  };

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shrikantai-reel-'));
  try {
    updateJob({ status: 'rendering', progress: 15, step: 'Preparing voice-over track', error: '' });
    const spokenLines = normalizedScenes.map(s => s.voiceover || s.onScreenText);
    let audioBuffer = null;
    try {
      audioBuffer = await speak(spokenLines.join('\n'), voiceSettings);
    } catch (err) {
      console.warn(`Sarvam voice unavailable (${err.message}); falling back to ambient audio bed.`);
      audioBuffer = null;
    }

    const estimatedTotal = Math.max(
      20,
      Math.min(
        35,
        normalizedScenes.reduce((acc, s) => acc + (s.durationSec > 1.5 ? s.durationSec : Math.max(3.2, s.voiceover.length / 13)), 0)
      )
    );
    const finalWav = audioBuffer || buildFallbackWav(estimatedTotal);
    const audioFile = path.join(dir, 'voice.wav');
    fs.writeFileSync(audioFile, finalWav);

    const measuredWav = wavDuration(finalWav);
    const rawWeights = normalizedScenes.map(s => Math.max(2.6, s.durationSec || (s.voiceover.length / 14) || 3.4));
    const weightSum = rawWeights.reduce((a, b) => a + b, 0);
    const targetDuration = measuredWav > 3 ? measuredWav + 0.35 : estimatedTotal;
    const xfadeDur = normalizedScenes.length > 1 ? 0.35 : 0;
    // Account for xfade overlap so final MP4 duration matches audio cleanly.
    const totalWithOverlap = targetDuration + xfadeDur * (normalizedScenes.length - 1);
    const durations = rawWeights.map(w => Math.max(2.4, (totalWithOverlap * w) / weightSum));

    // Compute exact caption start/end stamps aligned to visible xfade timeline.
    const visibleDurations = durations.map((d, i) => (i === 0 ? d - xfadeDur * 0.5 : i === durations.length - 1 ? d - xfadeDur * 0.5 : d - xfadeDur));
    const times = visibleDurations.reduce((acc, d) => [...acc, acc.at(-1) + Math.max(1.5, d)], [0]);

    const footage = [];
    if (footageEnabled() && options.humanFootage !== false) {
      updateJob({ status: 'rendering', progress: 30, step: 'Finding real human footage' });
      const used = new Set();
      for (let i = 0; i < normalizedScenes.length; i++) {
        footage.push(await fetchFootage(footageQueriesFor(normalizedScenes[i], i, options.industry || ''), dir, i, used));
      }
    } else if (!footageEnabled()) {
      console.warn('No PEXELS_API_KEY / PIXABAY_API_KEY and no clips in server/footage: using graphic template scenes instead of real human footage.');
    }
    const footageMode = footage.some(Boolean);

    updateJob({ status: 'rendering', progress: 40, step: `Rendering ${normalizedScenes.length} custom scene frames` });
    const pngPaths = normalizedScenes.map((scene, idx) => {
      if (footageMode) return renderScenePng(renderHumanOverlaySvg(scene, idx, normalizedScenes.length, { cta: voiceSettings.cta || 'DM GROWTH', backdrop: !footage[idx] }), path.join(dir, `scene-${idx}.png`));
      const svg = renderSceneSvg(scene, idx, normalizedScenes.length, {
        creativeStyle,
        industry: options.industry || '',
        cta: voiceSettings.cta || 'DM GROWTH'
      });
      return renderScenePng(svg, path.join(dir, `scene-${idx}.png`));
    });

    const assFile = path.join(dir, 'captions.ass');
    fs.writeFileSync(assFile, subtitlesAss(normalizedScenes, times, voiceSettings.cta || 'DM GROWTH'), 'utf8');

    // MEMORY FIX (512 MB instances): one filter graph with every scene as a live looped input made FFmpeg
    // buffer hundreds of 1080x1920 frames (measured ~530 MB peak -> "Ran out of memory"). Each scene body and
    // each transition is now rendered as its own tiny clip, the clips are concatenated, and one single-input
    // final pass adds audio + subtitles. Measured peak is ~145 MB, same visual result, ~10% longer render.
    updateJob({ status: 'rendering', progress: 65, step: 'Rendering scene clips (low-memory mode)' });
    const FPS = 30;
    const lean = 'rc-lookahead=0:sync-lookahead=0:bframes=0:ref=1:threads=1:lookahead-threads=0';
    const ff = (args) => run(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', ...args], { timeout: 240000, maxBuffer: 4 * 1024 * 1024 });
    const clipEnc = ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '16', '-threads', '1', '-x264-params', lean,
      '-pix_fmt', 'yuv420p', '-r', String(FPS), '-video_track_timescale', '90000'];
    const vf = `scale=${OUT_W}:${OUT_H},setsar=1,format=yuv420p`;
    const sceneCount = normalizedScenes.length;
    const fx = sceneCount > 1 ? Math.max(2, Math.round(xfadeDur * FPS)) : 0;
    const sceneFrames = durations.map(d => Math.max(fx * 2 + 2, Math.round(d * FPS)));
    const clipFiles = [];
    if (footageMode) {
      // Real footage: quick hard cuts (natural for phone-shot Reels), headline overlay on each clip.
      for (let i = 0; i < sceneCount; i++) {
        const frames = Math.round(Math.max(1.5, visibleDurations[i]) * FPS);
        const body = path.join(dir, `body-${i}.mp4`);
        if (footage[i] && /\.jpe?g$/i.test(footage[i])) {
          // Real photo with slow camera pan (alternating direction per scene)
          const secs = (frames / FPS + 0.5).toFixed(3);
          const px = i % 2 ? `(iw-ow)*(1-t/${secs})` : `(iw-ow)*t/${secs}`;
          await ff(['-loop', '1', '-framerate', String(FPS), '-t', secs, '-i', footage[i], '-loop', '1', '-framerate', '1', '-t', secs, '-i', pngPaths[i],
            '-filter_complex', `[0:v]scale=${Math.round(OUT_W * 1.3)}:${Math.round(OUT_H * 1.3)}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H}:x='${px}':y='(ih-oh)/2',setsar=1,fps=${FPS},eq=brightness=-0.04[v];[v][1:v]overlay=0:0,format=yuv420p[o]`,
            '-map', '[o]', '-an', '-frames:v', String(frames), ...clipEnc, body]);
        } else if (footage[i]) {
          await ff(['-stream_loop', '-1', '-i', footage[i], '-loop', '1', '-framerate', '1', '-i', pngPaths[i],
            '-filter_complex', `[0:v]scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=increase,crop=${OUT_W}:${OUT_H},setsar=1,fps=${FPS},eq=brightness=-0.04:saturation=1.08[v];[v][1:v]overlay=0:0,format=yuv420p[o]`,
            '-map', '[o]', '-an', '-frames:v', String(frames), ...clipEnc, body]);
        } else {
          await ff(['-loop', '1', '-framerate', '1', '-t', (frames / FPS + 1.5).toFixed(3), '-i', pngPaths[i],
            '-vf', `${vf},fps=${FPS}`, '-frames:v', String(frames), ...clipEnc, body]);
        }
        clipFiles.push(body);
        updateJob({ status: 'rendering', progress: 65 + Math.round(((i + 1) / sceneCount) * 20), step: `Rendered scene ${i + 1} of ${sceneCount}` });
      }
    }
    for (let i = 0; !footageMode && i < sceneCount; i++) {
      const bodyFrames = sceneFrames[i] - (i > 0 ? fx : 0) - (i < sceneCount - 1 ? fx : 0);
      const body = path.join(dir, `body-${i}.mp4`);
      // Static slide: decode the PNG once per second (-framerate 1) and let fps= repeat it, instead of
      // re-decoding a 1080x1920 PNG for every frame. ~3x faster on small CPUs, identical output.
      await ff(['-loop', '1', '-framerate', '1', '-t', (bodyFrames / FPS + 1.5).toFixed(3), '-i', pngPaths[i],
        '-vf', `${vf},fps=${FPS}`, '-frames:v', String(bodyFrames), ...clipEnc, body]);
      clipFiles.push(body);
      if (i < sceneCount - 1) {
        const tr = TRANSITION_MAP[normalizedScenes[i + 1].transition] || 'fade';
        const trans = path.join(dir, `trans-${i}.mp4`);
        const secs = (fx / FPS + 0.1).toFixed(3);
        await ff(['-loop', '1', '-framerate', String(FPS), '-t', secs, '-i', pngPaths[i],
          '-loop', '1', '-framerate', String(FPS), '-t', secs, '-i', pngPaths[i + 1],
          '-filter_complex', `[0:v]${vf}[a];[1:v]${vf}[b];[a][b]xfade=transition=${tr}:duration=${(fx / FPS).toFixed(4)}:offset=0[v]`,
          '-map', '[v]', '-frames:v', String(fx), ...clipEnc, trans]);
        clipFiles.push(trans);
      }
      updateJob({ status: 'rendering', progress: 65 + Math.round(((i + 1) / sceneCount) * 20), step: `Rendered scene ${i + 1} of ${sceneCount}` });
    }

    updateJob({ status: 'rendering', progress: 88, step: 'Adding voice-over & subtitles' });
    const listFile = path.join(dir, 'clips.txt');
    fs.writeFileSync(listFile, clipFiles.map(f => `file '${f.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
    const music = process.env.REEL_MUSIC_PATH && fs.existsSync(process.env.REEL_MUSIC_PATH) ? process.env.REEL_MUSIC_PATH : '';
    const inputs = ['-f', 'concat', '-safe', '0', '-i', listFile, '-i', audioFile];
    if (music) inputs.push('-stream_loop', '-1', '-i', music);

    const assEsc = assFile.replace(/:/g, '\\\\:');
    const videoGraph = `[0:v]tpad=stop_mode=clone:stop_duration=1,format=yuv420p,ass=${assEsc}:fontsdir=${fontDir}[v]`;
    const audioGraph = music
      ? ';[1:a]volume=1.15[voice];[2:a]volume=0.075,afade=t=in:st=0:d=0.8[music];[voice][music]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.95[a]'
      : `;[1:a]volume=${audioBuffer ? '1.15' : '0.8'},alimiter=limit=0.95[a]`;

    const tmpOut = path.join(dir, 'out.mp4');
    await ff([
      ...inputs,
      '-filter_complex', `${videoGraph}${audioGraph}`,
      '-map', '[v]',
      '-map', '[a]',
      '-t', targetDuration.toFixed(2),
      '-r', String(FPS),
      '-c:v', 'libx264',
      '-preset', process.env.REEL_PRESET || 'ultrafast', // set REEL_PRESET=veryfast for smaller files on a faster instance
      '-crf', '21',
      '-threads', '1',
      '-x264-params', lean,
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      tmpOut
    ]);

    fs.copyFileSync(tmpOut, cachedOut);
    fs.copyFileSync(cachedOut, legacyOut);
    updateJob({ status: 'completed', progress: 100, step: 'Ready for preview & publish', out: legacyOut, hash, durationSec: Number(targetDuration.toFixed(1)) });
    return legacyOut;
  } catch (error) {
    updateJob({ status: 'failed', progress: 0, step: 'Render failed', error: error.message || 'FFmpeg render failed' });
    throw error;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function drainQueue() {
  if (workerBusy || !renderQueue.length) return;
  const item = renderQueue.shift();
  workerBusy = true;
  executeRender(item.id, item.slides, item.voice, item.voiceSettings, item.options)
    .then(item.resolve)
    .catch(item.reject)
    .finally(() => {
      workerBusy = false;
      drainQueue();
    });
}

export function renderReel(id, slides, voice, voiceSettings = {}, options = {}) {
  const existing = jobs.get(id);
  if (existing?.status === 'completed' && existing.out && fs.existsSync(existing.out) && !options.force) {
    return Promise.resolve(existing.out);
  }
  if (existing?.promise && (existing.status === 'queued' || existing.status === 'rendering') && !options.force) {
    return existing.promise;
  }
  let resolveFn, rejectFn;
  const promise = new Promise((resolve, reject) => {
    resolveFn = resolve;
    rejectFn = reject;
  });
  jobs.set(id, {
    id,
    status: 'queued',
    progress: 5,
    step: workerBusy ? 'Queued behind active render job' : 'Initializing render pipeline',
    error: '',
    promise,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  renderQueue.push({ id, slides, voice, voiceSettings, options, resolve: resolveFn, reject: rejectFn });
  drainQueue();
  return promise;
}

export function queueReelRender(id, slides, voice, voiceSettings = {}, options = {}) {
  renderReel(id, slides, voice, voiceSettings, options).catch(err => {
    console.warn(`Background render for ${id} failed:`, err.message);
  });
  return getRenderJob(id);
}