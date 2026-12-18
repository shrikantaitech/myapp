import { useCallback, useEffect, useState } from 'react';
import {
  captureReelLead, getAttributionDashboard, getSocial,
  type AttributionDashboard, type SocialPost
} from './lib/api';
import RevenueDesk from './RevenueDesk';

const inr = (n: number) => `₹${(n || 0).toLocaleString('en-IN')}`;

export default function RevenueAttribution() {
  const [data, setData] = useState<AttributionDashboard | null>(null);
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [postId, setPostId] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('Pune');
  const [channel, setChannel] = useState<'instagram_dm' | 'whatsapp_reel'>('instagram_dm');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [need, setNeed] = useState('');
  const [demoBooked, setDemoBooked] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const [attr, soc] = await Promise.all([getAttributionDashboard(), getSocial()]);
    setData(attr);
    const reels = soc.posts.filter(p => p.format === 'reel' || p.generationType === 'revenue_first');
    setPosts(reels);
    if (!postId && reels.length) setPostId(reels[0].id);
  }, [postId]);

  useEffect(() => {
    load().catch(e => setError((e as Error).message));
  }, [load]);

  const submitLead = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      await captureReelLead({
        postId,
        name,
        phone,
        email,
        industry,
        location,
        channel,
        estimatedValue: Number(estimatedValue) || 0,
        need,
        demoBooked,
        consent
      });
      setName(''); setPhone(''); setEmail(''); setIndustry(''); setEstimatedValue(''); setNeed(''); setDemoBooked(false); setConsent(false);
      setNotice('Consented Reel enquiry saved to CRM and attributed to source Reel.');
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const s = data?.summary;

  return <>
    {error && <div className="alert error">{error}</div>}
    {notice && <div className="alert success">{notice}</div>}

    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>Content-to-Revenue Attribution Funnel</h3>
          <p className="muted">Connects Instagram Reels → DMs & WhatsApp conversations → Demos → Paying Customers → Revenue.</p>
        </div>
        <button className="secondary" onClick={() => load()}>Refresh ↻</button>
      </div>
      <div className="metricGrid" style={{ marginTop: 14 }}>
        <div className="metric"><div className="metricTop"><span>Reels Created</span></div><strong>{s?.totalReels ?? 0}</strong><small>Active strategy assets</small></div>
        <div className="metric"><div className="metricTop"><span>DM & WhatsApp Leads</span></div><strong>{s?.totalLeads ?? 0}</strong><small>{s?.totalDms ?? 0} DMs logged</small></div>
        <div className="metric"><div className="metricTop"><span>Demos Booked</span></div><strong>{s?.totalDemos ?? 0}</strong><small>Attributed consultations</small></div>
        <div className="metric"><div className="metricTop"><span>Clients Won</span></div><strong>{s?.totalWon ?? 0}</strong><small>Closed customers</small></div>
        <div className="metric"><div className="metricTop"><span>Open Pipeline</span></div><strong>{inr(s?.pipelineValue ?? 0)}</strong><small>Estimated deal value</small></div>
        <div className="metric"><div className="metricTop"><span>Collected Revenue</span></div><strong>{inr(s?.collectedRevenue ?? 0)}</strong><small>Verified payments received</small></div>
      </div>
    </section>

    <section className="panel">
      <h3>Capture Consented Lead from Reel / WhatsApp</h3>
      <p className="muted">Store qualified Instagram DM or WhatsApp prospects in CRM with exact Reel ID, campaign, and CTA tracking.</p>
      {posts.length ? <>
        <div className="formGrid">
          <label className="span2">
            Source Reel
            <select value={postId} onChange={e => setPostId(e.target.value)}>
              {posts.map(p => <option key={p.id} value={p.id}>{p.hook} (DM {p.dmKeyword || 'GROWTH'})</option>)}
            </select>
          </label>
          <label>Prospect / business name *<input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Apex Dental Clinic" /></label>
          <label>
            Channel
            <select value={channel} onChange={e => setChannel(e.target.value as 'instagram_dm' | 'whatsapp_reel')}>
              <option value="instagram_dm">Instagram DM Enquiry</option>
              <option value="whatsapp_reel">WhatsApp Enquiry</option>
            </select>
          </label>
          <label>Phone / WhatsApp<input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+91 98..." /></label>
          <label>Email<input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="owner@clinic.in" /></label>
          <label>Industry<input value={industry} onChange={e => setIndustry(e.target.value)} placeholder="Dental Clinic, Dermatology, SMB…" /></label>
          <label>City / Location<input value={location} onChange={e => setLocation(e.target.value)} placeholder="Pune" /></label>
          <label>Estimated Deal Value (₹)<input type="number" min="0" value={estimatedValue} onChange={e => setEstimatedValue(e.target.value)} placeholder="25000" /></label>
          <label>Requirement summary<input value={need} onChange={e => setNeed(e.target.value)} placeholder="Needs WhatsApp AI booking & missed call follow-up" /></label>
          <label className="toggleLabel"><input type="checkbox" checked={demoBooked} onChange={e => setDemoBooked(e.target.checked)} /> Demo / audit already booked</label>
          <label className="toggleLabel"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> Prospect consented to contact</label>
        </div>
        <button className="primary" disabled={busy || !name.trim() || !consent} onClick={submitLead}>
          {busy ? 'Saving to CRM…' : 'Save Attributed Lead to CRM ↗'}
        </button>
      </> : <p className="muted">Generate a Reel first to attribute incoming DM or WhatsApp enquiries.</p>}
    </section>

    <section className="panel">
      <h3>Reel-by-Reel Revenue Ledger</h3>
      {data?.reels.length ? (
        <div className="tableWrap">
          <table className="dataTable">
            <thead>
              <tr>
                <th>Reel Hook & Offer</th>
                <th>Campaign / CTA</th>
                <th className="num">DMs</th>
                <th className="num">Leads</th>
                <th className="num">Demos</th>
                <th className="num">Won</th>
                <th className="num">Pipeline</th>
                <th className="num">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {data.reels.map(r => (
                <tr key={r.reelId}>
                  <td><b>{r.hook}</b><br /><small className="muted">{r.audience} · {r.offer}</small></td>
                  <td>{r.campaignId}<br /><small className="muted">DM {r.cta}</small></td>
                  <td className="num">{r.dms}</td>
                  <td className="num">{r.qualifiedLeads}</td>
                  <td className="num">{r.demosBooked}</td>
                  <td className="num">{r.clientsWon}</td>
                  <td className="num">{inr(r.pipelineValue)}</td>
                  <td className="num"><strong>{inr(r.collectedRevenue)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="muted">No Reel attribution rows recorded yet.</p>}
    </section>

    {data?.attributedLeads.length ? (
      <section className="panel">
        <h3>Attributed CRM Leads ({data.attributedLeads.length})</h3>
        {data.attributedLeads.map(l => (
          <div className="followRow" key={l.id}>
            <div className="grow">
              <b>{l.name}</b>
              <small>{l.leadSource} · CTA {l.ctaUsed || 'GROWTH'} · Campaign {l.campaignId || 'organic'} · {l.status}</small>
            </div>
            <strong>{inr(l.estimatedValue)}</strong>
          </div>
        ))}
      </section>
    ) : null}

    <RevenueDesk />
  </>;
}
