// Revenue-first vertical Reel renderer. Node/FFmpeg renderer is preserved.
import { spawn } from 'child_process';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Run FFmpeg without buffering stdout/stderr in Node's heap.
function runFfmpeg(args, timeoutMs = 280000) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: 'ignore' });
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('FFmpeg render timed out. Please try a shorter Reel.'));
    }, timeoutMs);
    child.once('error', error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.once('close', code => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}.`));
    });
  });
}
const require = createRequire(import.meta.url);
let ffmpeg;
try { ffmpeg = require('ffmpeg-static') || process.env.FFMPEG_BINARY || 'ffmpeg'; }
catch { ffmpeg = process.env.FFMPEG_BINARY || 'ffmpeg'; }
const fontDir = path.join(path.dirname(new URL(import.meta.url).pathname), 'fonts');
const font = path.join(fontDir, 'NotoSansDevanagari-Regular.ttf');
const QUERIES = ['AI automation for small business India', 'WhatsApp Business automation India', 'AI voice agents for business India', 'business lead generation automation India'];
const COLORS = ['0x07152f', '0x102d52', '0x123b52', '0x17264c', '0x0c3040', '0x182c4a', '0x10243c'];
const jobs = new Map();
// A 512 MB Render instance must never run two FFmpeg encodes simultaneously.
let renderQueue = Promise.resolve();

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

const clean = s => String(s ?? '').replace(/[{}\\]/g, '').replace(/\r?\n/g, ' ').trim();
const clock = sec => `0:${String(Math.floor(sec / 60)).padStart(2, '0')}:${(sec % 60).toFixed(2).padStart(5, '0')}`;
const wavDuration = buffer => {
  if (buffer.subarray(0, 4).toString() !== 'RIFF' || buffer.subarray(8, 12).toString() !== 'WAVE') return 0;
  const sampleRate = buffer.readUInt32LE(24);
  const channels = buffer.readUInt16LE(22);
  const bits = buffer.readUInt16LE(34);
  const dataAt = buffer.indexOf('data');
  if (!sampleRate || !channels || !bits || dataAt < 0 || dataAt + 8 > buffer.length) return 0;
  const bytes = Math.min(buffer.readUInt32LE(dataAt + 4), buffer.length - dataAt - 8);
  return bytes / (sampleRate * channels * (bits / 8));
};

async function speak(script, settings = {}) {
  const text = String(script || '').trim().slice(0, 2500);
  if (!text) throw new Error('Add a voice-over script before rendering this Reel.');
  if (!process.env.SARVAM_API_KEY) {
    throw new Error('Sarvam voice is not configured. Add SARVAM_API_KEY in the Node Render service environment, then redeploy.');
  }
  const language = ['mr-IN', 'hi-IN', 'en-IN'].includes(settings.languageCode) ? settings.languageCode : 'mr-IN';
  const speaker = String(settings.speaker || process.env.SARVAM_SPEAKER || 'shubh_enhi_ads').slice(0, 80);
  const pace = Math.min(1.35, Math.max(0.85, Number(settings.pace) || 1.08));
  const payload = {
    text,
    language_code: language,
    model: process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash',
    speaker,
    pace,
    pitch: Number.isFinite(Number(settings.pitch)) ? Math.min(0.5, Math.max(-0.5, Number(settings.pitch))) : 0,
    loudness: 1.2,
    temperature: Math.min(1, Math.max(0.01, Number(settings.temperature) || 0.78)),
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
  if (!res.ok || !encoded) throw new Error(data.error?.message || data.message || `Sarvam TTS failed (HTTP ${res.status}). Check SARVAM_API_KEY, speaker and language.`);
  return Buffer.from(encoded, 'base64');
}

const subtitles = (slides, times, cta = 'DM GROWTH') => {
  const end = clock(times.at(-1));
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: 720\nPlayResY: 1280\nWrapStyle: 0\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\nStyle: Main,Noto Sans Devanagari,51,&H00FFFFFF,&H0000FFFF,&H00203040,&H99030D1B,-1,0,0,0,100,100,0,0,1,4,2,5,60,60,0,1\nStyle: Brand,Noto Sans Devanagari,23,&H00B7F2DF,&H0000FFFF,&H00102030,&H80030D1B,-1,0,0,0,100,100,1,0,1,2,1,8,47,47,57,1\nStyle: Footer,DejaVu Sans,19,&H00B7F2DF,&H0000FFFF,&H00102030,&H80030D1B,-1,0,0,0,100,100,1,0,1,2,1,2,47,47,61,1\nStyle: CTA,DejaVu Sans,32,&H000B1825,&H0000FFFF,&H00FFFFFF,&H00FFFFFF,-1,0,0,0,100,100,0,0,1,2,1,2,47,47,73,1\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\nDialogue: 0,${clock(0)},${end},Brand,,0,0,0,,SHRIKANTAI INNOVATIONS  •  AI GROWTH SOLUTIONS\nDialogue: 0,${clock(0)},${end},Footer,,0,0,0,,AI AUTOMATION  •  LEAD FLOW  •  BUSINESS GROWTH\n${slides.map((t, i) => `Dialogue: 1,${clock(times[i])},${clock(times[i + 1])},Main,,0,0,0,,${clean(t)}`).join('\n')}\nDialogue: 2,${clock(Math.max(0, times.at(-1) - 3.2))},${end},CTA,,0,0,0,,${clean(cta)}\n`;
};

function durationFor(buffer, lines) {
  const wav = wavDuration(buffer);
  if (wav > 0) return wav;
  // Sarvam REST returns WAV; this fallback is conservative for unexpected PCM payloads.
  return Math.max(5, lines.length * 2.6);
}

export function renderReel(id, slides, voice, voiceSettings = {}) {
  const lines = Array.isArray(voice) && voice.length === slides.length ? voice : slides;
  const out = path.join(os.tmpdir(), `reel-${id}.mp4`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (jobs.has(id)) return jobs.get(id);

  // Queue different Reel IDs too: deduplication alone does not prevent parallel FFmpeg jobs.
  const job = renderQueue.then(async () => {
    if (fs.existsSync(out)) return out;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shrikantai-reel-'));
    try {
      const audio = await speak(lines.join('\n'), voiceSettings);
      const audioFile = path.join(dir, 'voice.wav');
      fs.writeFileSync(audioFile, audio);
      const total = durationFor(audio, lines) + 0.25;
      const weights = lines.map(l => Math.max(10, String(l).length));
      const sum = weights.reduce((a, b) => a + b, 0);
      const durations = weights.map(w => total * w / sum);
      const times = durations.reduce((t, d) => [...t, t.at(-1) + d], [0]);
      const ass = path.join(dir, 'captions.ass');
      fs.writeFileSync(ass, subtitles(slides, times, voiceSettings.cta || 'DM GROWTH'), 'utf8');

      // 720x1280/24fps substantially lowers FFmpeg frame and filter memory vs 1080x1920/30fps.
      const inputs = durations.flatMap((d, i) => ['-f', 'lavfi', '-i', `color=c=${COLORS[i % COLORS.length]}:s=720x1280:r=24:d=${d.toFixed(3)}`]);
      inputs.push('-i', audioFile);
      const music = process.env.REEL_MUSIC_PATH && fs.existsSync(process.env.REEL_MUSIC_PATH) ? process.env.REEL_MUSIC_PATH : '';
      if (music) inputs.push('-stream_loop', '-1', '-i', music);
      const sceneFilters = slides.map((_, i) => `[${i}:v]drawgrid=width=80:height=80:thickness=1:color=0x28506a@0.22,drawbox=x=39:y=79:w=642:h=7:color=0x42d6b4:t=fill,drawbox=x=55:y=393:w=610:h=480:color=0x123650@0.52:t=fill,drawbox=x=55:y=393:w=7:h=480:color=0x42d6b4@0.9:t=fill,drawbox=x=39:y=1100:w=642:h=127:color=0x102f49@0.94:t=fill,drawbox=x=39:y=1100:w=7:h=127:color=0x42d6b4:t=fill,zoompan=z='min(zoom+0.00025,1.025)':d=1:s=720x1280:fps=24[s${i}]`).join(';');
      const videoLabels = slides.map((_, i) => `[s${i}]`).join('');
      const videoGraph = `${sceneFilters};${videoLabels}concat=n=${slides.length}:v=1:a=0,ass=${ass.replace(/:/g, '\\:')}:fontsdir=${fontDir}[v]`;
      const audioIndex = slides.length;
      const audioGraph = music
        ? `;[${audioIndex}:a]volume=1.18[voice];[${audioIndex + 1}:a]volume=0.075,afade=t=in:st=0:d=0.8[music];[voice][music]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.96[a]`
        : `;[${audioIndex}:a]volume=1.15,alimiter=limit=0.96[a]`;
      const tmp = path.join(dir, 'out.mp4');
      await runFfmpeg([
        '-hide_banner', '-loglevel', 'error', '-filter_threads', '1', '-filter_complex_threads', '1',
        ...inputs, '-filter_complex', `${videoGraph}${audioGraph}`, '-map', '[v]', '-map', '[a]',
        '-t', total.toFixed(2), '-r', '24', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '23',
        '-threads', '1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart', tmp
      ]);
      fs.copyFileSync(tmp, out);
      return out;
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  renderQueue = job.catch(() => undefined);
  jobs.set(id, job);
  job.finally(() => jobs.delete(id)).catch(() => undefined);
  return job;
}
