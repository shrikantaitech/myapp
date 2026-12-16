// Auto viral reel: idea -> trend research -> hook-first script -> human voice-over per scene.
import { askJson } from './llm.js';
import { trendingHeadlines, speak } from './reel.js';
import { planTemplate } from './templates.js';

export const LANGUAGES = {
  mr: { name: 'Marathi (everyday spoken Pune Marathi, Devanagari)', style: 'Say in natural, warm, conversational Pune Marathi, like a local person talking to a friend who owns a shop, not like an announcer. Energetic but real:' },
  hi: { name: 'Hindi (everyday spoken Hindi, Devanagari)', style: 'Say in natural, warm, conversational Hindi, like a friendly local talking to a shop owner, not like a news announcer. Energetic but real:' },
  en: { name: 'simple Indian English', style: 'Say in natural, warm, conversational Indian English, like a friendly local talking to a shop owner, not like an announcer. Energetic but real:' }
};

const decode = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();

// What India is searching for today (Google Trends daily feed). Empty list if unreachable.
export async function trendingSearches() {
  try {
    const res = await fetch('https://trends.google.com/trending/rss?geo=IN', { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    return [...(await res.text()).matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)].slice(0, 15).map(m => decode(m[1]).slice(0, 80)).filter(Boolean);
  } catch { return []; }
}

const SYSTEM = lang => `You are a senior Indian short-form video scriptwriter, not a translator. Write like a real Marathi/Hindi-speaking creator talking naturally to a friend.
Brand: ShrikantAI Innovation. Niche: practical AI tools, technology and business automation. Audience: Indian creators, founders, freelancers and small-business owners.
LANGUAGE RULES (critical):
- Output must be in the selected language: ${lang.name}.
- For Marathi, write idiomatic spoken Maharashtra/Pune Marathi in Devanagari. Use natural everyday constructions such as "तुमचं", "करून बघा", "काय वाटतं?", "असं होतं का?". Do NOT write Hindi grammar with Marathi words swapped in.
- For Hindi, write idiomatic conversational Indian Hindi in Devanagari. Do NOT use Marathi constructions.
- English technical words (AI, app, workflow, WhatsApp, Instagram, automation) may remain in English where Indians naturally say them.
- Never translate English sentence structures word-for-word. Prefer short, spoken sentences. Avoid formal/newsreader language, textbook phrases and awkward mixed grammar.
- Screen text and spoken voice must express the same idea naturally, but must NOT be identical.
- Keep each spoken line easy to pronounce by a neural Indian voice. Avoid slash marks, brackets, emoji and unusual abbreviations in voice.
STORY:
Create exactly 6 scenes for a 22–28 second Reel:
1. HOOK: sharp relatable question or surprising truth; must grab attention in first 2 seconds.
2. REAL MOMENT: a specific everyday situation the audience recognizes.
3. CONSEQUENCE: why the problem is frustrating or costly; open a curiosity loop.
4. SIMPLE FIX: explain one practical AI/automation use-case in plain language.
5. REALISTIC BENEFIT: explain what becomes easier; no invented numbers or guaranteed outcomes.
6. CTA: invite a relevant DM with keyword AI. No pressure or fake scarcity.
For every scene:
- "screen": concise bold on-screen phrase, 2–6 words, max 36 characters.
- "voice": one natural spoken sentence, 7–16 words, max 115 characters.
Also return:
- "caption": natural selected language, 50–90 words, end with a genuine question; no hashtags.
- "hashtags": exactly 5–7 relevant tags without #.
- "trend_used": only a trend genuinely connected to the idea, else empty.
- "why_it_works": one short English sentence.
Never invent clients, testimonials, statistics, prices, features or business results.
Reply with valid JSON only: {"scenes":[{"screen":"","voice":""}],"caption":"","hashtags":[""],"trend_used":"","why_it_works":""}`;

export async function planReel(idea, language) {
  // If no text model is configured, the caller uses the built-in multilingual template library.
  const lang = LANGUAGES[language] || LANGUAGES.mr;
  const [searches, headlines] = await Promise.all([trendingSearches(), trendingHeadlines().catch(() => [])]);
  const ai = await askJson(SYSTEM(lang), JSON.stringify({ idea, todays_trending_searches_india: searches, business_headlines_this_week: headlines.slice(0, 8) }));
  const t = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
  const data = ai?.data;
  const scenes = (Array.isArray(data?.scenes) ? data.scenes : [])
    .map(s => ({ screen: t(s?.screen, 72), voice: t(s?.voice, 125) }))
    .filter(s => s.screen && s.voice)
    .slice(0, 6);
  // Reject malformed or mostly non-Devanagari Marathi/Hindi copy instead of rendering awkward translations.
  const devanagariCount = value => (String(value).match(/[\u0900-\u097F]/g) || []).length;
  const languageText = scenes.map(s => s.voice).join(' ');
  const nativeScriptLikely = language === 'en' || devanagariCount(languageText) >= Math.min(18, Math.floor(languageText.length * 0.22));
  if (scenes.length !== 6 || !nativeScriptLikely) {
    console.warn('AI reel script failed scene/language validation; using local language template.');
    return planTemplate(idea, language);
  }
  const hashtags = (Array.isArray(data.hashtags) ? data.hashtags : [])
    .map(h => String(h).replace(/[^\p{L}\p{N}_]/gu, '')).filter(Boolean).slice(0, 7);
  const fallback = planTemplate(idea, language);
  return {
    scenes,
    caption: t(data.caption, 900) || fallback.caption,
    hashtags: hashtags.length >= 4 ? hashtags : fallback.hashtags,
    trend: t(data.trend_used, 100),
    why: t(data.why_it_works, 300),
    language: LANGUAGES[language] ? language : 'mr'
  };
}

// Gemini returns raw 24 kHz 16-bit mono PCM, sometimes already inside a WAV header.
function toWav(buf) {
  if (buf.subarray(0, 4).toString() === 'RIFF') return buf;
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + buf.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(24000, 24); h.writeUInt32LE(48000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(buf.length, 40);
  return Buffer.concat([h, buf]);
}

// Default voice: the video engine records each line with a free neural Marathi/Hindi/English voice (no key, no daily quota).
// VOICE_PROVIDER=gemini uses Gemini TTS instead: nicer, but the free tier allows only about 10 requests a day, so a 6-scene reel is 6 requests.
export async function voiceScenes(scenes, language, onStep = () => {}) {
  if ((process.env.VOICE_PROVIDER || 'edge') !== 'gemini') return scenes.map(() => null);
  const style = (LANGUAGES[language] || LANGUAGES.mr).style;
  const out = [];
  let quota = false;
  for (const [i, s] of scenes.entries()) {
    onStep(`Recording voice-over ${i + 1}/${scenes.length}…`);
    let wav = null;
    for (let attempt = 0; attempt < 2 && !wav && !quota; attempt++) {
      try { const audio = await speak(s.voice, style); wav = audio ? toWav(audio).toString('base64') : null; if (!audio) break; }
      catch (e) {
        console.warn(`TTS scene ${i + 1} failed: ${String(e.message).slice(0, 120)}`);
        if (/quota|rate/i.test(e.message)) quota = true; // retrying a spent quota only wastes time
        else await new Promise(r => setTimeout(r, 2500));
      }
    }
    out.push(wav);
  }
  return out;
}
