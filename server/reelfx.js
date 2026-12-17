// Creative layer for Reels: scene roles, palettes, word-timed captions and animated vector visuals.
// Everything visual that sits on top of the background is written as an ASS script, so it renders
// through the same single FFmpeg `ass` pass as before (no extra memory, no extra dependencies).
export const W = 720;
export const H = 1280;
export const XFADE = 0.35; // seconds of overlap between two scene backgrounds

const HEAD_Y = 650;   // headline centre
const DECOR_Y = 330;  // icon / illustration centre
const CAP_Y = 905;    // spoken-caption centre (above Instagram's bottom UI)

export const ACCENT = '#FFD60A';
export const BRAND = '#42D6B4';

export const PALETTE = {
  hook:    ['#1b0b52', '#8a1fa8', '#e8472a'],
  moment:  ['#0b1d3a', '#14508a', '#1a9fb3'],
  problem: ['#1f0a14', '#7a1c33', '#c9481f'],
  fix:     ['#04211f', '#0b6b5c', '#169a82'],
  benefit: ['#071a3a', '#0e5fa8', '#22b884'],
  cta:     ['#0a1730', '#16407a', '#1fa58a']
};

// First scene is always the hook and the last is always the CTA. The middle splits into a
// problem half (moment, problem...) and a solution half (fix..., benefit).
export function sceneRoles(n) {
  if (n <= 1) return ['hook'];
  const roles = ['hook'];
  const middle = n - 2;
  const problem = Math.ceil(middle / 2);
  for (let i = 0; i < middle; i++) {
    if (i < problem) roles.push(i === 0 && problem > 1 ? 'moment' : 'problem');
    else roles.push(i === middle - 1 && middle - problem > 1 ? 'benefit' : 'fix');
  }
  roles.push('cta');
  return roles;
}

// ---------- small ASS helpers ----------
const bgr = hex => { const h = hex.replace('#', ''); return `${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}`; };
const col = hex => `&H${bgr(hex)}&`;
const styleCol = (hex, alpha = '00') => `&H${alpha}${bgr(hex)}`;
const alpha = pct => `&H${Math.round(255 * (1 - pct)).toString(16).toUpperCase().padStart(2, '0')}&`; // pct = opacity 0..1
export const clean = s => String(s ?? '').replace(/[{}\\]/g, '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();

export const assTime = sec => {
  const c = Math.max(0, Math.round(sec * 100));
  const cs = c % 100, s = Math.floor(c / 100) % 60, m = Math.floor(c / 6000) % 60, h = Math.floor(c / 360000);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
};
const ms = sec => Math.round(sec * 1000);
const f = n => Number(n.toFixed(1));

const circlePath = r => {
  const k = f(r * 0.5523), d = r * 2;
  return `m ${r} 0 b ${r + k} 0 ${d} ${r - k} ${d} ${r} b ${d} ${r + k} ${r + k} ${d} ${r} ${d} b ${r - k} ${d} 0 ${r + k} 0 ${r} b 0 ${r - k} ${r - k} 0 ${r} 0`;
};
const rrectPath = (w, h, r) =>
  `m ${r} 0 l ${w - r} 0 b ${w} 0 ${w} 0 ${w} ${r} l ${w} ${h - r} b ${w} ${h} ${w} ${h} ${w - r} ${h} l ${r} ${h} b 0 ${h} 0 ${h} 0 ${h - r} l 0 ${r} b 0 0 0 0 ${r} 0`;

// pseudo random but deterministic, so the same Reel always renders the same way
const rnd = seed => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };

class Script {
  constructor() { this.lines = []; }
  add(layer, start, end, style, text) {
    if (end - start < 0.02) return;
    this.lines.push(`Dialogue: ${layer},${assTime(start)},${assTime(end)},${style},,0,0,0,,${text}`);
  }
  // Vector shape. opts: x,y (anchor centre), fill, fillA (opacity), line, lineW, lineA, blur, tags (extra override tags)
  shape(layer, start, end, path, o = {}) {
    const tags = [
      '\\an5', o.move ? `\\move(${o.move.join(',')})` : `\\pos(${f(o.x)},${f(o.y)})`, '\\p1',
      o.fill ? `\\1c${col(o.fill)}\\1a${alpha(o.fillA ?? 1)}` : '\\1a&HFF&',
      o.line ? `\\3c${col(o.line)}\\3a${alpha(o.lineA ?? 1)}\\bord${o.lineW ?? 4}` : '\\bord0',
      '\\shad0', o.blur ? `\\blur${o.blur}` : '', o.tags || ''
    ].join('');
    this.add(layer, start, end, 'Shape', `{${tags}}${path}{\\p0}`);
  }
  glyph(layer, start, end, ch, o = {}) {
    const tags = [
      '\\an5', o.move ? `\\move(${o.move.join(',')})` : `\\pos(${f(o.x)},${f(o.y)})`,
      `\\fs${o.size || 120}`, `\\1c${col(o.color || '#FFFFFF')}\\1a${alpha(o.opacity ?? 1)}`,
      o.outline ? `\\3c${col(o.outlineColor || '#0B1830')}\\bord${o.outline}` : '\\bord0', '\\shad0', o.tags || ''
    ].join('');
    this.add(layer, start, end, o.style || 'Icon', `{${tags}}${ch}`);
  }
}

const popTags = (dur = 0.34) => `\\fscx55\\fscy55\\t(0,${ms(dur * 0.6)},\\fscx112\\fscy112)\\t(${ms(dur * 0.6)},${ms(dur)},\\fscx100\\fscy100)`;

// ---------- words, timing, captions ----------
export function splitWords(text) { return clean(text).split(' ').filter(Boolean); }

// Spread words over [start,end] by length, giving punctuation a small natural pause.
export function wordTimes(text, start, end) {
  const words = splitWords(text);
  const weights = words.map(w => {
    const base = [...w.replace(/\p{M}/gu, '')].length + 1.5;
    return base + (/[,;:]$/.test(w) ? 2 : /[.?!।]$/.test(w) ? 4 : 0);
  });
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  let t = start;
  return words.map((w, i) => { const s = t; t += (end - start) * weights[i] / sum; return { w, s, e: t }; });
}

export function chunkWords(timed, maxWords = 4, maxChars = 22) {
  const chunks = [];
  let cur = [], chars = 0;
  for (const word of timed) {
    const len = [...word.w].length;
    if (cur.length && (cur.length >= maxWords || chars + len + 1 > maxChars)) { chunks.push(cur); cur = []; chars = 0; }
    cur.push(word); chars += len + 1;
    if (/[.?!।,]$/.test(word.w)) { chunks.push(cur); cur = []; chars = 0; }
  }
  if (cur.length) chunks.push(cur);
  // avoid a lonely last word
  if (chunks.length > 1 && chunks.at(-1).length === 1 && chunks.at(-2).length <= 3) chunks.splice(-2, 2, [...chunks.at(-2), ...chunks.at(-1)]);
  return chunks;
}

function emphasize(text) {
  const words = splitWords(text);
  if (words.length < 2) return words.join(' ');
  let best = 0;
  words.forEach((w, i) => { if ([...w.replace(/\p{M}/gu, '')].length >= [...words[best].replace(/\p{M}/gu, '')].length) best = i; });
  return words.map((w, i) => i === best ? `{\\1c${col(ACCENT)}}${w}{\\1c&HFFFFFF&}` : w).join(' ');
}

function captionEvents(script, timed, sceneEnd) {
  const chunks = chunkWords(timed);
  chunks.forEach((chunk, ci) => {
    const next = chunks[ci + 1]?.[0];
    const chunkEnd = next && next.s - chunk.at(-1).e < 0.35 ? next.s : Math.min(sceneEnd, chunk.at(-1).e + 0.18);
    chunk.forEach((word, wi) => {
      const start = word.s;
      const end = wi === chunk.length - 1 ? chunkEnd : chunk[wi + 1].s;
      const text = chunk.map((w, k) => k < wi ? w.w : k === wi ? `{\\1c${col(ACCENT)}}${w.w}{\\1c&HFFFFFF&}` : `{\\1a${alpha(0.55)}}${w.w}{\\1a&H00&}`).join(' ');
      const intro = wi === 0 ? '\\fad(60,0)\\fscx92\\fscy92\\t(0,110,\\fscx100\\fscy100)' : '';
      script.add(3, start, end, 'Cap', `{\\an5\\pos(${W / 2},${CAP_Y})${intro}}${text}`);
    });
  });
}

// slow drifting light blobs: gives every background depth and motion even without footage
function ambient(script, role, a, b, index) {
  const [, c1, c2] = PALETTE[role] || PALETTE.hook;
  for (let k = 0; k < 4; k++) {
    const seed = index * 17 + k * 5;
    const r = 130 + rnd(seed + 1) * 120;
    const x0 = rnd(seed + 2) * W, y0 = 120 + rnd(seed + 3) * (H - 360);
    const x1 = x0 + (rnd(seed + 4) - 0.5) * 360, y1 = y0 + (rnd(seed + 5) - 0.5) * 360;
    script.shape(0, a, b, circlePath(r), { move: [x0, y0, x1, y1, 0, ms(b - a)], fill: k % 2 ? c2 : '#FFFFFF', fillA: k % 2 ? 0.20 : 0.07, blur: 38 });
  }
  void c1;
}

// ---------- visuals per role ----------
function visuals(script, role, a, b, ctx) {
  const d = b - a;
  const mid = W / 2;
  const at = (dt) => a + dt;
  const secs = Math.max(1, Math.floor(d));

  if (role === 'hook') {
    script.glyph(1, a, b, '?', { x: mid + 20, y: 560, size: 900, opacity: 0.12, style: 'IconBold', tags: '\\frz-10\\t(0,' + ms(d) + ',\\frz-2)' });
    for (const [k, delay] of [[0, 0], [1, 0.28], [2, 0.56]]) {
      script.shape(1, at(delay), at(delay + 1.1), circlePath(120), { x: mid, y: HEAD_Y, line: ACCENT, lineA: 0.55, lineW: 6, tags: `\\fscx40\\fscy40\\t(0,1100,\\fscx330\\fscy330\\3a&HFF&)` });
    }
    script.shape(4, a, at(0.2), `m 0 0 l ${W} 0 l ${W} ${H} l 0 ${H}`, { x: mid, y: H / 2, fill: '#FFFFFF', fillA: 0.55, tags: `\\t(0,200,\\1a&HFF&)` });
  }

  if (role === 'moment') {
    const bubbles = [
      { x: 70, w: 330, y: 215, from: -400, color: '#FFFFFF', op: 0.20, delay: 0.0 },
      { x: 300, w: 340, y: 320, from: 800, color: BRAND, op: 0.42, delay: 0.35 },
      { x: 70, w: 380, y: 425, from: -400, color: '#FFFFFF', op: 0.20, delay: 0.7 },
    ];
    bubbles.forEach((bb, k) => {
      const h = 78;
      script.shape(1, at(bb.delay), b, rrectPath(bb.w, h, 28), { move: [bb.from + bb.w / 2, bb.y + h / 2, bb.x + bb.w / 2, bb.y + h / 2, ms(bb.delay), ms(bb.delay + 0.3)], fill: bb.color, fillA: bb.op, line: '#FFFFFF', lineA: 0.35, lineW: 2 });
      for (const [j, wf] of [[0, 0.72], [1, 0.46]]) {
        script.shape(2, at(bb.delay + 0.3), b, rrectPath(bb.w * wf, 11, 5), { x: bb.x + 28 + bb.w * wf / 2, y: bb.y + 26 + j * 24, fill: '#FFFFFF', fillA: 0.75, tags: `\\fscx1\\t(0,260,\\fscx100)` });
      }
    });
    // unread badge
    script.shape(2, at(1.05), b, circlePath(24), { x: 70 + 380 + 6, y: 425 - 2, fill: '#FF3B3B', fillA: 1, line: '#FFFFFF', lineW: 3, tags: '\\fscx30\\fscy30\\t(0,150,\\fscx125\\fscy125)\\t(150,260,\\fscx100\\fscy100)' });
    script.glyph(3, at(1.05), b, '3', { x: 70 + 380 + 6, y: 425 - 2, size: 26, style: 'IconBold', color: '#FFFFFF', tags: '\\fscx30\\fscy30\\t(0,150,\\fscx125\\fscy125)\\t(150,260,\\fscx100\\fscy100)' });
  }

  if (role === 'problem') {
    script.glyph(1, a, b, '!', { x: mid, y: 600, size: 900, opacity: 0.11, color: '#FFB020', style: 'IconBold', tags: '\\frz8' });
    script.shape(1, a, at(0.9), circlePath(140), { x: mid, y: DECOR_Y, line: '#FFB020', lineA: 0.6, lineW: 6, tags: '\\fscx50\\fscy50\\t(0,900,\\fscx240\\fscy240\\3a&HFF&)' });
    const shake = '\\t(0,90,\\frz9)\\t(90,180,\\frz-9)\\t(180,270,\\frz6)\\t(270,360,\\frz0)';
    let pulse = '';
    for (let k = 0; k < secs; k++) pulse += `\\t(${ms(0.5 + k)},${ms(0.9 + k)},\\fscx108\\fscy108)\\t(${ms(0.9 + k)},${ms(1.3 + k)},\\fscx100\\fscy100)`;
    script.glyph(2, a, b, '\u26A0', { x: mid, y: DECOR_Y, size: 250, color: '#FFB020', outline: 5, outlineColor: '#3A0F1A', tags: `\\fscx60\\fscy60\\t(0,200,\\fscx110\\fscy110)\\t(200,300,\\fscx100\\fscy100)${shake}${pulse}` });
  }

  if (role === 'fix') {
    const nodes = [{ x: 140, g: '\u2709' }, { x: mid, g: '\u26A1' }, { x: W - 140, g: '\u2713' }];
    nodes.forEach((n, k) => {
      const t0 = 0.1 + k * 0.45;
      script.shape(1, at(t0), b, circlePath(78), { x: n.x, y: DECOR_Y, fill: k === 1 ? BRAND : '#FFFFFF', fillA: k === 1 ? 0.95 : 0.16, line: k === 1 ? '#FFFFFF' : BRAND, lineW: 5, tags: popTags(0.3) });
      script.glyph(2, at(t0), b, n.g, { x: n.x, y: DECOR_Y + 2, size: 86, color: k === 1 ? '#062B2A' : '#FFFFFF', tags: popTags(0.3) });
      if (k < 2) {
        const nx = nodes[k + 1].x, x0 = n.x + 96, x1 = nx - 96;
        script.shape(1, at(t0 + 0.28), b, rrectPath(x1 - x0, 8, 4), { x: (x0 + x1) / 2, y: DECOR_Y, fill: ACCENT, fillA: 0.95, tags: `\\fscx1\\t(0,250,\\fscx100)` });
        script.glyph(2, at(t0 + 0.5), b, '\u25B6', { x: x1 + 2, y: DECOR_Y, size: 34, color: ACCENT, tags: '\\fscx40\\fscy40\\t(0,150,\\fscx100\\fscy100)' });
      }
    });
    // energy pulse travelling along the flow
    for (let k = 0; k < secs; k++) script.shape(3, at(1.4 + k * 1.1), at(2.4 + k * 1.1), circlePath(11), { move: [140, DECOR_Y, W - 140, DECOR_Y, 0, 1000], fill: '#FFFFFF', fillA: 0.9, blur: 2 });
  }

  if (role === 'benefit') {
    script.shape(1, a, b, circlePath(116), { x: mid, y: DECOR_Y, fill: '#2EE6A8', fillA: 0.22, line: '#2EE6A8', lineW: 7, tags: popTags(0.4) });
    script.glyph(2, a, b, '\u2713', { x: mid, y: DECOR_Y + 6, size: 210, color: '#FFFFFF', outline: 4, outlineColor: '#0A5A45', tags: `${popTags(0.45)}` });
    for (const delay of [0.15, 0.85]) script.shape(1, at(delay), at(delay + 1.1), circlePath(116), { x: mid, y: DECOR_Y, line: '#2EE6A8', lineA: 0.6, lineW: 5, tags: '\\t(0,1100,\\fscx210\\fscy210\\3a&HFF&)' });
    const palette = [ACCENT, BRAND, '#FFFFFF', '#FF7AB6', '#7AB6FF'];
    for (let k = 0; k < 18; k++) {
      const x0 = mid + (rnd(k + 1) - 0.5) * 120, x1 = mid + (rnd(k + 40) - 0.5) * 640;
      const y1 = DECOR_Y - 60 - rnd(k + 90) * 220, delay = rnd(k + 7) * 0.25, life = 1.1 + rnd(k + 13) * 0.9;
      const size = 7 + rnd(k + 5) * 9;
      script.shape(3, at(delay), at(delay + life), k % 3 === 0 ? rrectPath(size * 1.6, size * 0.8, 2) : circlePath(size / 2), { move: [x0, DECOR_Y + 20, x1, y1, 0, ms(life)], fill: palette[k % palette.length], fillA: 0.95, tags: `\\frz${Math.round(rnd(k) * 360)}\\t(${ms(life * 0.55)},${ms(life)},\\1a&HFF&)` });
    }
  }

  if (role === 'cta') {
    const key = clean(ctx.cta || 'DM GROWTH');
    script.glyph(1, a, b, '\u2192', { x: 640, y: 520, size: 700, opacity: 0.08, style: 'IconBold', tags: '\\frz-12' });
    for (let k = 0; k < secs + 1; k++) script.shape(1, at(0.25 + k * 1.2), at(1.45 + k * 1.2), rrectPath(520, 120, 60), { x: mid, y: DECOR_Y, line: ACCENT, lineA: 0.7, lineW: 5, tags: '\\t(0,1200,\\fscx125\\fscy145\\3a&HFF&)' });
    let pulse = '';
    for (let k = 0; k < secs + 1; k++) pulse += `\\t(${ms(0.8 + k * 1.2)},${ms(1.15 + k * 1.2)},\\fscx105\\fscy105)\\t(${ms(1.15 + k * 1.2)},${ms(1.5 + k * 1.2)},\\fscx100\\fscy100)`;
    script.shape(2, a, b, rrectPath(520, 120, 60), { x: mid, y: DECOR_Y, fill: ACCENT, fillA: 1, tags: `${popTags(0.4)}${pulse}` });
    script.add(3, a, b, 'Btn', `{\\an5\\pos(${mid},${DECOR_Y - 2})${popTags(0.4)}${pulse}}${key}`);
    script.glyph(3, at(0.5), b, '\u2193', { move: [mid, DECOR_Y + 105, mid, DECOR_Y + 132, 0, 500], size: 60, color: '#FFFFFF', outline: 3, outlineColor: '#0A1730' });
  }
}

function headline(script, role, text, a, b) {
  const size = role === 'hook' ? 92 : role === 'cta' ? 80 : 76;
  const rise = `\\move(${W / 2},${HEAD_Y + 55},${W / 2},${HEAD_Y},0,260)`;
  const out = `\\fad(0,${ms(0.22)})`;
  let anim = `${popTags(0.34)}`;
  if (role === 'hook') anim = `\\blur10\\fscx45\\fscy45\\t(0,180,\\blur0\\fscx118\\fscy118)\\t(180,330,\\fscx100\\fscy100)`;
  if (role === 'problem') anim += '\\t(300,380,\\frz2)\\t(380,460,\\frz-2)\\t(460,540,\\frz0)';
  script.add(3, a, b, 'Head', `{\\an5${rise}${out}\\fs${size}${anim}}${emphasize(text)}`);
}

export function buildAss({ slides, scenes, cta = 'DM GROWTH', brand = 'SHRIKANTAI INNOVATIONS  \u2022  AI GROWTH SOLUTIONS' }) {
  const script = new Script();
  const total = scenes.at(-1).end;
  const roles = sceneRoles(scenes.length);

  // progress bar (Instagram-story style) and brand tag
  const gap = 8, pad = 44, segW = (W - pad * 2 - gap * (scenes.length - 1)) / scenes.length;
  scenes.forEach((sc, i) => {
    const x = pad + i * (segW + gap) + segW / 2;
    script.shape(5, 0, total, rrectPath(segW, 6, 3), { x, y: 64, fill: '#FFFFFF', fillA: 0.28 });
    script.shape(6, sc.start, total, rrectPath(segW, 6, 3), { x: pad + i * (segW + gap) + segW / 2, y: 64, fill: '#FFFFFF', fillA: 0.95, tags: `\\fscx1\\t(0,${ms(sc.end - sc.start)},\\fscx100)` });
  });
  script.add(5, 0, total, 'Brand', `{\\an4\\pos(${pad},104)}${clean(brand)}`);

  scenes.forEach((sc, i) => {
    const role = roles[i];
    ambient(script, role, sc.start, sc.end, i);
    visuals(script, role, sc.start, sc.end, { cta });
    headline(script, role, slides[i], sc.start, sc.end);
    captionEvents(script, wordTimes(sc.voice, sc.voiceStart, sc.voiceEnd), sc.end);
  });

  const style = (name, font, size, primary, outline, bold, outlineW, shadow, spacing = 0) =>
    `Style: ${name},${font},${size},${styleCol(primary)},${styleCol('#FFFFFF')},${styleCol(outline)},&H80000000,${bold ? -1 : 0},0,0,0,100,100,${spacing},0,1,${outlineW},${shadow},5,50,50,0,1`;
  return [
    '[Script Info]', 'ScriptType: v4.00+', `PlayResX: ${W}`, `PlayResY: ${H}`, 'WrapStyle: 0', 'ScaledBorderAndShadow: yes', '',
    '[V4+ Styles]',
    'Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
    style('Head', 'Noto Sans Devanagari', 76, '#FFFFFF', '#140A2A', true, 7, 3),
    style('Cap', 'Noto Sans Devanagari', 52, '#FFFFFF', '#0B1226', true, 6, 2),
    style('Brand', 'Noto Sans Devanagari', 21, '#FFFFFF', '#0B1226', true, 2, 0, 1.5),
    style('Btn', 'Noto Sans Devanagari', 46, '#10203A', '#10203A', true, 0, 0),
    style('Icon', 'DejaVu Sans', 120, '#FFFFFF', '#0B1226', false, 0, 0),
    style('IconBold', 'DejaVu Sans', 120, '#FFFFFF', '#0B1226', true, 0, 0),
    style('Shape', 'DejaVu Sans', 20, '#FFFFFF', '#FFFFFF', false, 0, 0),
    '', '[Events]', 'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text',
    ...script.lines
  ].join('\n') + '\n';
}

// Voice always starts a touch after the scene (so the headline lands first), except the hook which must speak at once.
export function planTimeline(voiceDurations, { hookLead = 0.12, lead = 0.3, tail = 0.22, finalTail = 1.1 } = {}) {
  let t = 0;
  return voiceDurations.map((dur, i) => {
    const l = i === 0 ? hookLead : lead;
    const last = i === voiceDurations.length - 1;
    const start = t, voiceStart = start + l, voiceEnd = voiceStart + dur;
    const end = voiceEnd + (last ? finalTail : tail);
    t = end;
    return { start, voiceStart, voiceEnd, end };
  });
}
