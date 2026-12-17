import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneRoles, wordTimes, chunkWords, planTimeline, buildAss, assTime, clean } from '../reelfx.js';

test('scene roles always start with a hook and end with a CTA', () => {
  assert.deepEqual(sceneRoles(6), ['hook', 'moment', 'problem', 'fix', 'benefit', 'cta']);
  for (const n of [2, 3, 5, 7]) { const r = sceneRoles(n); assert.equal(r.length, n); assert.equal(r[0], 'hook'); assert.equal(r.at(-1), 'cta'); }
});

test('word timing covers the whole spoken window without overlap', () => {
  const words = wordTimes('तुमचं रोजचं कोणतं काम repeat होतं?', 1, 4);
  assert.equal(words.length, 6);
  assert.equal(words[0].s, 1);
  assert.ok(Math.abs(words.at(-1).e - 4) < 1e-9);
  words.slice(1).forEach((w, i) => assert.ok(Math.abs(w.s - words[i].e) < 1e-9));
});

test('captions are chunked into short readable groups', () => {
  const chunks = chunkWords(wordTimes('one two three four five six seven eight nine ten', 0, 5));
  assert.ok(chunks.every(c => c.length <= 4));
  assert.equal(chunks.flat().length, 10);
  assert.ok(chunks.at(-1).length > 1, 'no lonely last word');
});

test('timeline gives each scene exactly its spoken length plus lead and tail', () => {
  const tl = planTimeline([2, 3, 2.5]);
  assert.equal(tl[0].start, 0);
  tl.slice(1).forEach((t, i) => assert.equal(t.start, tl[i].end));
  assert.ok(tl[0].voiceStart < tl[1].voiceStart - tl[1].start + tl[0].start + 1, 'hook speaks almost immediately');
  assert.ok(Math.abs(tl[1].voiceEnd - tl[1].voiceStart - 3) < 1e-9);
});

test('ASS script is well formed, escapes user text and covers every scene', () => {
  const slides = ['Hook {bad}\\text', 'Problem', 'Moment', 'Fix', 'Benefit', 'DM करा: AI'];
  const voice = slides.map(s => `${s} बोलणे आहे येथे`);
  const timeline = planTimeline([2, 2, 2, 2, 2, 2]);
  const ass = buildAss({ slides, scenes: timeline.map((t, i) => ({ ...t, voice: voice[i] })), cta: 'DM GROWTH' });
  assert.match(ass, /\[Script Info\][\s\S]*\[V4\+ Styles\][\s\S]*\[Events\]/);
  assert.ok(!ass.includes('{bad}'), 'braces are stripped from user text');
  assert.equal(clean('a {b}\n c'), 'a b c');
  assert.ok(/Dialogue: \d,\d:\d\d:\d\d\.\d\d,\d:\d\d:\d\d\.\d\d,Head,/.test(ass));
  assert.equal((ass.match(/,Head,,/g) || []).length, 6);
  assert.ok(ass.includes('DM GROWTH'));
  for (const line of ass.split('\n').filter(l => l.startsWith('Dialogue:'))) {
    const [, start, end] = line.split(',');
    assert.ok(start <= end, `event ends before it starts: ${line.slice(0, 80)}`);
  }
});

test('ASS timestamps use centiseconds', () => {
  assert.equal(assTime(61.234), '0:01:01.23');
});
