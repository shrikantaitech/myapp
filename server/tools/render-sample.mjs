// Local preview without spending Sarvam credits:  REEL_MOCK_TTS=1 node tools/render-sample.mjs [mr|hi|en] [idea] [out.mp4]
// Remove REEL_MOCK_TTS (and set SARVAM_API_KEY) to hear the real voice. Set PEXELS_API_KEY to try stock footage.
import fs from 'fs';
import { planTemplate } from '../templates.js';
import { renderReel } from '../reel.js';

const [lang = 'mr', idea = 'workflow automation', outFile = `sample-${lang}.mp4`] = process.argv.slice(2);
const plan = planTemplate(idea, lang);
const slides = plan.scenes.map(s => s.screen);
const voice = plan.scenes.map(s => s.voice);
const visuals = ['small shop owner phone', 'person typing laptop', 'stressed office worker', 'automation dashboard screen', 'happy business owner', ''];
const started = Date.now();
const file = await renderReel(`sample-${Date.now()}`, slides, voice, { languageCode: `${lang}-IN`, cta: 'DM GROWTH' }, { visuals });
fs.copyFileSync(file, outFile);
console.log(`node maxRSS ${(process.resourceUsage().maxRSS / 1024).toFixed(0)} MB;`, `Rendered ${outFile} in ${((Date.now() - started) / 1000).toFixed(1)}s (${(fs.statSync(outFile).size / 1e6).toFixed(2)} MB)`);
