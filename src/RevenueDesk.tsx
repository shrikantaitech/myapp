import { useEffect, useState } from 'react';
import { addRevenuePayment, addRevenueSubscription, askSalesAssistant, getRevenue, updateRevenuePayment, updateRevenueSubscription, type RevenueData } from './lib/api';
import './RevenueDesk.css';

const money = (n: number) => Number(n || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

export default function RevenueDesk() {
  const [data, setData] = useState<RevenueData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [payment, setPayment] = useState({ customer: '', amount: '', service: '', dueAt: '', reference: '' });
  const [plan, setPlan] = useState<{ customer: string; plan: string; amount: string; billing: 'monthly' | 'yearly'; nextBillingAt: string }>({
    customer: '', plan: 'Care & Support', amount: '', billing: 'monthly', nextBillingAt: ''
  });
  const [customer, setCustomer] = useState('');
  const [message, setMessage] = useState('');
  const [reply, setReply] = useState('');

  const refresh = async () => setData(await getRevenue());
  useEffect(() => { refresh().catch(e => setError((e as Error).message)); }, []);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); await refresh(); setNotice(ok); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <div className="revenueDesk">
      <div className="revenueIntro">
        <div>
          <div className="eyebrow">Revenue operations</div>
          <h2>Turn client work into recurring revenue.</h2>
          <p>Track collections, retainers, and first-response sales conversations in one unified ledger.</p>
        </div>
        <span className="revenueLive">ShrikantAI Private Ledger</span>
      </div>

      {error && <div className="alert error">{error}</div>}
      {notice && <div className="alert success">{notice}</div>}

      <div className="revenuePublicLink">
        <div>
          <b>Customer-facing enquiry & plans page</b>
          <small>Share one link to collect project enquiries and present monthly support retainers.</small>
        </div>
        <a href="/start" target="_blank" rel="noreferrer">Open public page ↗</a>
        <button className="textButton" onClick={() => navigator.clipboard.writeText(`${window.location.origin}/start`)}>Copy link</button>
      </div>

      <div className="revenueMetrics">
        {[
          { label: 'Collected', value: money(data?.summary.paid || 0), hint: 'Payments marked paid' },
          { label: 'Awaiting payment', value: money(data?.summary.pending || 0), hint: `${data?.summary.overdue || 0} overdue` },
          { label: 'Monthly recurring', value: money(data?.summary.activeMrr || 0), hint: 'Active monthly plans' },
          { label: 'Active subscriptions', value: String(data?.summary.subscriptions || 0), hint: 'Current retainers & plans' }
        ].map(x => (
          <div className="revenueMetric" key={x.label}>
            <span>{x.label}</span>
            <b>{x.value}</b>
            <small>{x.hint}</small>
          </div>
        ))}
      </div>

      <div className="revenueColumns">
        <section className="panel revenuePanel">
          <div className="eyebrow">Payment ledger</div>
          <h3>Record a client payment</h3>
          <p className="muted">Track manual bank, UPI, or gateway payments. No payment is charged from this screen.</p>
          <div className="revenueForm">
            <label>Customer / business<input value={payment.customer} onChange={e => setPayment({ ...payment, customer: e.target.value })} placeholder="Client name" /></label>
            <label>Amount (INR)<input type="number" min="1" value={payment.amount} onChange={e => setPayment({ ...payment, amount: e.target.value })} placeholder="25000" /></label>
            <label>Service<input value={payment.service} onChange={e => setPayment({ ...payment, service: e.target.value })} placeholder="WhatsApp AI Automation" /></label>
            <label>Due date<input type="date" value={payment.dueAt} onChange={e => setPayment({ ...payment, dueAt: e.target.value })} /></label>
            <label className="wide">Reference / UPI transaction ID<input value={payment.reference} onChange={e => setPayment({ ...payment, reference: e.target.value })} placeholder="Optional reference" /></label>
          </div>
          <button className="primary" disabled={busy || !payment.customer || !payment.amount || Number(payment.amount) <= 0} onClick={() => run(async () => { await addRevenuePayment({ ...payment, amount: Number(payment.amount), status: 'pending' }); setPayment({ customer: '', amount: '', service: '', dueAt: '', reference: '' }); }, 'Payment added to ledger')}>
            Add pending payment
          </button>

          <div className="ledgerList">
            <h4>Recent payments</h4>
            {data?.payments.length ? data.payments.slice(0, 8).map(p => (
              <div className="ledgerRow" key={p.id}>
                <div><b>{p.customer}</b><small>{p.service || 'Service'} · {p.dueAt || 'No due date'}</small></div>
                <strong>{money(p.amount)}</strong>
                <span className={`revenueStatus ${p.status}`}>{p.status}</span>
                {p.status === 'pending' && <button className="textButton" onClick={() => run(() => updateRevenuePayment(p.id, 'paid'), 'Payment marked as received')}>Mark paid</button>}
              </div>
            )) : <p className="emptyRevenue">No payments recorded yet.</p>}
          </div>
        </section>

        <section className="panel revenuePanel">
          <div className="eyebrow">Recurring plans</div>
          <h3>Start a subscription</h3>
          <p className="muted">Track website maintenance, CRM support, or monthly marketing retainers.</p>
          <div className="revenueForm">
            <label>Customer<input value={plan.customer} onChange={e => setPlan({ ...plan, customer: e.target.value })} placeholder="Client name" /></label>
            <label>Plan name<input value={plan.plan} onChange={e => setPlan({ ...plan, plan: e.target.value })} placeholder="Growth Care" /></label>
            <label>Amount (INR)<input type="number" min="1" value={plan.amount} onChange={e => setPlan({ ...plan, amount: e.target.value })} placeholder="4999" /></label>
            <label>Billing cycle<select value={plan.billing} onChange={e => setPlan({ ...plan, billing: e.target.value as 'monthly' | 'yearly' })}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
            <label className="wide">Next billing date<input type="date" value={plan.nextBillingAt} onChange={e => setPlan({ ...plan, nextBillingAt: e.target.value })} /></label>
          </div>
          <button className="primary" disabled={busy || !plan.customer || !plan.plan || !plan.amount || Number(plan.amount) <= 0} onClick={() => run(async () => { await addRevenueSubscription({ ...plan, amount: Number(plan.amount) }); setPlan({ customer: '', plan: 'Care & Support', amount: '', billing: 'monthly', nextBillingAt: '' }); }, 'Subscription created')}>
            Create subscription
          </button>

          <div className="ledgerList">
            <h4>Client subscriptions</h4>
            {data?.subscriptions.length ? data.subscriptions.slice(0, 8).map(s => (
              <div className="ledgerRow" key={s.id}>
                <div><b>{s.customer}</b><small>{s.plan} · {s.billing}</small></div>
                <strong>{money(s.amount)}</strong>
                <span className={`revenueStatus ${s.status}`}>{s.status}</span>
                {s.status === 'active' && <button className="textButton" onClick={() => run(() => updateRevenueSubscription(s.id, 'paused'), 'Subscription paused')}>Pause</button>}
                {s.status === 'paused' && <button className="textButton" onClick={() => run(() => updateRevenueSubscription(s.id, 'active'), 'Subscription resumed')}>Resume</button>}
              </div>
            )) : <p className="emptyRevenue">No subscriptions yet.</p>}
          </div>
        </section>
      </div>

      <section className="panel salesAssistant">
        <div className="eyebrow">First-response sales assistant</div>
        <h3>Prepare a helpful reply while you are away</h3>
        <p className="muted">Recognises your service lines and drafts a relevant first response. Never sends messages automatically.</p>
        <div className="assistantForm">
          <label>Customer name<input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Optional" /></label>
          <label>Customer message<textarea value={message} onChange={e => setMessage(e.target.value)} placeholder="Hi, I need WhatsApp automation for my dental clinic. Can you share pricing?" rows={3} /></label>
          <button className="primary" disabled={busy || !message.trim()} onClick={() => run(async () => { const r = await askSalesAssistant(customer, message); setReply(r.conversation.reply); }, 'Reply draft generated')}>
            Generate suggested reply
          </button>
        </div>
        {reply && (
          <div className="replyDraft">
            <div className="panelHead">
              <b>Suggested reply · review before sending</b>
              <button className="textButton" onClick={() => navigator.clipboard.writeText(reply)}>Copy</button>
            </div>
            <textarea value={reply} onChange={e => setReply(e.target.value)} rows={5} />
            <a className="whatsappSend" href={`https://wa.me/?text=${encodeURIComponent(reply)}`} target="_blank" rel="noopener noreferrer">
              Open WhatsApp with draft ↗
            </a>
            <small className="muted">WhatsApp opens with a prefilled draft. You choose the recipient and press Send.</small>
          </div>
        )}
      </section>

      <p className="revenueFootnote">
        Operational note: subscriptions are tracked records rather than automatic recurring charges. Connect a payment provider before enabling online checkout. Do not store card or UPI PIN details here.
      </p>
    </div>
  );
}
