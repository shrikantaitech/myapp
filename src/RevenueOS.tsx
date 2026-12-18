import { useCallback, useEffect, useState } from 'react';
import {
  createOffer, deleteOffer, generateReport, getOffers, getOsStatus, getReports, getTodayReport, updateOffer,
  type DailyReport, type Offer, type OfferInput, type OsStatus
} from './lib/api';
import './RevenueOS.css';

const inr = (n: number) => `₹${(n || 0).toLocaleString('en-IN')}`;
const blank: OfferInput = { name: '', description: '', kind: 'product', price: 0, url: '', deliveryUrl: '', keyword: 'GROW' };

export default function RevenueOS() {
  const [status, setStatus] = useState<OsStatus | null>(null);
  const [today, setToday] = useState<DailyReport | null>(null);
  const [history, setHistory] = useState<DailyReport[]>([]);
  const [offers, setOffers] = useState<Offer[]>([]);
  const [form, setForm] = useState<OfferInput>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    try {
      const [s, t, h, o] = await Promise.all([getOsStatus(), getTodayReport(), getReports(), getOffers()]);
      setStatus(s); setToday(t.report); setHistory(h.reports); setOffers(o.offers);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load.'); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true); setError('');
    try { await fn(); await load(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong.'); } finally { setBusy(false); }
  };
  const link = (o: Offer) => `${status?.baseUrl || ''}/go/${o.slug}`;
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(''), 1500); } catch { setError('Copy failed. Select and copy the link manually.'); } };
  const needsPrice = form.kind !== 'affiliate';

  return (
    <div className="ros">
      {error && <div className="ros-error" role="alert">{error}</div>}

      <section className="panel">
        <div className="ros-head"><h3>Today</h3><button className="secondary" disabled={busy} onClick={() => run(generateReport)}>Refresh report</button></div>
        {today && <>
          <div className="ros-tiles">
            <div><small>Revenue today</small><b>{inr(today.revenueToday)}</b><span>{today.salesToday} sale{today.salesToday === 1 ? '' : 's'}</span></div>
            <div><small>This month</small><b>{inr(today.revenueMonth)}</b></div>
            <div><small>Link clicks</small><b>{today.clicksToday}</b><span>{today.clicks7} in 7 days</span></div>
            <div><small>New leads</small><b>{today.leadsToday}</b></div>
          </div>
          <h4>What to do next</h4>
          <ol className="ros-next">{today.next.map(n => <li key={n}>{n}</li>)}</ol>
        </>}
      </section>

      <section className="panel">
        <h3>Offers and tracked links</h3>
        <p className="ros-hint">Every Reel needs one offer. Put the comment keyword in the Reel and the offer link goes to the commenter automatically. Add <code>?r=REEL_ID</code> to a link to credit sales to a specific Reel.</p>
        <div className="ros-form">
          <input aria-label="Offer name" placeholder="Offer name (e.g. Reels Starter Kit)" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <select aria-label="Offer type" value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as Offer['kind'] })}>
            <option value="product">Digital product</option><option value="service">Service</option><option value="affiliate">Affiliate link</option>
          </select>
          {needsPrice && <input aria-label="Price in rupees" inputMode="numeric" placeholder="Price ₹" value={form.price || ''} onChange={e => setForm({ ...form, price: Number(e.target.value.replace(/\D/g, '')) })} />}
          <input aria-label="Comment keyword" placeholder="Comment keyword (GROW)" value={form.keyword} onChange={e => setForm({ ...form, keyword: e.target.value })} />
          {form.kind === 'affiliate'
            ? <input aria-label="Affiliate link" placeholder="https://affiliate-link" value={form.url} onChange={e => setForm({ ...form, url: e.target.value })} />
            : <input aria-label="Delivery link" placeholder="Delivery link after payment (https://…)" value={form.deliveryUrl} onChange={e => setForm({ ...form, deliveryUrl: e.target.value })} />}
          <textarea aria-label="Short description" placeholder="One honest sentence about what the buyer gets" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          <button className="primary" disabled={busy || !form.name.trim()} onClick={() => run(async () => { await createOffer(form); setForm(blank); })}>Add offer</button>
        </div>
        <ul className="ros-offers">
          {offers.map(o => (
            <li key={o.id} className={o.active ? '' : 'off'}>
              <div><b>{o.name}</b> <small>{o.kind}{o.kind !== 'affiliate' ? ` · ${inr(o.price)}` : ''} · keyword {o.keyword || '—'} · {o.stats.clicks} clicks</small></div>
              <code>{link(o)}</code>
              <div className="ros-row">
                <button className="secondary" onClick={() => copy(link(o))}>{copied === link(o) ? 'Copied' : 'Copy link'}</button>
                <button className="secondary" disabled={busy} onClick={() => run(() => updateOffer(o.id, { active: !o.active }))}>{o.active ? 'Pause' : 'Resume'}</button>
                <button className="secondary" disabled={busy} onClick={() => { if (window.confirm(`Delete "${o.name}"?`)) void run(() => deleteOffer(o.id)); }}>Delete</button>
              </div>
            </li>
          ))}
          {!offers.length && <li className="empty">No offer yet. Add one to start earning from Reels.</li>}
        </ul>
      </section>

      <section className="panel">
        <h3>Setup checklist</h3>
        <ul className="ros-checks">{status?.checks.map(c => <li key={c.key} className={c.ok ? 'ok' : ''}><span>{c.ok ? '✓' : '○'}</span>{c.label}</li>)}</ul>
        {status && <p className="ros-hint">Razorpay webhook URL: <code>{status.webhooks.razorpay}</code> (events: payment_link.paid, expired, cancelled)<br />Instagram webhook URL: <code>{status.webhooks.instagram}</code> (fields: comments, messages)</p>}
      </section>

      {history.length > 0 && <section className="panel">
        <h3>Last days</h3>
        <ul className="ros-history">{history.slice(0, 7).map(r => <li key={r.day}><span>{r.day}</span><b>{inr(r.revenueToday)}</b><small>{r.leadsToday} leads · {r.clicksToday} clicks</small></li>)}</ul>
      </section>}
    </div>
  );
}
