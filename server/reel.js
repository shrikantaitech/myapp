// Revenue-first vertical Reel renderer (Node + FFmpeg). Creative layer lives in reelfx.js.
import { spawn } from 'child_process';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { buildAss, planTimeline, sceneRoles, PALETTE, XFADE, W, H } from './reelfx.js';

// Run FFmpeg without buffering stdout/stderr in Node's heap.
// NOTE: every input below gets `-threads 1` *before its -i*. That option is per-file: placed after the input (or only on the
// encoder) the decoder still spawns one thread per CPU core, and a 512 MB host exposes many cores (6-input xfade: 158 MB vs 417 MB).
function runFfmpeg(args, timeoutMs = 280000) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let settled = false, tail = '';
    // keep only the last few hundred characters of stderr so a failure is explainable without buffering output
    child.stderr.on('data', chunk => { tail = (tail + chunk).slice(-700); });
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
      else reject(new Error(`FFmpeg exited with code ${code}. ${tail.trim()}`));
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


const RATE = 24000;
const hash = value => [...String(value)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);

// ---------- WAV helpers ----------
function parseWav(buffer) {
  if (buffer.length < 44 || buffer.subarray(0, 4).toString() !== 'RIFF' || buffer.subarray(8, 12).toString() !== 'WAVE') throw new Error('Voice service returned audio that is not a WAV file.');
  let pos = 12, fmt = null;
  while (pos + 8 <= buffer.length) {
    const id = buffer.subarray(pos, pos + 4).toString(), size = buffer.readUInt32LE(pos + 4);
    if (id === 'fmt ') fmt = { channels: buffer.readUInt16LE(pos + 10), rate: buffer.readUInt32LE(pos + 12), bits: buffer.readUInt16LE(pos + 22) };
    if (id === 'data') {
      if (!fmt) throw new Error('Invalid WAV: data before fmt.');
      const end = Math.min(buffer.length, pos + 8 + size);
      const bytes = buffer.subarray(pos + 8, end - ((end - pos - 8) % 2));
      return { ...fmt, samples: new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)) };
    }
    pos += 8 + size + (size % 2);
  }
  throw new Error('Invalid WAV: no data chunk.');
}

function wavFile(samples, rate) {
  const data = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

// Cut dead air at the head and tail of a spoken line so the Reel feels snappy.
function trimSilence(samples, rate, threshold = 450) {
  let a = 0, b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < threshold) a++;
  while (b > a && Math.abs(samples[b]) < threshold) b--;
  if (b - a < rate * 0.2) return samples;
  const from = Math.max(0, a - Math.round(rate * 0.04)), to = Math.min(samples.length, b + Math.round(rate * 0.14));
  return samples.slice(from, to);
}

// ---------- voice ----------
async function speak(text, settings = {}) {
  const line = String(text || '').trim().slice(0, 2500);
  if (!line) throw new Error('Add a voice-over script before rendering this Reel.');
  if (process.env.REEL_MOCK_TTS === '1') return mockVoice(line);
  if (!process.env.SARVAM_API_KEY) {
    throw new Error('Sarvam voice is not configured. Add SARVAM_API_KEY in the Node Render service environment, then redeploy.');
  }
  const language = ['mr-IN', 'hi-IN', 'en-IN'].includes(settings.languageCode) ? settings.languageCode : 'mr-IN';
  const speaker = String(settings.speaker || process.env.SARVAM_SPEAKER || 'shubh_enhi_ads').slice(0, 80);
  const pace = Math.min(1.35, Math.max(0.85, Number(settings.pace) || 1.08));
  const payload = {
    text: line,
    language_code: language,
    model: process.env.SARVAM_TTS_MODEL || 'bulbul:v4-flash',
    speaker,
    pace,
    pitch: Number.isFinite(Number(settings.pitch)) ? Math.min(0.5, Math.max(-0.5, Number(settings.pitch))) : 0,
    loudness: 1.2,
    temperature: Math.min(1, Math.max(0.01, Number(settings.temperature) || 0.78)),
    speech_sample_rate: RATE,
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

// One call per scene gives exact scene timing (captions and visuals stay in sync) and lets every
// line start fresh with good energy. Retries once because a single hiccup should not fail a Reel.
async function speakScene(text, settings) {
  let last;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return await speak(text, settings); }
    catch (error) { last = error; if (/not configured|add a voice/i.test(error.message)) throw error; await new Promise(r => setTimeout(r, 1500)); }
  }
  throw last;
}

// Offline stand-in used by tests and local previews (REEL_MOCK_TTS=1): a robotic hum, one burst per word.
function mockVoice(text) {
  const words = text.split(/\s+/).filter(Boolean);
  const out = [];
  for (const [k, word] of words.entries()) {
    const n = Math.round(RATE * Math.min(0.55, 0.05 + word.length * 0.045)), f0 = 110 + (hash(word) % 60);
    for (let i = 0; i < n; i++) {
      const env = Math.sin(Math.PI * i / n) ** 0.6;
      out.push(Math.round(9000 * env * (Math.sin(2 * Math.PI * f0 * i / RATE) + 0.5 * Math.sin(2 * Math.PI * f0 * 2 * i / RATE + k))));
    }
    for (let i = 0; i < RATE * 0.05; i++) out.push(0);
  }
  return wavFile(Int16Array.from(out), RATE);
}

// ---------- sound design (synthesised, no assets needed) ----------
function addWhoosh(mix, atSec, strength = 0.2) {
  const n = Math.round(RATE * 0.6), start = Math.max(0, Math.round(atSec * RATE));
  let low = 0, seed = 12345;
  for (let i = 0; i < n && start + i < mix.length; i++) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    const noise = (seed / 2 ** 31) - 1, x = i / n;
    const cutoff = 0.04 + 0.5 * Math.sin(Math.PI * x) ** 2;
    low += cutoff * (noise - low);
    mix[start + i] += low * Math.sin(Math.PI * x) ** 1.5 * strength * 32767;
  }
}
function addThud(mix, atSec, strength = 0.28) {
  const n = Math.round(RATE * 0.32), start = Math.round(atSec * RATE);
  for (let i = 0; i < n && start + i < mix.length; i++) {
    const t = i / RATE;
    mix[start + i] += Math.sin(2 * Math.PI * (95 - 55 * t / 0.32) * t) * Math.exp(-t * 13) * strength * 32767;
  }
}

function assembleAudio(timeline, voices, total) {
  const mix = new Float32Array(Math.ceil((total + 0.1) * RATE));
  voices.forEach((pcm, i) => { const at = Math.round(timeline[i].voiceStart * RATE); for (let k = 0; k < pcm.length && at + k < mix.length; k++) mix[at + k] += pcm[k]; });
  addThud(mix, 0.02);
  timeline.slice(1).forEach(sc => addWhoosh(mix, sc.start - XFADE - 0.08));
  const out = new Int16Array(mix.length);
  for (let i = 0; i < mix.length; i++) out[i] = Math.max(-32000, Math.min(32000, Math.round(mix[i])));
  return wavFile(out, RATE);
}

// ---------- optional real footage (Pexels) ----------
async function stockClip(query, dir, index) {
  const key = process.env.PEXELS_API_KEY;
  const q = String(query || '').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!key || !q) return null;
  try {
    const res = await fetch(`https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&orientation=portrait&size=medium&per_page=10`, { headers: { Authorization: key }, signal: AbortSignal.timeout(12000) });
    if (!res.ok) return null;
    const videos = ((await res.json()).videos || []).filter(v => v.duration >= 3 && Array.isArray(v.video_files));
    if (!videos.length) return null;
    const video = videos[(hash(q) + index) % videos.length];
    const file = video.video_files.filter(v => v.file_type === 'video/mp4' && v.height >= v.width && v.width >= 480 && v.width <= 1100)
      .sort((a, b) => Math.abs(a.width - 720) - Math.abs(b.width - 720))[0];
    if (!file?.link) return null;
    const media = await fetch(file.link, { signal: AbortSignal.timeout(45000) });
    if (!media.ok) return null;
    const bytes = Buffer.from(await media.arrayBuffer());
    if (!bytes.length || bytes.length > 25 * 1024 * 1024) return null;
    const target = path.join(dir, `stock-${index}.mp4`);
    fs.writeFileSync(target, bytes);
    return target;
  } catch (error) {
    console.warn(`Stock footage for "${q}" skipped: ${error.message}`);
    return null;
  }
}

// ---------- backgrounds ----------
const hex0x = c => `0x${c.replace('#', '')}`;

async function renderBackground(role, index, seconds, stock, dir) {
  const out = path.join(dir, `bg-${index}.mp4`);
  const common = ['-hide_banner', '-loglevel', 'error', '-filter_threads', '1', '-filter_complex_threads', '1'];
  const encode = ['-r', '24', '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-threads', '1', '-pix_fmt', 'yuv420p', out];
  const dur = seconds.toFixed(3);
  if (stock) {
    // real footage: cover-crop, slow push-in, darkened with a brand-navy veil so captions always read
    await runFfmpeg([...common, '-threads', '1', '-stream_loop', '-1', '-i', stock, '-t', dur, '-filter_complex',
      `[0:v]fps=24,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,` +
      `zoompan=z='min(1.0+0.0007*on,1.14)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=24,` +
      `eq=brightness=-0.14:saturation=1.15:contrast=1.06,drawbox=x=0:y=0:w=iw:h=ih:color=0x0a1226@0.40:t=fill,setsar=1[v]`, '-map', '[v]', ...encode]);
    return out;
  }
  const [c0, c1, c2] = PALETTE[role] || PALETTE.hook;
  const angle = 0.006 + (index % 3) * 0.002;
  await runFfmpeg([...common, '-f', 'lavfi', '-i',
    `gradients=s=${W}x${H}:r=24:d=${dur}:c0=${hex0x(c0)}:c1=${hex0x(c1)}:c2=${hex0x(c2)}:nb_colors=3:x0=${index % 2 ? W : 0}:y0=0:x1=${index % 2 ? 0 : W}:y1=${H}:speed=${angle}`,
    '-vf', 'setsar=1', ...encode]);
  return out;
}

const TRANSITION = { moment: 'slideleft', problem: 'zoomin', fix: 'circleopen', benefit: 'smoothup', cta: 'fade' };

export function renderReel(id, slides, voice, voiceSettings = {}, opts = {}) {
  const lines = Array.isArray(voice) && voice.length === slides.length ? voice : slides;
  const out = path.join(os.tmpdir(), `reel-${id}.mp4`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (jobs.has(id)) return jobs.get(id);

  // Queue different Reel IDs too: deduplication alone does not prevent parallel FFmpeg jobs.
  const job = renderQueue.then(async () => {
    if (fs.existsSync(out)) return out;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shrikantai-reel-'));
    const t0 = Date.now();
    const stage = name => console.log(JSON.stringify({ event: 'reel_stage', at: new Date().toISOString(), postId: id, stage: name, elapsedSeconds: Math.round((Date.now() - t0) / 1000) }));
    stage('render started');
    try {
      // 1. voice: one clean take per scene, dead air trimmed
      const voices = [];
      for (const line of lines) {
        const wav = parseWav(await speakScene(line, voiceSettings));
        if (wav.bits !== 16 || wav.channels !== 1 || wav.rate !== RATE) throw new Error(`Unexpected voice format (${wav.rate} Hz, ${wav.channels} ch, ${wav.bits}-bit); expected 24 kHz mono 16-bit.`);
        voices.push(trimSilence(wav.samples, RATE));
      }
      stage('voice-over done');
      // 2. timeline: scenes are exactly as long as their spoken line
      const timeline = planTimeline(voices.map(v => v.length / RATE));
      // snap scene boundaries to whole frames so per-scene encodes below join without drift
      const frame = x => Math.round(x * 24) / 24;
      timeline.forEach((t, i) => { t.start = i === 0 ? 0 : timeline[i - 1].end; t.end = frame(t.end); });
      const total = timeline.at(-1).end;
      if (total > 90) throw new Error('This Reel would be longer than 90 seconds. Shorten the voice-over.');
      const audioFile = path.join(dir, 'voice.wav');
      fs.writeFileSync(audioFile, assembleAudio(timeline, voices, total));
      // 3. captions + animated visuals (one ASS script)
      const scenes = timeline.map((t, i) => ({ ...t, voice: lines[i] }));
      const ass = path.join(dir, 'captions.ass');
      fs.writeFileSync(ass, buildAss({ slides, scenes, cta: voiceSettings.cta || 'DM GROWTH' }), 'utf8');
      // 4. backgrounds: real footage when available, animated gradient otherwise
      const roles = sceneRoles(slides.length);
      const visuals = Array.isArray(opts.visuals) ? opts.visuals : [];
      const clips = [];
      for (let i = 0; i < slides.length; i++) {
        const seconds = timeline[i].end - timeline[i].start + (i > 0 ? XFADE : 0);
        const stock = await stockClip(visuals[i], dir, i);
        try { clips.push(await renderBackground(roles[i], i, seconds, stock, dir)); }
        catch (error) {
          if (!stock) throw error;
          console.warn(`Stock background ${i + 1} failed (${error.message}); using gradient.`);
          clips.push(await renderBackground(roles[i], i, seconds, null, dir));
        }
        if (stock) fs.rmSync(stock, { force: true });
        stage(`background ${i + 1}/${slides.length}`);
      }
      // 5a. join the backgrounds with transitions (no captions yet, so this pass stays light on memory)
      const light = ['-hide_banner', '-loglevel', 'error', '-filter_threads', '1', '-filter_complex_threads', '1'];
      const joined = path.join(dir, 'joined.mp4');
      if (clips.length === 1) fs.copyFileSync(clips[0], joined);
      else {
        let chain = '', prev = '[0:v]';
        for (let i = 1; i < clips.length; i++) {
          const label = i === clips.length - 1 ? '[v]' : `[x${i}]`;
          chain += `${prev}[${i}:v]xfade=transition=${TRANSITION[roles[i]] || 'fade'}:duration=${XFADE}:offset=${(timeline[i].start - XFADE).toFixed(3)}${label}${i < clips.length - 1 ? ';' : ''}`;
          prev = label;
        }
        await runFfmpeg([...light, ...clips.flatMap(c => ['-threads', '1', '-i', c]), '-filter_complex', chain, '-map', '[v]', '-t', total.toFixed(2),
          '-r', '24', '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-threads', '1', '-pix_fmt', 'yuv420p', joined]);
      }
      stage('transitions joined');
      for (const c of clips) fs.rmSync(c, { force: true });
      // 5b. burn captions + visuals one scene at a time. libass keeps a large bitmap cache for the whole
      // process; a separate short process per scene keeps peak memory well under a 512 MB instance.
      const segments = [];
      // libass caches a bitmap per animated frame, so memory grows with segment length: cap each process at
      // CAPTION_CHUNK seconds (a whole number of frames, so chunk joins stay frame-exact).
      const CAPTION_CHUNK = Number(process.env.REEL_CAPTION_CHUNK_SEC) > 0 ? Math.round(Number(process.env.REEL_CAPTION_CHUNK_SEC) * 24) / 24 : 1;
      for (let i = 0; i < timeline.length; i++) {
        const { start, end } = timeline[i];
        for (let from = start, n = 0; end - from > 1 / 48; from += CAPTION_CHUNK, n++) {
          const to = Math.min(end, from + CAPTION_CHUNK);
          const seg = path.join(dir, `seg-${i}-${n}.mp4`);
          const fade = i === timeline.length - 1 && end - to <= 1 / 48 ? `,fade=t=out:st=${(total - 0.4).toFixed(3)}:d=0.4` : '';
          await runFfmpeg([...light, '-ss', from.toFixed(4), '-copyts', '-threads', '1', '-i', joined, '-t', (to - from).toFixed(4),
            '-vf', `ass=${ass.replace(/:/g, '\\:')}:fontsdir=${fontDir}${fade},setpts=PTS-STARTPTS`,
            '-r', '24', '-an', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-threads', '1', '-pix_fmt', 'yuv420p', seg]);
          segments.push(seg);
        }
        stage(`captions ${i + 1}/${timeline.length}`);
      }
      fs.rmSync(joined, { force: true });
      const list = path.join(dir, 'segments.txt');
      fs.writeFileSync(list, segments.map(sg => `file '${sg.replace(/'/g, "'\\''")}'`).join('\n'));
      // 5c. stitch scenes (stream copy) and mix audio
      const inputs = ['-f', 'concat', '-safe', '0', '-i', list, '-i', audioFile];
      const music = process.env.REEL_MUSIC_PATH && fs.existsSync(process.env.REEL_MUSIC_PATH) ? process.env.REEL_MUSIC_PATH : '';
      if (music) inputs.push('-stream_loop', '-1', '-i', music);
      const audioGraph = music
        ? `[1:a]volume=1.1[voice];[2:a]volume=0.075,afade=t=in:st=0:d=0.8[music];[voice][music]amix=inputs=2:duration=first:dropout_transition=2,alimiter=limit=0.96[a]`
        : `[1:a]alimiter=limit=0.96[a]`;
      const tmp = path.join(dir, 'out.mp4');
      await runFfmpeg([
        ...light, ...inputs, '-filter_complex', audioGraph, '-map', '0:v', '-map', '[a]',
        '-t', total.toFixed(2), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', tmp
      ]);
      fs.copyFileSync(tmp, out);
      stage('reel ready');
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