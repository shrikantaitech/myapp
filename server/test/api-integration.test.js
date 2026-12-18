import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import crypto from 'node:crypto';
import { registerSocial } from '../social.js';

test('end-to-end HTTP workflow: strategy -> multi-style Reel render -> Range MP4 -> CRM capture -> revenue attribution', async () => {
  const db = { leads: [], proposals: [], followups: [], activity: [], rejected: [], social: [], socialEvents: [], revenuePayments: [], revenueSubscriptions: [] };
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  registerSocial(app, {
    getDb: () => db,
    save: () => {},
    log: () => {},
    id: () => crypto.randomUUID()
  });

  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Config endpoint returns 5 creative styles, 10 frameworks, 6 conversion goals
    const cfg = await (await fetch(`${base}/api/social/config`)).json();
    assert.equal(cfg.creativeStyles.length, 5);
    assert.equal(cfg.frameworks.length, 10);
    assert.equal(cfg.conversionGoals.length, 6);

    // 2. Strategy analyzer builds dental brief
    const strat = await (await fetch(`${base}/api/social/strategy/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ industry: 'Dental Clinics', service: 'WhatsApp AI Automation', location: 'Pune', conversionGoal: 'appointment_booking' })
    })).json();
    assert.equal(strat.ok, true);
    assert.ok(strat.analysis.painPoints.length >= 3);

    // 3. Generate a Marathi Reel with clinic_authority and wait for background FFmpeg render
    const gen = await (await fetch(`${base}/api/social/revenue/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        industry: 'Dental Clinics',
        audience: 'Dental clinic owners',
        service: 'WhatsApp AI Automation',
        language: 'mr-IN',
        framework: 'pas',
        creativeStyle: 'clinic_authority',
        conversionGoal: 'appointment_booking',
        style: 'professional',
        voiceGender: 'male'
      })
    })).json();
    assert.equal(gen.ok, true);
    assert.ok(gen.mediaUrl.startsWith('/media/'));

    let jobStatus = 'queued';
    for (let i = 0; i < 60; i++) {
      const jobs = await (await fetch(`${base}/api/social/jobs`)).json();
      const found = jobs.jobs.find(j => j.id === gen.post.id);
      jobStatus = found?.status || 'unknown';
      if (jobStatus === 'completed' || jobStatus === 'failed') break;
      await new Promise(r => setTimeout(r, 500));
    }
    assert.equal(jobStatus, 'completed');

    // 4. Verify Range playback support (206 Partial Content for mobile/HTML5 video)
    const rangeRes = await fetch(`${base}${gen.mediaUrl}`, { headers: { Range: 'bytes=0-1023' } });
    assert.equal(rangeRes.status, 206);
    assert.match(rangeRes.headers.get('content-type') || '', /video\/mp4/);
    const buf = await rangeRes.arrayBuffer();
    assert.equal(buf.byteLength, 1024);

    // 5. Capture consented lead into CRM & record won revenue
    const cap = await (await fetch(`${base}/api/social/attribution/capture-lead`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postId: gen.post.id,
        name: 'SmileCare Dental Pune',
        phone: '+919822001122',
        channel: 'whatsapp_reel',
        estimatedValue: 30000,
        demoBooked: true,
        consent: true
      })
    })).json();
    assert.equal(cap.ok, true);
    assert.equal(db.leads.length, 1);
    assert.equal(db.leads[0].reelId, gen.post.id);

    const won = await (await fetch(`${base}/api/social/attribution`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ postId: gen.post.id, type: 'client_won', amount: 30000, note: 'Annual rollout' })
    })).json();
    assert.equal(won.ok, true);

    // 6. Verify performance report & attribution dashboard
    const perf = await (await fetch(`${base}/api/social/performance`)).json();
    assert.equal(perf.summary.views, null);
    assert.equal(perf.summary.revenue, 30000);

    const dash = await (await fetch(`${base}/api/social/attribution/dashboard`)).json();
    assert.equal(dash.summary.totalReels, 1);
    assert.equal(dash.summary.collectedRevenue, 30000);
    assert.equal(dash.attributedLeads.length, 1);

    // 7. Verify error recovery on non-existent Reel delete/render
    const errRes = await fetch(`${base}/api/social/missing-id/render`, { method: 'POST' });
    assert.equal(errRes.status, 404);
  } finally {
    server.close();
  }
});
