import { useState } from 'react';
import { getSalesIntelligence, generateSalesPitch, createAcquisitionAudit, type SalesIntelligence as Report, type SalesPitch, type AcquisitionAudit } from './lib/api';

const money = (value: number) => value > 0 ? value.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }) : 'Not estimated';

export default function SalesIntelligence() {
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pitch, setPitch] = useState<SalesPitch | null>(null);
  const [pitchBusyId, setPitchBusyId] = useState('');
  const [pitchError, setPitchError] = useState('');
  const [audit, setAudit] = useState<AcquisitionAudit | null>(null);
  const [auditBusyId, setAuditBusyId] = useState('');
  const [auditError, setAuditError] = useState('');
  const makePitch = async (leadId: string) => {
    setPitchBusyId(leadId); setPitchError(''); setPitch(null);
    try { setPitch(await generateSalesPitch(leadId)); }
    catch (e) { setPitchError((e as Error).message || 'Could not create the sales draft.'); }
    finally { setPitchBusyId(''); }
  };
  const makeAudit = async (leadId: string) => {
    setAuditBusyId(leadId); setAuditError(''); setAudit(null);
    try { setAudit(await createAcquisitionAudit(leadId)); }
    catch (e) { setAuditError((e as Error).message || 'Could not create the opportunity brief.'); }
    finally { setAuditBusyId(''); }
  };
  const copy = async (value: string) => {
    try { await navigator.clipboard.writeText(value); }
    catch { setPitchError('Clipboard access was blocked. Select and copy the draft manually.'); }
  };
  const analyze = async () => {
    setBusy(true); setError('');
    try { setReport(await getSalesIntelligence()); }
    catch (e) { setError((e as Error).message || 'Could not analyse the sales pipeline.'); }
    finally { setBusy(false); }
  };
  return <>
    <section className="panel salesAiHero">
      <div className="eyebrow">FOUNDER SALES INTELLIGENCE</div>
      <h3>Know which prospect deserves your next action.</h3>
      <p className="muted">Analyse your saved CRM records to prioritize follow-ups, identify high-intent pipeline stages and create a focused daily sales plan. It never sends messages automatically.</p>
      <button className="primary" onClick={analyze} disabled={busy}>{busy ? 'Analysing saved CRM…' : report ? 'Refresh sales analysis ↻' : 'Analyse my sales pipeline ↗'}</button>
      {error && <div className="alert error" role="alert">{error}</div>}
    </section>
    {report && <>
      <div className="salesAiMeta"><span className="countPill">{report.mode === 'ai-assisted' ? `AI-assisted${report.provider ? ` · ${report.provider}` : ''}` : 'Rules-based analysis'}</span><small>Generated {new Date(report.generatedAt).toLocaleString('en-IN')}</small></div>
      <div className="salesAiStats">
        <div><small>Open prospects</small><strong>{report.summary.openLeads}</strong></div>
        <div><small>Prioritized</small><strong>{report.summary.prioritized}</strong></div>
        <div><small>Overdue follow-ups</small><strong>{report.summary.overdueFollowups}</strong></div>
      </div>
      <section className="panel">
        <div className="panelHead"><div><div className="eyebrow">YOUR NEXT BEST ACTIONS</div><h3>Today's sales plan</h3></div><span className="countPill">{report.dailyPlan.length} actions</span></div>
        {report.dailyPlan.length ? report.dailyPlan.map((item, i) => <div className="salesPlanRow" key={`${item.leadId}-${i}`}><span className="salesPlanNo">{String(i + 1).padStart(2, '0')}</span><div><b>{item.leadName}</b><p>{item.task}</p></div></div>) : <div className="empty"><b>No active prospects to prioritize</b><p>Add leads or run Discover to build your pipeline.</p></div>}
      </section>
      <section className="panel">
        <div className="panelHead"><div><div className="eyebrow">RANKED FROM YOUR CRM</div><h3>Priority prospects</h3></div></div>
        {report.priorities.length ? report.priorities.map(lead => <div className="salesPriorityRow" key={lead.id}><div className="salesScore">{lead.score}<small>score</small></div><div className="salesPriorityMain"><div className="salesPriorityTitle"><b>{lead.name}</b><span className="status">{lead.status}</span></div><small>{lead.industry} · Fit {lead.fitScore}% · {lead.ageDays} days since update</small><p>{lead.action}</p>{lead.evidence && <small>CRM context: {lead.evidence}</small>}<button className="secondary salesPitchButton" disabled={Boolean(pitchBusyId)} onClick={() => makePitch(lead.id)}>{pitchBusyId === lead.id ? 'Preparing draft…' : 'Create personalized pitch ↗'}</button><button className="secondary salesPitchButton" disabled={Boolean(auditBusyId)} onClick={() => makeAudit(lead.id)}>{auditBusyId === lead.id ? 'Building opportunity brief…' : 'Build acquisition audit ↗'}</button></div><div className="salesValue">{money(lead.estimatedValue)}{lead.overdueFollowups > 0 && <small>{lead.overdueFollowups} overdue</small>}</div></div>) : <div className="empty"><b>No open prospects found</b><p>Won and lost records are excluded from this list.</p></div>}
      </section>
      {auditError && <div className="alert error" role="alert">{auditError}</div>}
      {audit && <section className="panel acquisitionAuditPanel"><div className="panelHead"><div><div className="eyebrow">FOUNDER ACQUISITION BRIEF</div><h3>{audit.lead.name}</h3></div><span className="countPill">{audit.mode === 'ai-assisted' ? `AI-assisted · ${audit.provider || 'provider'}` : 'Rules-based'}</span></div><p className="auditSummary">{audit.report.executiveSummary}</p><div className="auditGrid"><div><h4>Recorded facts</h4><ul>{audit.report.observedFacts.map((x,i)=><li key={i}>{x}</li>)}</ul></div><div><h4>Recommended first step</h4><p>{audit.report.recommendedService}</p><small>{audit.report.confidence}</small></div></div><h4>Potential opportunities to validate</h4>{audit.report.opportunities.map((x,i)=><div className="auditOpportunity" key={i}><b>{x.area}</b><p>{x.hypothesis}</p><small>Ask: {x.validation}</small></div>)}<div className="auditGrid"><div><h4>Discovery questions</h4><ol>{audit.report.discoveryQuestions.map((x,i)=><li key={i}>{x}</li>)}</ol></div><div><h4>Small validation experiment</h4><ol>{audit.report.experiment.map((x,i)=><li key={i}>{x}</li>)}</ol></div></div><h4>Proposal structure</h4><ol>{audit.report.proposalOutline.map((x,i)=><li key={i}>{x}</li>)}</ol><div className="auditCaveats"><b>Important limitations</b><ul>{audit.report.caveats.map((x,i)=><li key={i}>{x}</li>)}</ul></div><small>{audit.disclaimer}</small></section>}
      {pitchError && <div className="alert error" role="alert">{pitchError}</div>}
      {pitch && <section className="panel salesPitchPanel"><div className="panelHead"><div><div className="eyebrow">PERSONALIZED OUTREACH DRAFT</div><h3>{pitch.lead.name}</h3></div><span className="countPill">{pitch.mode === 'ai-assisted' ? `AI-assisted${pitch.provider ? ` · ${pitch.provider}` : ''}` : 'Reviewed template'}</span></div><div className="salesPitchBlock"><div className="salesPitchTitle"><b>WhatsApp message</b><button className="textButton" onClick={() => copy(pitch.draft.whatsapp)}>Copy</button></div><p>{pitch.draft.whatsapp}</p></div><div className="salesPitchBlock"><div className="salesPitchTitle"><b>Email</b><button className="textButton" onClick={() => copy(`Subject: ${pitch.draft.emailSubject}\n\n${pitch.draft.emailBody}`)}>Copy email</button></div><b>{pitch.draft.emailSubject}</b><p className="salesPitchPre">{pitch.draft.emailBody}</p></div><div className="salesPitchBlock"><div className="salesPitchTitle"><b>First-call opener</b><button className="textButton" onClick={() => copy(pitch.draft.callOpener)}>Copy</button></div><p>{pitch.draft.callOpener}</p></div><div className="salesPitchBlock"><b>Objection handling</b>{pitch.draft.objections.map((item, i) => <div className="salesObjection" key={i}><small>{item.objection}</small><p>{item.response}</p></div>)}</div><div className="salesPitchBlock"><b>Suggested next follow-up</b><p>{pitch.draft.nextFollowup}</p></div><small className="salesPitchDisclaimer">{pitch.disclaimer}</small></section>}
      {report.opportunities?.length ? <section className="panel"><h3>Growth opportunities to validate</h3><ul>{report.opportunities.map((item, i) => <li key={i}>{item}</li>)}</ul></section> : null}
      <section className="panel salesAiDisclaimer"><b>How to interpret this report</b><p>{report.coaching}</p><small>Priority score is a decision-support signal, not a prediction of conversion or guaranteed revenue. Review each record before contacting a prospect.</small></section>
    </>}
  </>;
}
