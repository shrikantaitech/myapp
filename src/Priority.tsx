import { useCallback, useEffect, useState } from 'react';
import { getInsights, updateLead, type Insights, type Lead } from './lib/api';

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`;

export default function Priority({ leads }: { leads: Lead[] }) {
  const [done, setDone] = useState<string[]>([]);
  const [data, setData] = useState<Insights | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => getInsights().then(d => { setData(d); setError(''); }).catch(e => setError(e.message)), []);
  useEffect(() => {
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
    return () => clearInterval(timer);
  }, [load]);
  const saveValue = async (id: string, value: number) => {
    try { await updateLead(id, { estimatedValue: value }); await load(); }
    catch (e) { setError((e as Error).message); }
  };

  const markContacted = async (id: string) => {
    try { await updateLead(id, { status: 'contacted' }); setDone(d => [...d, id]); await load(); }
    catch (e) { setError((e as Error).message); }
  };

  return <section className="panel">
    <div className="panelHead"><div><h3>Who to contact first</h3></div>
      {data && <span className="countPill">{data.mode === 'ml' ? `ML · ${data.closed} deals` : `Rules · ${data.closed}/${data.needed} closed`}</span>}</div>
    {error && <div className="alert error">{error}</div>}
    {data && !data.items.length && <p className="muted">No open leads yet.</p>}
    {data?.items.map(x => {
      const lead = leads.find(l => l.id === x.id);
      const phone = (lead?.phone || '').replace(/\D/g, '');
      const wa = lead?.wa ? lead.wa.link : phone ? `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}` : '';
      const fresh = (lead?.status === 'new' || lead?.status === 'qualified') && !done.includes(x.id);
      return <div className="followRow" key={x.id}>
        <div className="grow"><b>{x.name}</b><small>{x.action}{x.expectedValue ? ` · expected ${inr(x.expectedValue)}` : ''}</small></div>
        <input type="number" min="0" aria-label={`Deal value for ${x.name}`} placeholder="Deal ₹" key={x.value} defaultValue={x.value || ''}
          onBlur={e => { const v = Number(e.target.value) || 0; if (v !== x.value) saveValue(x.id, v); }} />
        <span className={`status ${x.overdue ? 'lost' : ''}`}>{x.probability}% est.</span>
        <div className="rowActions">
          {wa && <a className="go" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          {phone && <a href={`tel:${lead!.phone}`}>Call</a>}
          {fresh && <button onClick={() => markContacted(x.id)}>Mark contacted</button>}
          {lead && !phone && !wa && (lead.email ? <a href={`mailto:${lead.email}`}>Email</a> : <span>No contact details yet</span>)}
        </div>
      </div>;
    })}
  </section>;
}
