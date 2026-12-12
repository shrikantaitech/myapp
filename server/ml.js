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

export function rankLeads(db, limit = 8) {
  const closed = db.leads.filter(l => l.status === 'won' || l.status === 'lost');
  const won = closed.filter(l => l.status === 'won').length;
  const useMl = closed.length >= MIN_CLOSED && won >= MIN_PER_CLASS && closed.length - won >= MIN_PER_CLASS;
  const model = useMl ? train(closed.slice(0, 500)) : null;
  const time = new Date().toISOString();
  const overdue = new Set(db.followups.filter(f => !f.done && f.dueAt <= time).map(f => f.leadId));
  const items = db.leads.filter(l => l.status in STAGE).map(l => {
    // ML learns from lead attributes; current pipeline stage is blended in.
    const p = model ? (model(l) + STAGE[l.status]) / 2 : STAGE[l.status] * (0.5 + (Number(l.fitScore) || 50) / 100);
    const value = Number(l.estimatedValue) || 0;
    return { id: l.id, name: l.name, status: l.status, value, probability: Math.round(p * 100), expectedValue: Math.round(p * value), overdue: overdue.has(l.id), action: nextAction(l, overdue.has(l.id)) };
  });
  items.sort((a, b) => b.overdue - a.overdue || b.expectedValue - a.expectedValue || b.probability - a.probability);
  return { mode: useMl ? 'ml' : 'rules', closed: closed.length, won, needed: MIN_CLOSED, items: items.slice(0, limit), generatedAt: time };
}
