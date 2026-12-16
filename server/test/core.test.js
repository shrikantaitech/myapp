import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePhone, bestWhatsapp, countryOfMarket, isWhatsappReady } from '../phone.js';
import { captionProblem, capTags, score, summarize, verifySignature } from '../igagent.js';
import { dashboard, forecast, analytics } from '../growth.js';
import crypto from 'node:crypto';

test('Indian mobile numbers normalize to E.164 digits and classify as mobile', () => {
  const parsed = parsePhone('098765 43210');
  assert.equal(parsed.digits, '919876543210');
  assert.equal(parsed.type, 'mobile');
  assert.equal(parsed.iso, 'IN');
});

test('international country codes are parsed longest-first', () => {
  const parsed = parsePhone('+971 50 123 4567');
  assert.equal(parsed.iso, 'AE');
  assert.equal(parsed.digits, '971501234567');
});

test('WhatsApp readiness distinguishes confirmed from likely numbers', () => {
  const result = bestWhatsapp([{ raw: '+91 98765 43210' }]);
  assert.equal(result.status, 'likely');
  assert.equal(isWhatsappReady(result), true);
  assert.equal(isWhatsappReady({ status: 'unknown' }), false);
});

test('market country inference recognizes international markets', () => {
  assert.equal(countryOfMarket('Dubai, UAE'), 'AE');
  assert.equal(countryOfMarket('Pune, Maharashtra, India'), 'IN');
});

test('caption validation enforces empty and hashtag constraints', () => {
  assert.match(captionProblem('   '), /empty/i);
  assert.match(captionProblem(Array.from({ length: 31 }, (_, i) => `#tag${i}`).join(' ')), /30/);
  assert.equal(captionProblem('Useful post #clinic #growth'), '');
});

test('hashtag capping removes duplicates and keeps the requested count', () => {
  assert.equal(capTags('#AI #ai #Growth #Clinic', 2), '#AI #Growth');
});

test('engagement score and published summary use stored metrics only', () => {
  assert.equal(score({ reach: 1000, saved: 10, shares: 5, comments: 5, likes: 20, follows: 2 }), 90);
  const summary = summarize([{ id: '1', status: 'published', hook: 'A', audience: 'Clinics', format: 'reel', metrics: { reach: 1000, likes: 10 } }, { id: '2', status: 'draft', metrics: { reach: 100 } }]);
  assert.equal(summary.sample, 1);
  assert.equal(summary.totalReach, 1000);
});

test('Instagram webhook signature uses HMAC SHA-256 and rejects tampering', () => {
  const raw = Buffer.from('{"hello":"world"}');
  const secret = 'test-secret';
  const signature = `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
  assert.equal(verifySignature(raw, signature, secret), true);
  assert.equal(verifySignature(raw, `${signature}x`, secret), false);
});

test('growth dashboard reports empty state without inventing metrics', () => {
  const db = { leads: [], followups: [] };
  const result = dashboard(db);
  assert.equal(result.metrics.prospects, 0);
  assert.equal(result.metrics.wonRevenue, 0);
  assert.match(result.insights.join(' '), /No leads yet/i);
});

test('growth forecast labels its estimates and analytics respects the date window', () => {
  const db = { leads: [{ id: 'a', status: 'won', estimatedValue: 1000, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-02T00:00:00.000Z' }], followups: [] };
  assert.equal(forecast(db).type, 'estimate');
  assert.equal(analytics(db, Date.parse('2026-11-30'), Date.parse('2026-12-03')).total, 1);
  assert.equal(analytics(db, Date.parse('2026-12-04'), Date.parse('2026-12-05')).total, 0);
});
