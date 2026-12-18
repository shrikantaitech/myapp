import { useCallback, useEffect, useState } from 'react';
import { getSocialPerformance, savePostInsights, trackSocialEvent, type PerformanceReport } from './lib/api';

const fmt = (v: number | null | undefined, suffix = '') => (v === null || v === undefined ? 'Unavailable' : `${v.toLocaleString('en-IN')}${suffix}`);
const inr = (n: number) => `₹${(n || 0).toLocaleString('en-IN')}`;

export default function PerformanceAnalytics() {
  const [report, setReport] = useState<PerformanceReport | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [views, setViews] = useState('');
  const [reach, setReach] = useState('');
  const [watchTimeSec, setWatchTimeSec] = useState('');
  const [retentionPct, setRetentionPct] = useState('');
  const [shares, setShares] = useState('');
  const [saves, setSaves] = useState('');
  const [eventType, setEventType] = useState('dm_received');
  const [eventAmount, setEventAmount] = useState('');
  const [eventNote, setEventNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const r = await getSocialPerformance();
    setReport(r);
    if (!selectedId && r.posts.length) setSelectedId(r.posts[0].id);
  }, [selectedId]);

  useEffect(() => {
    load().catch(e => setError((e as Error).message));
  }, [load]);

  const submitInsights = async () => {
    if (!selectedId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await savePostInsights(selectedId, {
        views: views ? Number(views) : null,
        reach: reach ? Number(reach) : null,
        watchTimeSec: watchTimeSec ? Number(watchTimeSec) : null,
        retentionPct: retentionPct ? Number(retentionPct) : null,
        shares: shares ? Number(shares) : null,
        saves: saves ? Number(saves) : null
      });
      setNotice('Instagram Insights saved against selected Reel.');
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  const submitConversion = async () => {
    if (!selectedId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await trackSocialEvent(selectedId, eventType, Number(eventAmount) || 0, eventNote);
      setEventAmount(''); setEventNote('');
      setNotice('Conversion event recorded.');
      await load();
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!report) return <section className="panel"><p className="muted">{error || 'Loading Instagram performance…'}</p></section>;
  const s = report.summary;

  return <>
    {error && <div className="alert error">{error}</div>}
    {notice && <div className="alert success">{notice}</div>}

    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>Meta Insights & Real Funnel Status</h3>
          <p className="muted">{report.metaStatusMessage}</p>
        </div>
        <button className="secondary" onClick={() => load()}>Refresh ↻</button>
      </div>
      <div className="metricGrid" style={{ marginTop: 14 }}>
        <div className="metric"><div className="metricTop"><span>Views</span></div><strong>{fmt(s.views)}</strong><small>{s.views === null ? 'Meta API unavailable / not logged' : 'Recorded views'}</small></div>
        <div className="metric"><div className="metricTop"><span>Reach</span></div><strong>{fmt(s.reach)}</strong><small>{s.reach === null ? 'Meta API unavailable / not logged' : 'Unique accounts'}</small></div>
        <div className="metric"><div className="metricTop"><span>Avg Retention</span></div><strong>{fmt(s.avgRetentionPct, '%')}</strong><small>{s.avgWatchTimeSec !== null ? `Watch avg ${s.avgWatchTimeSec}s` : 'Watch duration unavailable'}</small></div>
        <div className="metric"><div className="metricTop"><span>Shares & Saves</span></div><strong>{s.shares === null ? 'Unavailable' : `${s.shares} / ${s.saves ?? 0}`}</strong><small>Viral & save intent</small></div>
        <div className="metric"><div className="metricTop"><span>DM & WhatsApp Leads</span></div><strong>{s.dmEnquiries + s.whatsappLeads}</strong><small>{s.dmEnquiries} DM · {s.whatsappLeads} WhatsApp/Qualified</small></div>
        <div className="metric"><div className="metricTop"><span>Demos & Revenue</span></div><strong>{inr(s.revenue)}</strong><small>{s.demoBookings} demos · {s.payingCustomers} paying clients</small></div>
      </div>
    </section>

    <section className="panel">
      <h3>Self-Optimization Recommendations</h3>
      <p className="muted" style={{ marginBottom: 10 }}>Automatically feeds back into AI Content Strategy & Reel Studio for new drafts (never alters already-published posts).</p>
      <ul>
        {report.optimizationRecommendations.map((tip, i) => <li key={i} style={{ marginBottom: 6 }}>{tip}</li>)}
      </ul>
      {report.repetitiveTopics.length > 0 && (
        <div className="alert error" style={{ marginTop: 12 }}>
          Repetitive topics detected: {report.repetitiveTopics.map(t => `${t.topic} (${t.count}x)`).join(' · ')}
        </div>
      )}
    </section>

    <div className="formGrid">
      <section className="panel">
        <h3>Top Converting Hooks & CTAs</h3>
        {report.topHooks.length ? report.topHooks.map(p => (
          <div className="followRow" key={p.id}>
            <div className="grow">
              <b>{p.hook}</b>
              <small>{p.framework} · Keyword {p.dmKeyword} · {p.conversions.dmEnquiries + p.conversions.whatsappLeads} leads · {inr(p.conversions.revenue)}</small>
            </div>
          </div>
        )) : <p className="muted">Record views or conversions on published Reels to rank top hooks.</p>}
        {report.bestCtas.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <small className="muted">CTA keyword breakdown:</small>
            {report.bestCtas.slice(0, 4).map(c => (
              <div className="followRow" key={c.cta}>
                <div className="grow"><b>DM {c.cta}</b><small>{c.reels} Reels · {c.enquiries} enquiries · {c.customers} customers</small></div>
                <strong>{inr(c.revenue)}</strong>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Framework & Posting Slot Signals</h3>
        {report.bestFrameworks.length ? report.bestFrameworks.slice(0, 5).map(fw => (
          <div className="followRow" key={fw.framework}>
            <div className="grow"><b>{fw.framework.replace(/_/g, ' ')}</b><small>{fw.reels} Reels · {fw.leads} leads · {fw.demos} demos</small></div>
            <strong>{inr(fw.revenue)}</strong>
          </div>
        )) : <p className="muted">No framework history yet.</p>}
        {report.optimalSchedule.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <small className="muted">Active posting windows (IST):</small>
            <p>{report.optimalSchedule.map(slot => `${slot.slot} (${slot.reels} Reels)`).join(' · ')}</p>
          </div>
        )}
      </section>
    </div>

    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>Record Reel Insights & Conversion Events</h3>
          <p className="muted">Log real Instagram Insights or buyer enquiries without inventing metrics.</p>
        </div>
      </div>
      {report.posts.length ? <>
        <label>
          Select Reel
          <select value={selectedId} onChange={e => setSelectedId(e.target.value)}>
            {report.posts.map(p => <option key={p.id} value={p.id}>{p.hook} ({p.status})</option>)}
          </select>
        </label>
        <div className="formGrid">
          <label>Views<input type="number" min="0" value={views} onChange={e => setViews(e.target.value)} placeholder="From IG Insights" /></label>
          <label>Reach<input type="number" min="0" value={reach} onChange={e => setReach(e.target.value)} placeholder="Accounts reached" /></label>
          <label>Avg Watch Time (sec)<input type="number" min="0" step="0.1" value={watchTimeSec} onChange={e => setWatchTimeSec(e.target.value)} placeholder="e.g. 16.4" /></label>
          <label>Retention (%)<input type="number" min="0" max="100" value={retentionPct} onChange={e => setRetentionPct(e.target.value)} placeholder="0–100" /></label>
          <label>Shares<input type="number" min="0" value={shares} onChange={e => setShares(e.target.value)} /></label>
          <label>Saves<input type="number" min="0" value={saves} onChange={e => setSaves(e.target.value)} /></label>
        </div>
        <button className="secondary" disabled={busy || !selectedId} onClick={submitInsights}>Save Meta Insights Snapshot</button>

        <div className="formGrid" style={{ marginTop: 18 }}>
          <label>
            Business conversion event
            <select value={eventType} onChange={e => setEventType(e.target.value)}>
              <option value="profile_visit">Profile visit</option>
              <option value="dm_received">Instagram DM enquiry</option>
              <option value="whatsapp_lead">WhatsApp conversation</option>
              <option value="qualified_enquiry">Qualified enquiry</option>
              <option value="demo_booked">Demo booked</option>
              <option value="client_won">Paying customer (won)</option>
            </select>
          </label>
          <label>Collected amount (₹)<input type="number" min="0" value={eventAmount} onChange={e => setEventAmount(e.target.value)} placeholder="Required if won" /></label>
          <label className="span2">Note<input value={eventNote} onChange={e => setEventNote(e.target.value)} placeholder="Clinic/business name and next action" /></label>
        </div>
        <button className="primary" disabled={busy || !selectedId || (eventType === 'client_won' && Number(eventAmount) <= 0)} onClick={submitConversion}>
          Log Conversion Event ↗
        </button>
      </> : <p className="muted">Create your first Reel in Reel Studio to begin tracking insights and enquiries.</p>}
    </section>
  </>;
}
