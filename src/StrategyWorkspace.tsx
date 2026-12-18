import { useEffect, useState } from 'react';
import {
  analyzeContentStrategy, getSocialConfig,
  type RevenueReelInput, type SocialConfig, type StrategyAnalysis
} from './lib/api';

const INDUSTRIES = [
  'Dental Clinics',
  'Dermatology Clinics',
  'Healthcare Businesses',
  'Small and Medium Businesses',
  'Real Estate & Builders',
  'Education & Coaching',
  'Laundry & Dry Cleaning',
  'Local Service Businesses'
];

export default function StrategyWorkspace({
  onSendToStudio
}: {
  onSendToStudio: (preset: Partial<RevenueReelInput>) => void;
}) {
  const [config, setConfig] = useState<SocialConfig | null>(null);
  const [industry, setIndustry] = useState('Dental Clinics');
  const [customIndustry, setCustomIndustry] = useState('');
  const [audience, setAudience] = useState('Dental clinic owners and practice managers');
  const [service, setService] = useState('WhatsApp AI Automation');
  const [location, setLocation] = useState('Pune, Maharashtra, India');
  const [conversionGoal, setConversionGoal] = useState('instagram_dm');
  const [analysis, setAnalysis] = useState<StrategyAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getSocialConfig().then(setConfig).catch(e => setError(e.message));
  }, []);

  const targetIndustry = industry === 'custom' ? (customIndustry.trim() || 'Small and Medium Businesses') : industry;

  const runAnalysis = async () => {
    setBusy(true); setError('');
    try {
      const res = await analyzeContentStrategy({ industry: targetIndustry, audience, service, location, conversionGoal });
      setAnalysis(res.analysis);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const launchReel = (framework = 'pas', creativeStyle?: string) => {
    onSendToStudio({
      industry: targetIndustry,
      audience: analysis?.targetAudience || audience,
      service,
      location,
      framework,
      conversionGoal,
      creativeStyle: creativeStyle || analysis?.recommendedCreativeStyle || 'clinic_authority'
    });
  };

  return <>
    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>Buyer & Positioning Brief</h3>
          <p className="muted">Diagnose buyer pain, objections, competitor speed, and acquisition angle before creating Reels.</p>
        </div>
        {config?.optimization?.bestFramework && (
          <span className="status won">Best converter: {config.optimization.bestFramework}</span>
        )}
      </div>

      <div className="formGrid">
        <label>
          Target market / industry
          <select value={industry} onChange={e => setIndustry(e.target.value)}>
            {INDUSTRIES.map(ind => <option key={ind} value={ind}>{ind}</option>)}
            <option value="custom">Custom industry…</option>
          </select>
        </label>
        {industry === 'custom' ? (
          <label>
            Specify custom industry
            <input value={customIndustry} onChange={e => setCustomIndustry(e.target.value)} placeholder="e.g. Diagnostic labs, salons, gyms" />
          </label>
        ) : (
          <label>
            Buyer persona
            <input value={audience} onChange={e => setAudience(e.target.value)} placeholder="Owners, doctors, managers…" />
          </label>
        )}
        <label>
          ShrikantAI core offering
          <select value={service} onChange={e => setService(e.target.value)}>
            {(config?.services || ['AI Business Automation', 'WhatsApp AI Automation', 'AI Voice Agents', 'CRM and Lead Management', 'Clinic Growth Solutions']).map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Conversion objective
          <select value={conversionGoal} onChange={e => setConversionGoal(e.target.value)}>
            {(config?.conversionGoals || [{ id: 'instagram_dm', label: 'Instagram DM Enquiry' }]).map(g => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
        </label>
        <label className="span2">
          Target geography
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder="Pune, Maharashtra, India" />
        </label>
      </div>

      <div className="inlineActions">
        <button className="primary" disabled={busy} onClick={runAnalysis}>
          {busy ? 'Analyzing market & buyer intent…' : 'Generate Content Strategy Brief ↗'}
        </button>
        <button className="secondary" onClick={() => launchReel('pas')}>Open directly in Reel Studio →</button>
      </div>
      {error && <div className="alert error" style={{ marginTop: 12 }}>{error}</div>}
    </section>

    {config?.optimization && (
      <section className="panel">
        <div className="panelHead">
          <div>
            <h3>Self-Optimization Memory</h3>
            <p className="muted">Strategy automatically avoids recently used hooks and highlights proven conversion CTAs.</p>
          </div>
          <span className="metaInline">{config.optimization.totalPosts} saved Reels · {config.optimization.totalConversionEvents} conversion events</span>
        </div>
        {config.optimization.recentHooks.length ? (
          <div className="stackList">
            <small className="muted">Recently used hooks (excluded from repeat generation):</small>
            <p style={{ marginTop: 4 }}>{config.optimization.recentHooks.slice(-5).join(' · ')}</p>
          </div>
        ) : (
          <p className="muted">No prior Reel hooks logged yet. New angles will populate this optimization loop automatically.</p>
        )}
      </section>
    )}

    {analysis && (
      <section className="panel">
        <div className="panelHead">
          <div>
            <h3>Strategy Diagnosis · {analysis.industry}</h3>
            <p className="muted">{analysis.targetAudience} · {analysis.location} · Source: {analysis.source}</p>
          </div>
          <button className="primary" onClick={() => launchReel(analysis.recommendedFrameworks[0] || 'pas', analysis.recommendedCreativeStyle)}>
            Create Recommended Reel →
          </button>
        </div>

        <div className="formGrid">
          <div className="subCard">
            <b>Customer pain points</b>
            <ul>{analysis.painPoints.map((p, i) => <li key={i}>{p}</li>)}</ul>
          </div>
          <div className="subCard">
            <b>Buying intent & acquisition wedge</b>
            <p>{analysis.purchasingIntent}</p>
            <p style={{ marginTop: 8 }}><strong>Wedge:</strong> {analysis.acquisitionOpportunity}</p>
          </div>
          <div className="subCard">
            <b>Common founder objections</b>
            <ul>{analysis.commonObjections.map((o, i) => <li key={i}>{o}</li>)}</ul>
          </div>
          <div className="subCard">
            <b>Competitor positioning</b>
            <p>{analysis.competitorPositioning}</p>
          </div>
        </div>

        {analysis.angleIdeas.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <h3 style={{ marginBottom: 8 }}>Recommended Angles & Hooks</h3>
            {analysis.angleIdeas.map((idea, idx) => (
              <div className="followRow" key={idx}>
                <div className="grow">
                  <b>{idea.hook}</b>
                  <small>{idea.framework.replace(/_/g, ' ')} · {idea.angle} · Visual: {idea.sceneFocus}</small>
                </div>
                <button className="secondary" onClick={() => launchReel(idea.framework, analysis.recommendedCreativeStyle)}>
                  Use Angle ↗
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    )}

    <section className="panel">
      <div className="panelHead">
        <div>
          <h3>10 Proven Creative Frameworks</h3>
          <p className="muted">Pick any framework to launch a unique, non-repetitive script & visual composition in Reel Studio.</p>
        </div>
      </div>
      <div className="frameworkGrid">
        {(config?.frameworks || []).map(fw => (
          <div className="subCard" key={fw.id}>
            <b>{fw.name}</b>
            <small style={{ display: 'block', margin: '6px 0 10px' }}>{fw.goal}</small>
            <button className="textButton" onClick={() => launchReel(fw.id)}>Draft with {fw.name} →</button>
          </div>
        ))}
      </div>
    </section>
  </>;
}
