import { useState } from 'react';
import { discover, type Lead } from './lib/api';

const cities: [RegExp, string][] = [[/pune|पुणे/i,'Pune'],[/mumbai|मुंबई/i,'Mumbai'],[/nashik|नाशिक/i,'Nashik'],[/nagpur|नागपूर/i,'Nagpur'],[/thane|ठाणे/i,'Thane'],[/kolhapur|कोल्हापूर/i,'Kolhapur'],[/sambhajinagar|aurangabad|संभाजीनगर/i,'Chhatrapati Sambhajinagar']];
const types: [RegExp, string][] = [[/clinic|hospital|doctor|क्लिनिक|दवाखान/i,'Clinics and hospitals'],[/real ?estate|builder|property|बिल्डर/i,'Real estate'],[/shop|store|local|दुकान/i,'Local businesses'],[/sme|manufactur|factory|उद्योग/i,'SMEs']];

type Msg = { from: 'me' | 'bot'; text: string };

export default function DiscoverChat({ services, service, setService, onDone, onView }: {
  services: string[]; service: string; setService: (s: string) => void; onDone: () => Promise<unknown>; onView: () => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([{ from: 'bot', text: 'Who should I find, and where? For example: “clinics in Pune”.' }]);
  const [text, setText] = useState('');
  const [city, setCity] = useState('');
  const [type, setType] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Lead[]>([]);

  const say = (from: Msg['from'], t: string) => setMsgs(m => [...m, { from, text: t }]);

  const send = (value: string) => {
    const v = value.trim();
    if (!v || busy) return;
    setText(''); setFound([]); say('me', v);
    const typed = v.match(/\bin\s+([a-z ,]+)$/i)?.[1];
    const c = cities.find(([r]) => r.test(v))?.[1] || typed?.trim() || city;
    const t = types.find(([r]) => r.test(v))?.[1] || type;
    setCity(c); setType(t);
    say('bot', !t ? 'What kind of business? Clinics, real estate, local shops or SMEs.'
      : !c ? `${t}, got it. Which city?`
      : `Ready to search for ${t} in ${c}. It takes 2 to 5 minutes.`);
  };

  const search = async () => {
    setBusy(true); say('bot', `Searching ${city}…`);
    try {
      const r = await discover({ city, service, industry: type, count: 50 });
      setFound(r.added);
      say('bot', r.added.length ? `I saved ${r.added.length} new businesses to Leads. Check each one before contacting.` : 'I found no new businesses. Try another city or type.');
      await onDone();
    } catch (e) { say('bot', (e as Error).message); }
    setBusy(false);
  };

  const chips = !type ? ['Clinics', 'Real estate', 'Local shops', 'SMEs'] : !city ? ['Pune', 'Mumbai', 'Nashik', 'Nagpur'] : [];

  return <section className="assist">
    <label className="assistService">You are selling
      <select value={service} onChange={e => setService(e.target.value)}>{(services.length ? services : [service]).map(s => <option key={s}>{s}</option>)}</select>
    </label>
    <div className="assistLog" aria-live="polite">{msgs.map((m, i) => <p key={i} className={m.from}>{m.text}</p>)}</div>
    {found.length > 0 && <div className="assistFound">
      {found.slice(0, 5).map(l => <div key={l.id}><b>{l.name}</b><small>{l.location}</small></div>)}
      <button className="primary" onClick={onView}>View in Leads</button>
    </div>}
    {city && type && !busy && <button className="primary" onClick={search}>Search now</button>}
    {busy && <div className="assistDots" aria-label="Searching"><i /><i /><i /></div>}
    <div className="chips">{chips.map(c => <button key={c} onClick={() => send(c)}>{c}</button>)}</div>
    <div className="assistBar">
      <input aria-label="Message" value={text} placeholder="Type here, e.g. clinics in Pune" onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') send(text); }} />
      <button aria-label="Send" disabled={busy || !text.trim()} onClick={() => send(text)}>↑</button>
    </div>
  </section>;
}
