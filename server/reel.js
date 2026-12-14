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
const clock = sec => `0:00:${String(sec).padStart(2, '0')}.00`;
const subtitles = slides => `[Script Info]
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
Dialogue: 0,${clock(0)},${clock(slides.length * 3)},Brand,ShrikantAI Innovation
${slides.map((t, i) => `Dialogue: 0,${clock(i * 3)},${clock(i * 3 + 3)},Main,${clean(t)}`).join('\n')}
`;

const jobs = new Map();
export function renderReel(id, slides) {
  const out = path.join(os.tmpdir(), `reel-${id}.mp4`);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (jobs.has(id)) return jobs.get(id);
  const job = (async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'slides-'));
    try {
      const file = path.join(dir, 'text.ass');
      fs.writeFileSync(file, subtitles(slides));
      const inputs = slides.flatMap((_, i) => ['-f', 'lavfi', '-i', `color=c=${COLORS[i % COLORS.length]}:s=720x1280:r=30:d=3`]);
      const graph = `${slides.map((_, i) => `[${i}:v]`).join('')}concat=n=${slides.length}:v=1:a=0,ass=${file}:fontsdir=${path.dirname(font)}[v]`;
      const tmp = path.join(dir, 'out.mp4');
      await run(ffmpeg, [...inputs, '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-filter_complex', graph, '-map', '[v]', '-map', `${slides.length}:a`, '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '1', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart', tmp], { timeout: 280000 });
      fs.copyFileSync(tmp, out);
      return out;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); jobs.delete(id); }
  })();
  jobs.set(id, job);
  return job;
}
