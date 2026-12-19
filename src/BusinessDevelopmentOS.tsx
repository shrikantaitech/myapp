import { useEffect, useMemo, useState } from 'react';
import { getLeads, type Lead } from './lib/api';
import './BusinessDevelopmentOS.css';

type Score = { date: string; prospects: number; firstContacts: number; followups: number; conversations: number; discoveries: number; proposals: number; deals: number; advances: number; notes: string };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const packages = [
  { group: 'ArogyaLytics', name: 'Basic Clinic', price: '₹35,000–₹60,000 one-time', includes: '1–3 doctors, patient records, appointments, basic billing, role-based access, onboarding.', excludes: 'Custom integrations, advanced analytics, hardware, data migration beyond agreed template.' },
  { group: 'ArogyaLytics', name: 'Advanced Clinic', price: '₹60,000–₹1,20,000 one-time', includes: 'Up to 10 doctors, multi-user workflows, appointment and follow-up tracking, reports, billing, staff onboarding.', excludes: 'Third-party paid services, bespoke modules, unlimited migration, hardware.' },
  { group: 'ArogyaLytics', name: 'Small Hospital', price: '₹1,50,000–₹4,00,000 one-time', includes: 'Small-hospital patient flow, departments, staff roles, appointments, billing and management reports.', excludes: 'Large-hospital integrations, medical devices, infrastructure and statutory certification.' },
  { group: 'Website', name: 'Starter', price: '₹15,000–₹25,000 project', includes: 'Up to 5 pages, responsive design, contact/WhatsApp CTA, basic on-page SEO.', excludes: 'Hosting/domain renewals, copywriting beyond agreed scope, e-commerce.' },
  { group: 'Website', name: 'Business', price: '₹30,000–₹60,000 project', includes: 'Up to 10 pages, lead forms, conversion-focused structure, analytics setup, basic SEO.', excludes: 'Paid ads, custom portals, ongoing content and hosting renewals.' },
  { group: 'Digital Marketing', name: 'Monthly Retainer', price: '₹20,000–₹50,000/month', includes: 'Monthly plan, agreed content volume, campaign management and performance review.', excludes: 'Ad spend, influencer fees, unlimited creatives or guaranteed results.' },
  { group: 'Digital Marketing', name: 'Project', price: '₹10,000–₹35,000/project', includes: 'Defined campaign/launch project, deliverables and reporting as agreed.', excludes: 'Ongoing management, media spend and unscoped revisions.' }
];
const blank: Score = { date: today(), prospects: 0, firstContacts: 0, followups: 0, conversations: 0, discoveries: 0, proposals: 0, deals: 0, advances: 0, notes: '' };
const steps = ['Identify 15–20 Pune clinics/hospitals (1–10 doctors or small hospital)', 'Write one evidence-based approach reason per prospect', 'Make first contact and record the next action', 'Complete due follow-ups using Day 1 / 3 / 7 / 10 / 14 sequence', 'Hold discovery: current workflow → impact → package → objection → next step', 'Collect advance before marking a deal won', 'Handover only after advance is received'];
const followupAngles = ['Day 1: Share one specific workflow observation and ask for a 15-minute discussion.', 'Day 3: Share a relevant patient follow-up / appointment workflow example.', 'Day 7: Explain the operational cost of missed follow-ups or manual coordination.', 'Day 10: Offer a short workflow review and confirm whether the issue is a priority.', 'Day 14: Close the loop politely; if no response, pause for 30 days.'];
export default function BusinessDevelopmentOS() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [score, setScore] = useState<Score>(blank);
  const [saved, setSaved] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { getLeads().then(r => setLeads(r.leads)).catch(e => setError(e.message)); }, []);
  const todays = useMemo(() => leads.filter(l => l.createdAt?.slice(0,10) === today()), [leads]);
  const due = leads.filter(l => l.status !== 'won' && l.status !== 'lost').length;
  const saveScore = () => {
    const key = `bdos-score-${today()}`;
    localStorage.setItem(key, JSON.stringify(score));
    setSaved(true);
  };
  useEffect(() => {
    const raw = localStorage.getItem(`bdos-score-${today()}`);
    if (raw) try { setScore(JSON.parse(raw)); } catch { /* ignore invalid local draft */ }
  }, []);
  return <div className="bdos">
    <section className="panel bdosHero">
      <span className="eyebrow">ShrikantAI Innovation · Pune</span>
      <h2>Client Acquisition Operating System</h2>
      <p>Primary revenue focus: ArogyaLytics. First 30 days are pipeline-building days. No deal is closed until the advance is received.</p>
      <div className="bdosStats"><div><b>{leads.length}</b><small>Total prospects</small></div><div><b>{todays.length}</b><small>Added today</small></div><div><b>{due}</b><small>Active pipeline</small></div><div><b>{leads.filter(l=>l.status==='won').length}</b><small>Won in CRM</small></div></div>
    </section>
    {error && <div className="alert error">{error}</div>}
    <section className="panel">
      <div className="panelHead"><div><span className="eyebrow">Daily operating rhythm · 3 hours</span><h3>Today's execution checklist</h3></div><span className="bdosTag">{checked.length}/{steps.length} complete</span></div>
      {steps.map((s,i)=><label className="bdosCheck" key={s}><input type="checkbox" checked={checked.includes(s)} onChange={e=>setChecked(old=>e.target.checked?[...old,s]:old.filter(x=>x!==s))}/><span><b>{i<3?'Hour 1':i===3?'Hour 2':'Hour 3'}</b> {s}</span></label>)}
      <p className="bdosHint">System guardrail: do not replace prospecting with content work, random follow-ups or unqualified conversations.</p>
    </section>
    <section className="panel">
      <div className="panelHead"><div><span className="eyebrow">Daily scorecard · {today()}</span><h3>Record actual activity</h3></div></div>
      <div className="bdosScoreGrid">{(['prospects','firstContacts','followups','conversations','discoveries','proposals','deals','advances'] as const).map(k=><label key={k}>{({prospects:'New prospects identified',firstContacts:'First contacts made',followups:'Follow-ups completed',conversations:'Serious conversations',discoveries:'Discovery calls held',proposals:'Proposals sent',deals:'Deals closed',advances:'Advance payments received'} as Record<string,string>)[k]}<input type="number" min="0" value={score[k]} onChange={e=>setScore({...score,[k]:Math.max(0,Number(e.target.value))})}/></label>)}</div>
      <label className="bdosNotes">Review note<textarea value={score.notes} onChange={e=>setScore({...score,notes:e.target.value})} placeholder="Biggest blocker, learning, next improvement…"/></label>
      <button className="primary" onClick={saveScore}>Save today's scorecard</button>{saved&&<span className="bdosSaved">Saved in this browser.</span>}
      <p className="bdosHint">Targets for days 1–30: 15–20 prospects and 5–6 serious conversations weekly. The scorecard is a manual record; keep it truthful.</p>
    </section>
    <section className="panel">
      <div className="panelHead"><div><span className="eyebrow">Mandatory commercial menu</span><h3>Fixed packages and boundaries</h3></div></div>
      <div className="bdosPackages">{packages.map(p=><article key={p.name}><span>{p.group}</span><h4>{p.name}</h4><strong>{p.price}</strong><p><b>Includes:</b> {p.includes}</p><p><b>Excludes:</b> {p.excludes}</p></article>)}</div>
      <p className="bdosHint">Indicative starting ranges, not validated market quotes. Confirm scope, tax, hosting, support duration and payment milestones in the signed proposal before quoting.</p>
    </section>
    <section className="panel">
      <div className="panelHead"><div><span className="eyebrow">Qualification and follow-up discipline</span><h3>Hard decision rules</h3></div></div>
      <ul className="bdosRules"><li>Score budget, decision-maker access, pain severity and timeline. Keep active only at 3/4 or 4/4.</li><li>No budget clarity: disqualify or long-term nurture. No decision-maker access: escalate once, then pause.</li><li>No response after Day 14: pause for 30 days. Never send “just checking in”.</li><li>“Need to think”: agree an exact date and provide one useful proof point or workflow example.</li><li>Price objection: restate measurable operational value, then offer the lower-fit package—not an arbitrary discount.</li><li>Closed means signed scope plus advance received. Delayed payment means delivery does not start.</li><li>Handover includes scope, exclusions, stakeholders, promised outcomes, milestones, advance receipt and open risks.</li></ul>
      <h4>Follow-up value sequence</h4>{followupAngles.map(x=><p className="bdosAngle" key={x}>{x}</p>)}
    </section>
    <section className="panel">
      <div className="panelHead"><div><span className="eyebrow">Discovery conversation</span><h3>Fixed call structure</h3></div></div>
      <ol className="bdosRules"><li>Understand current patient registration, appointments, billing and follow-up process.</li><li>Quantify missed appointments, staff time, delayed follow-ups and communication gaps.</li><li>Confirm all four qualification criteria and identify the owner/administrator.</li><li>Recommend one package and state inclusions, exclusions, implementation and price range.</li><li>Handle objections, agree a dated next step, and request the advance when ready.</li></ol>
    </section>
  </div>;
}
