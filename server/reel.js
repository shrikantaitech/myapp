// Trend research (Google News RSS) and text-reel rendering (ffmpeg). On-screen text is Latin script only.
import { execFile } from 'child_process';
import { promisify } from 'util';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ffmpeg from 'ffmpeg-static';

const run = promisify(execFile);
const font = createRequire(import.meta.url).resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
const QUERIES = ['WhatsApp Business AI India', 'AI automation small business India', 'dental clinic technology India'];
const COLORS = ['0x0a1a4f', '0x1248d6', '0x0a1a4f', '0x1248d6', '0xc2410c'];

export async function trendingHeadlines() {
  const lists = await Promise.all(QUERIES.map(async q => {
    try {
      const res = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:7d`)}&hl=en-IN&gl=IN&ceid=IN:en`, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return [];
      return [...(await res.text()).matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)].slice(0, 4).map(m => m[1].replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').slice(0, 160));
    } catch { return []; }
  }));
  return lists.flat();
}

const clean = s => String(s).replace(/[^\x20-\x7E]|[{}\\]/g, '').trim();
const clock = sec => `0:${String(Math.floor(sec / 60)).padStart(2, '0')}:${(sec % 60).toFixed(2).padStart(5, '0')}`;

// Marathi voiceover from Gemini TTS. Returns null when no key is set (silent reel).
export async function speak(script, style = 'Say in natural, warm, conversational Pune Marathi, like a local person talking to a shop owner, not like an announcer:') {
  // Gemini voice is opt-in only (VOICE_PROVIDER=gemini): its free quota runs out and it is an AI service.
  if (process.env.VOICE_PROVIDER !== 'gemini' || !process.env.GEMINI_API_KEY) return null;
  const model = process.env.GEMINI_TTS_MODEL || 'gemini-3.8-flash-tts';
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }, signal: AbortSignal.timeout(90000),
    body: JSON.stringify({ contents: [{ parts: [{ text: `${style}\n${script}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.GEMINI_TTS_VOICE || 'Sulafat' } } } } })
  });
  const data = await res.json().catch(() => ({}));
  const audio = data.candidates?.[0]?.content?.parts?.find(p => p.inlineData)?.inlineData.data;
  if (!res.ok || !audio) throw new Error(data.error?.message || `Voiceover failed (HTTP ${res.status}).`);
  return Buffer.from(audio, 'base64');
}
const subtitles = (slides, times) => `[Script Info]
ScriptType: v4.00+
PlayResX: 720
PlayResY: 1280
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, Bold, Alignment, MarginL, MarginR, MarginV, Outline, Shadow
Style: Main,DejaVu Sans,68,&H00FFFFFF,-1,5,60,60,0,0,0
Style: Brand,DejaVu Sans,30,&H40FFFFFF,-1,2,60,60,180,0,0

[Events]
Format: Layer, Start, End, Style, Text
Dialogue: 0,${clock(0)},${clock(times.at(-1))},Brand,ShrikantAI Innovation
${slides.map((t, i) => `Dialogue: 0,${clock(times[i])},${clock(times[i + 1])},Main,{\\fad(70,0)\\fscx70\\fscy70\\t(0,220,\\fscx100\\fscy100)}${clean(t)}`).join('\n')}
`;

const jobs = new Map();
export function renderReel(id, slides, voice) {
  const lines = voice?.length === slides.length ? voice : slides;
  const out = path.join(os.tmpdir(), `reel-${id}.mp4`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (jobs.has(id)) return jobs.get(id);
  const job = (async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slides-'));
    try {
      // A spent voice quota must never block the video: fall back to a silent reel.
      const audio = await speak(lines.join('\n')).catch(e => { console.warn(`Voiceover skipped: ${String(e.message).slice(0, 100)}`); return null; });
      const wav = audio?.subarray(0, 4).toString() === 'RIFF';
      // 24 kHz, 16-bit mono. Each slide gets time in proportion to what is spoken on it.
      const total = audio ? (audio.length - (wav ? 44 : 0)) / 48000 + 0.5 : slides.length * 3;
      const chars = lines.reduce((sum, l) => sum + l.length, 0);
      const durations = lines.map(l => audio ? total * l.length / chars : 3);
      const times = durations.reduce((t, d) => [...t, t.at(-1) + d], [0]);
      let sound = ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo'];
      if (audio) {
        const voiceFile = path.join(dir, wav ? 'voice.wav' : 'voice.pcm');
        fs.writeFileSync(voiceFile, audio);
        sound = [...(wav ? [] : ['-f', 's16le', '-ar', '24000', '-ac', '1']), '-i', voiceFile];
      }
      const file = path.join(dir, 'text.ass');
      fs.writeFileSync(file, subtitles(slides, times));
      const inputs = durations.flatMap((d, i) => ['-f', 'lavfi', '-i', `color=c=${COLORS[i % COLORS.length]}:s=720x1280:r=30:d=${d.toFixed(2)}`]);
      const graph = `${slides.map((_, i) => `[${i}:v]`).join('')}concat=n=${slides.length}:v=1:a=0,ass=${file}:fontsdir=${path.dirname(font)}[v]`;
      const tmp = path.join(dir, 'out.mp4');
      await run(ffmpeg, [...inputs, ...sound, '-filter_complex', graph, '-map', '[v]', '-map', `${slides.length}:a`, '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', tmp], { timeout: 280000 });
      fs.copyFileSync(tmp, out);
      return out;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); jobs.delete(id); }
  })();
  jobs.set(id, job);
  return job;
}