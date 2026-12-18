import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import { registerRevenue, applyRazorpayEvent, buildDailyReport, razorpaySignatureOk, offerReply, slugify, istDay } from '../revenue.js';
import { matchesKeyword } from '../igagent.js';

const hmac = (raw, secret) => crypto.createHmac('sha256', secret).update(raw).digest('hex');

test('razorpay signature: accepts only the exact HMAC of the raw body', () => {
  const raw = Buffer.from('{"a":1}');
  assert.equal(razorpaySignatureOk(raw, hmac(raw, 's'), 's'), true);
  assert.equal(razorpaySignatureOk(raw, hmac(raw, 'x'), 's'), false);
  assert.equal(razorpaySignatureOk(raw, '', 's'), false);
  assert.equal(razorpaySignatureOk(raw, hmac(raw, 's'), ''), false);
});

test('keyword matching supports several offer keywords and ignores partial words', () => {
  assert.equal(matchesKeyword('please send GROW guide', ['GROW', 'PLAN']), true);
  assert.equal(matchesKeyword('send plan', ['GROW', 'PLAN']), true);
  assert.equal(matchesKeyword('growing fast', ['GROW']), false);
  assert.equal(matchesKeyword('hello', 'AI'), false);
});

test('offer reply is fixed wording, marks affiliate links and follows the buyer language', () => {
  const o = { name: 'Reels Kit', price: 199, description: 'Templates', kind: 'affiliate' };
  assert.match(offerReply('hi', o, 'https://x/go/a'), /affiliate link/);
  assert.match(offerReply('हो', { ...o, kind: 'product' }, 'https://x/go/a'), /नमस्कार/);
});

const paidEvent = (ref, linkId, paise, payId = 'pay_1') => ({ event: 'payment_link.paid', payload: { payment_link: { entity: { id: linkId, reference_id: ref, amount_paid: paise } }, payment: { entity: { id: payId, amount: paise } } } });

test('paid event marks revenue once, attributes to the Reel, and creates a won lead', () => {
  const db = { revenuePayments: [{ id: 'p1', customer: 'Asha', email: 'a@x.in', phone: '', amount: 199, service: 'Kit', reference: 'plink_1', reelId: 'r1', status: 'pending', source: 'razorpay' }], social: [{ id: 'r1', hook: 'Hook' }], leads: [], socialEvents: [] };
  const first = applyRazorpayEvent(db, paidEvent('p1', 'plink_1', 19900));
  assert.equal(first.changed, true);
  assert.equal(db.revenuePayments[0].status, 'paid');
  assert.equal(db.socialEvents.length, 1);
  assert.equal(db.socialEvents[0].amount, 199);
  assert.equal(db.leads[0].status, 'won');
  const again = applyRazorpayEvent(db, paidEvent('p1', 'plink_1', 19900));
  assert.equal(again.changed, false);
  assert.equal(db.socialEvents.length, 1);
});

test('an underpaid event never marks the sale as paid', () => {
  const db = { revenuePayments: [{ id: 'p1', customer: 'A', amount: 500, service: 'S', reference: 'l', status: 'pending', source: 'razorpay' }], leads: [] };
  const r = applyRazorpayEvent(db, paidEvent('p1', 'l', 10000));
  assert.equal(r.mismatch, true);
  assert.equal(db.revenuePayments[0].status, 'pending');
});

test('daily report totals today, counts clicks and gives honest next actions', () => {
  const ms = Date.parse('2026-12-18T10:00:00Z'), day = istDay(ms);
  const db = {
    offers: [{ id: 'o', active: true }],
    revenuePayments: [{ status: 'paid', amount: 300, paidAt: '2026-12-18T05:00:00Z' }, { status: 'paid', amount: 100, paidAt: '2026-12-10T05:00:00Z' }],
    linkStats: { o: { clicks: 5, byDay: { [day]: 5 } } }, leads: [{ createdAt: '2026-12-18T04:00:00Z' }],
    social: [{ id: 'r', hook: 'H', status: 'published', publishedAt: '2026-12-17T10:00:00Z', insights: { reach: 900 } }], socialEvents: []
  };
  const r = buildDailyReport(db, ms);
  assert.equal(r.revenueToday, 300);
  assert.equal(r.revenueMonth, 400);
  assert.equal(r.clicksToday, 5);
  assert.equal(r.leadsToday, 1);
  assert.ok(r.next.length >= 1);
  assert.equal(buildDailyReport({ offers: [] }, ms).next[0].startsWith('Create one active offer'), true);
});

test('slugify keeps urls safe', () => { assert.equal(slugify('Reels Kit ₹199!!'), 'reels-kit-199'); });

async function boot(env, db) {
  const app = express();
  app.use(express.json({ verify: (req, _r, buf) => { req.rawBody = buf; } }));
  registerRevenue(app, { getDb: () => db, save() {}, log() {}, id: () => crypto.randomUUID() }, env);
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => server.close(r)) };
}

test('end to end: offer -> tracked link -> checkout -> signed webhook -> delivery', async () => {
  const env = { RAZORPAY_KEY_ID: 'k', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'whsec', PUBLIC_URL: 'https://app.test' };
  const db = { leads: [], social: [], socialEvents: [], revenuePayments: [] };
  const realFetch = globalThis.fetch;
  const { base, close } = await boot(env, db);
  const call = (url, opts) => realFetch(url, opts);
  globalThis.fetch = (url, opts) => String(url).startsWith('https://api.razorpay.com')
    ? Promise.resolve(new Response(JSON.stringify({ id: 'plink_9', short_url: 'https://rzp.io/i/abc' }), { status: 200 }))
    : realFetch(url, opts);
  try {
    let r = await call(`${base}/api/offers`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Reels Kit', price: 199, kind: 'product', keyword: 'grow', deliveryUrl: 'https://files.test/kit.pdf' }) });
    assert.equal(r.status, 201);
    const { offer } = await r.json();
    assert.equal(offer.keyword, 'GROW');

    r = await call(`${base}/go/${offer.slug}?r=reel1`, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 iPhone' } });
    assert.equal(r.status, 302);
    assert.equal(r.headers.get('location'), `/buy/${offer.slug}?r=reel1`);
    await call(`${base}/go/${offer.slug}`, { redirect: 'manual', headers: { 'user-agent': 'facebookexternalhit/1.1' } });
    assert.equal(db.linkStats[offer.id].clicks, 1); // the link-preview bot is not counted

    r = await call(`${base}/public/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ offer: offer.slug, name: 'Asha', email: 'asha@x.in' }) });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).url, 'https://rzp.io/i/abc');
    const pending = db.revenuePayments[0];
    assert.equal(pending.status, 'pending');

    const body = JSON.stringify(paidEvent(pending.id, 'plink_9', 19900));
    r = await call(`${base}/webhooks/razorpay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'bad' }, body });
    assert.equal(r.status, 400);
    assert.equal(pending.status, 'pending');
    r = await call(`${base}/webhooks/razorpay`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': hmac(body, 'whsec') }, body });
    assert.equal(r.status, 200);
    assert.equal(pending.status, 'paid');

    r = await call(`${base}/thanks/${pending.id}`);
    assert.match(await r.text(), /files\.test\/kit\.pdf/);
  } finally { globalThis.fetch = realFetch; await close(); }
});

test('instagram webhook: bad signature is refused, good signature replies with the tracked offer link', async () => {
  const env = { IG_APP_SECRET: 'appsecret', IG_VERIFY_TOKEN: 'vt', IG_USER_ID: '111', IG_ACCESS_TOKEN: 'tok', PUBLIC_URL: 'https://app.test' };
  const db = { leads: [], social: [{ id: 'reelA', igId: 'media9' }], offers: [{ id: 'o1', slug: 'kit', name: 'Reels Kit', price: 199, kind: 'product', keyword: 'GROW', active: true, description: '' }] };
  const realFetch = globalThis.fetch, sent = [];
  const { base, close } = await boot(env, db);
  globalThis.fetch = (url, opts) => String(url).includes('graph.facebook.com')
    ? (sent.push({ url: String(url), body: opts?.body ? JSON.parse(opts.body) : null }), Promise.resolve(new Response(JSON.stringify({ username: 'asha' }), { status: 200 })))
    : realFetch(url, opts);
  try {
    let r = await realFetch(`${base}/webhooks/instagram?hub.mode=subscribe&hub.verify_token=vt&hub.challenge=42`);
    assert.equal(await r.text(), '42');
    const payload = JSON.stringify({ entry: [{ changes: [{ field: 'comments', value: { id: 'c1', text: 'GROW please', from: { id: '222', username: 'asha' }, media: { id: 'media9' } } }] }] });
    r = await realFetch(`${base}/webhooks/instagram`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': 'sha256=bad' }, body: payload });
    assert.equal(r.status, 403);
    r = await realFetch(`${base}/webhooks/instagram`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': `sha256=${hmac(payload, 'appsecret')}` }, body: payload });
    assert.equal(r.status, 200);
    await new Promise(r => setTimeout(r, 150));
    const dm = sent.find(s => s.url.includes('/111/messages'));
    assert.ok(dm, 'a private reply was sent');
    assert.match(dm.body.message.text, /https:\/\/app\.test\/go\/kit\?r=reelA/);
    assert.equal(db.leads.length, 1);
  } finally { globalThis.fetch = realFetch; await close(); }
});
