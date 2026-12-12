// Lead win-probability: logistic regression trained on this CRM's won/lost leads. No external API.
const MIN_CLOSED = 20, MIN_PER_CLASS = 5;
const STAGE = { new: 0.05, qualified: 0.15, contacted: 0.25, proposal: 0.4, negotiation: 0.6 };
const sigmoid = z => 1 / (1 + Math.exp(-z));
const industryOf = l => String(l.industry || '').trim().toLowerCase();

function train(rows) {
  const industries = [...new Set(rows.map(industryOf).filter(Boolean))];
  const features = l => [1, l.website ? 1 : 0, l.email ? 1 : 0, l.phone ? 1 : 0,
    Math.log10(1 + (Number(l.estimatedValue) || 0)) / 7,
    ...industries.map(i => (industryOf(l) === i ? 1 : 0))];
  const X = rows.map(features), y = rows.map(l => (l.status === 'won' ? 1 : 0));
  const w = new Array(X[0].length).fill(0);
  const predict = x => sigmoid(x.reduce((s, v, i) => s + v * w[i], 0));
  for (let epoch = 0; epoch < 400; epoch++) {
    const g = new Array(w.length).fill(0);
    X.forEach((x, r) => { const e = predict(x) - y[r]; x.forEach((v, i) => { g[i] += e * v; }); });
    w.forEach((_, i) => { w[i] -= 0.5 * (g[i] / X.length + (i ? 0.02 * w[i] : 0)); });
  }
  return l => predict(features(l));
}

function nextAction(lead, overdue) {
  if (overdue) return 'Follow-up overdue: contact today';
  if (!lead.email && !lead.phone) return 'Find verified phone or email';
  return { new: 'Verify need and qualify', qualified: 'Make first contact', contacted: 'Send proposal', proposal: 'Call to discuss proposal', negotiation: 'Ask for confirmation and advance' }[lead.status];
}

// Ranking-quality metric on unseen deals: chance a won lead scores above a lost one.
function auc(model, rows) {
  const pos = rows.filter(l => l.status === 'won').map(model), neg = rows.filter(l => l.status === 'lost').map(model);
  if (!pos.length || !neg.length) return null;
  return Math.round(pos.reduce((s, p) => s + neg.reduce((t, n) => t + (p > n ? 1 : p === n ? 0.5 : 0), 0), 0) / (pos.length * neg.length) * 100) / 100;
}

let cache = null;
export function trainModel(db, force = false) {
  const closed = db.leads.filter(l => l.status === 'won' || l.status === 'lost').slice(0, 500);
  const won = closed.filter(l => l.status === 'won').length;
  const signature = closed.map(l => `${l.id}${l.status}${l.estimatedValue}${l.industry}`).join('|');
  if (!force && cache?.signature === signature) return cache;
  const enough = closed.length >= MIN_CLOSED && won >= MIN_PER_CLASS && closed.length - won >= MIN_PER_CLASS;
  let model = null, holdout = null;
  if (enough) {
    // Every 5th deal of each class is held out, so evaluation never sees training rows.
    const seen = { won: 0, lost: 0 }, test = [], fit = [];
    for (const l of closed) (seen[l.status]++ % 5 === 4 ? test : fit).push(l);
    holdout = { samples: test.length, auc: auc(train(fit), test) };
    model = train(closed);
  }
  cache = { signature, model, status: { mode: enough ? 'ml' : 'rules', version: 'logreg-1', trainedAt: enough ? new Date().toISOString() : null, closed: closed.length, won, needed: MIN_CLOSED, holdout } };
  return cache;
}

export function rankLeads(db, limit = 8) {
  const { model, status } = trainModel(db);
  const time = new Date().toISOString();
  const overdue = new Set(db.followups.filter(f => !f.done && f.dueAt <= time).map(f => f.leadId));
  const items = db.leads.filter(l => l.status in STAGE).map(l => {
    // ML learns from lead attributes; current pipeline stage is blended in.
    const p = model ? (model(l) + STAGE[l.status]) / 2 : STAGE[l.status] * (0.5 + (Number(l.fitScore) || 50) / 100);
    const value = Number(l.estimatedValue) || 0;
    return { id: l.id, name: l.name, status: l.status, value, probability: Math.round(p * 100), expectedValue: Math.round(p * value), overdue: overdue.has(l.id), action: nextAction(l, overdue.has(l.id)) };
  });
  items.sort((a, b) => b.overdue - a.overdue || b.expectedValue - a.expectedValue || b.probability - a.probability);
  return { mode: status.mode, closed: status.closed, won: status.won, needed: MIN_CLOSED, items: items.slice(0, limit), generatedAt: time };
}
