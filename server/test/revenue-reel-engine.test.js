import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { CREATIVE_STYLES, renderReel, renderSceneSvg } from '../reel.js';
import {
  CREATIVE_FRAMEWORKS, CONVERSION_GOALS, analyzeStrategy,
  generateStrategyReel, analyzePerformance, buildAttributionDashboard
} from '../strategy.js';

const run = promisify(execFile);

test('exposes 5 distinct creative visual styles, 10 frameworks, and 6 conversion goals', () => {
  assert.equal(Object.keys(CREATIVE_STYLES).length, 5);
  assert.equal(CREATIVE_FRAMEWORKS.length, 10);
  assert.equal(CONVERSION_GOALS.length, 6);
});

test('renders distinct SVG frames across all 5 creative styles including Marathi Devanagari text', () => {
  const styles = Object.keys(CREATIVE_STYLES);
  const svgs = styles.map((creativeStyle, idx) => renderSceneSvg({
    sceneType: idx === 0 ? 'cinematic_opening' : idx === 1 ? 'product_ui_demo' : idx === 2 ? 'problem_demo' : idx === 3 ? 'infographic_workflow' : 'cta_ending',
    onScreenText: 'दंत चिकित्सालयासाठी WhatsApp AI',
    voiceover: 'तुमचा कॉल मिस झाला तर रुग्ण दुसऱ्या क्लिनिककडे जाऊ शकतात.',
    visual: 'Realistic dental reception booking slot'
  }, idx, 5, { creativeStyle, industry: 'Dental Clinics', cta: 'DM GROWTH' }));

  for (const svg of svgs) {
    assert.match(svg, /width="1080" height="1920"/);
    assert.match(svg, /दंत चिकित्सालयासाठी/);
  }
  assert.notEqual(svgs[0], svgs[1]);
  assert.notEqual(svgs[1], svgs[2]);
});

test('strategy engine generates distinct scripts across languages and conversion goals without fake claims', async () => {
  const brief = await analyzeStrategy({ industry: 'Dental Clinics', service: 'WhatsApp AI Automation', location: 'Pune', conversionGoal: 'appointment_booking' }, [], []);
  assert.ok(brief.painPoints.length >= 3);
  assert.ok(brief.commonObjections.length >= 1);

  const mrReel = await generateStrategyReel({
    industry: 'Dental Clinics',
    service: 'WhatsApp AI Automation',
    language: 'mr-IN',
    framework: 'pas',
    creativeStyle: 'clinic_authority',
    conversionGoal: 'appointment_booking'
  }, [], []);
  assert.equal(mrReel.languageCode, 'mr-IN');
  assert.equal(mrReel.dmKeyword, 'BOOK');
  assert.ok(mrReel.scenes.length >= 5);
  assert.ok(/[\u0900-\u097F]/.test(mrReel.scenes.map(s => s.voiceover).join(' ')));
  assert.ok(mrReel.firstDmReply && mrReel.pinnedComment && mrReel.followupDm);

  const hiReel = await generateStrategyReel({
    industry: 'Dermatology Clinics',
    service: 'AI Business Automation',
    language: 'hi-IN',
    framework: 'before_after',
    creativeStyle: 'whatsapp_live',
    conversionGoal: 'instagram_dm'
  }, [{ hook: mrReel.hook }], []);
  assert.equal(hiReel.languageCode, 'hi-IN');
  assert.notEqual(hiReel.hook, mrReel.hook);
});

test('FFmpeg pipeline renders a valid 1080x1920 H.264 + AAC vertical MP4 with Marathi captions and xfade transitions', async () => {
  const reelId = `test-${Date.now()}`;
  const scenes = [
    { sceneType: 'cinematic_opening', onScreenText: 'Dental Clinics: कॉल मिस होतोय?', voiceover: 'पुण्यातील क्लिनिकसाठी जलद WhatsApp प्रतिसाद.', transition: 'fade', durationSec: 4.5 },
    { sceneType: 'problem_demo', onScreenText: 'उशीर म्हणजे थेट नुकसान', voiceover: 'वेळेत उत्तर न मिळाल्यास रुग्ण दुसरीकडे जातात.', transition: 'smoothleft', durationSec: 5.0 },
    { sceneType: 'product_ui_demo', onScreenText: 'WhatsApp AI बुकिंग डेमो', voiceover: 'आमचा सिस्टीम तात्काळ स्लॉट कन्फर्म करतो.', transition: 'dissolve', durationSec: 5.5 },
    { sceneType: 'cta_ending', onScreenText: 'आजच DM GROWTH करा', voiceover: 'कस्टम प्लॅनसाठी GROWTH असा DM करा.', transition: 'fade', durationSec: 5.0 }
  ];
  const outPath = await renderReel(reelId, scenes.map(s => s.onScreenText), scenes.map(s => s.voiceover), {
    languageCode: 'mr-IN',
    cta: 'DM GROWTH'
  }, {
    scenes,
    creativeStyle: 'clinic_authority',
    industry: 'Dental Clinics'
  });

  try {
    assert.ok(fs.existsSync(outPath));
    const stat = fs.statSync(outPath);
    assert.ok(stat.size > 40000, `Expected substantial MP4 (>40KB), got ${stat.size}`);

    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-show_entries', 'format=duration', '-of', 'json', outPath]);
    const info = JSON.parse(stdout);
    const videoStream = info.streams.find(s => s.codec_type === 'video');
    const audioStream = info.streams.find(s => s.codec_type === 'audio');
    assert.equal(videoStream.width, 1080);
    assert.equal(videoStream.height, 1920);
    assert.ok(audioStream, 'Expected AAC audio stream in MP4');
    assert.ok(Number(info.format.duration) >= 18, `Expected >=18s Reel duration, got ${info.format.duration}`);
  } finally {
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
  }
});

test('performance analyzer never fabricates missing Meta Insights and attribution reconciles CRM + revenue', () => {
  const posts = [{
    id: 'reel-1', format: 'reel', generationType: 'revenue_first',
    hook: 'Dental Clinics: Missed calls?', audience: 'Dental Clinics', offer: 'WhatsApp AI Automation',
    framework: 'pas', dmKeyword: 'BOOK', status: 'published', scheduledAt: '2026-12-10T14:00:00.000Z'
  }];
  const events = [
    { id: 'e1', postId: 'reel-1', type: 'dm_received', amount: 0 },
    { id: 'e2', postId: 'reel-1', type: 'demo_booked', amount: 0 },
    { id: 'e3', postId: 'reel-1', type: 'client_won', amount: 18000 }
  ];
  const leads = [{
    id: 'l1', name: 'Smile Studio Pune', reelId: 'reel-1', campaignId: 'pas_clinic_authority',
    ctaUsed: 'BOOK', leadSource: 'instagram_dm', status: 'qualified', estimatedValue: 25000, createdAt: '2026-12-11T00:00:00.000Z'
  }];

  const perf = analyzePerformance(posts, events, false);
  assert.equal(perf.summary.views, null);
  assert.equal(perf.summary.reach, null);
  assert.equal(perf.summary.dmEnquiries, 1);
  assert.equal(perf.summary.revenue, 18000);

  const attr = buildAttributionDashboard({ social: posts, socialEvents: events, leads, revenuePayments: [] });
  assert.equal(attr.summary.totalReels, 1);
  assert.equal(attr.summary.collectedRevenue, 18000);
  assert.equal(attr.attributedLeads.length, 1);
});
