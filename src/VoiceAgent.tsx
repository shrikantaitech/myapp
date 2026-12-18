import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import './VoiceAgent.css';

type VoiceCall = { id: string; to: string; purpose: string; language: string; status: string; direction: string; createdAt: string; transcript?: { role: string; text: string; at?: string }[]; error?: string };
type Message = { role: 'user' | 'assistant'; text: string };
type VoiceStatus = { sarvamConfigured: boolean; outboundConfigured: boolean; outboundProvider: string | null };
const API = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const token = () => sessionStorage.getItem('shrikantai_growth_token') || '';
const headers = () => ({ Authorization: `Bearer ${token()}` });

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, { ...init, headers: { ...headers(), ...(init.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}
function playBase64(encoded: string) {
  const raw = atob(encoded); const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  const audio = new Audio(url); audio.onended = () => URL.revokeObjectURL(url); void audio.play();
}
const formatDate = (value: string) => new Date(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
function normalizeAudioMime(mime: string): string {
  const normalized = (mime || 'audio/webm')
    .split(';')[0]
    .trim()
    .toLowerCase();

  const allowed = [
    'audio/webm',
    'audio/ogg',
    'audio/mp4',
    'audio/wav',
    'audio/mpeg',
    'audio/aac',
    'audio/opus'
  ];

  return allowed.includes(normalized) ? normalized : 'audio/webm';
}
export default function VoiceAgent() {
  const [status, setStatus] = useState<VoiceStatus | null>(null);
  const [calls, setCalls] = useState<VoiceCall[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [recording, setRecording] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [language, setLanguage] = useState('mr-IN');
  const [phone, setPhone] = useState('');
  const [purpose, setPurpose] = useState('Introduce ShrikantAI services and understand the customer’s business requirements.');
  const [consent, setConsent] = useState(false);
  const [tab, setTab] = useState<'agent' | 'outbound' | 'history'>('agent');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const chunks = useRef<BlobPart[]>([]);
  const historyEnd = useRef<HTMLDivElement | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [s, c] = await Promise.all([request<VoiceStatus>('/api/voice/status'), request<{ calls: VoiceCall[] }>('/api/voice/calls')]);
      setStatus(s); setCalls(c.calls || []);
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void refresh(); return () => { stream.current?.getTracks().forEach(t => t.stop()); }; }, [refresh]);
  useEffect(() => { historyEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, working]);

  const sendAudio = async (blob: Blob) => {
    setWorking(true); setError(''); setNotice('Recognising your speech…');
    try {
const audioMime = normalizeAudioMime(blob.type);

const tr = await fetch(
  `${API}/api/voice/transcribe?language=${encodeURIComponent(language)}`,
  {
    method: 'POST',
    headers: {
      ...headers(),
      'Content-Type': audioMime
    },
    body: blob
  }
);
      const td = await tr.json().catch(() => ({}));
      if (!tr.ok) throw new Error(td.error || 'Speech recognition failed.');
      const userMessage = String(td.transcript || '').trim();
      if (!userMessage) throw new Error('No speech detected. Please try again.');
      const next = [...messages, { role: 'user' as const, text: userMessage }]; setMessages(next); setNotice('AI is preparing a response…');
      const result = await request<{ reply: string; audio: string }>('/api/voice/respond', { method: 'POST', body: JSON.stringify({ message: userMessage, history: next.slice(-8), language }) });
      setMessages(current => [...current, { role: 'assistant', text: result.reply }]); setNotice('Speaking response…');
      playBase64(result.audio); setNotice('Ready for your next turn.');
    } catch (e) { setError((e as Error).message); setNotice(''); }
    finally { setWorking(false); }
  };

  const startRecording = async () => {
    setError(''); setNotice('Requesting microphone permission…');
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('This Android WebView does not support microphone recording. Update Android System WebView and try again.');
      const audioStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      stream.current = audioStream;
      const supportedMime = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4'
].find(type => MediaRecorder.isTypeSupported(type));

const mr = supportedMime
  ? new MediaRecorder(audioStream, { mimeType: supportedMime })
  : new MediaRecorder(audioStream);
      chunks.current = []; mr.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data); };
mr.onstop = () => {
  const mimeType = normalizeAudioMime(mr.mimeType);

  const blob = new Blob(chunks.current, {
    type: mimeType
  });

  audioStream.getTracks().forEach(t => t.stop());
  stream.current = null;

  if (blob.size > 0) {
    void sendAudio(blob);
  } else {
    setWorking(false);
    setNotice('');
  }
};
      recorder.current = mr; mr.start(500); setRecording(true); setNotice('Listening… Tap Stop when you finish speaking.');
      window.setTimeout(() => { if (mr.state === 'recording') { mr.stop(); setRecording(false); } }, 25000);
    } catch (e) { setError((e as Error).message); setNotice(''); }
  };
  const stopRecording = () => { if (recorder.current?.state === 'recording') recorder.current.stop(); setRecording(false); setWorking(true); };

  const startOutbound = async (e: FormEvent) => {
    e.preventDefault(); setWorking(true); setError(''); setNotice('Submitting call request…');
    try {
      const result = await request<{ call: VoiceCall }>('/api/voice/calls', { method: 'POST', body: JSON.stringify({ to: phone, purpose, language, consent }) });
      setCalls(current => [result.call, ...current]); setPhone(''); setConsent(false); setNotice('Call request accepted by the telephony provider.'); setTab('history');
    } catch (err) { setError((err as Error).message); setNotice(''); }
    finally { setWorking(false); }
  };
  const hangup = async (id: string) => {
    try { await request(`/api/voice/calls/${id}/hangup`, { method: 'POST', body: '{}' }); setNotice('Call ended.'); await refresh(); }
    catch (e) { setError((e as Error).message); }
  };

  return <div className="voiceWorkspace">
    <section className="voiceHero">
      <div className="voiceHeroCopy"><span className="voiceEyebrow">SHRIKANTAI · CONVERSATIONAL AI</span><h1>Voice AI <em>Calling</em></h1><p>One workspace for live AI conversations, outbound customer calls and call intelligence.</p></div>
      <div className="voiceHeroOrb"><span className="voiceOrbCore">AI</span><i /><i /><i /></div>
      <div className="voiceStatusRow"><span className={status?.sarvamConfigured ? 'voiceStatusDot online' : 'voiceStatusDot'} /> Sarvam {status?.sarvamConfigured ? 'Connected' : 'Not configured'} <span className="voiceStatusDivider" /> <span className={status?.outboundConfigured ? 'voiceStatusDot online' : 'voiceStatusDot'} /> Outbound {status?.outboundConfigured ? 'Ready' : 'Setup required'}</div>
    </section>
    <div className="voiceTabs"><button className={tab === 'agent' ? 'active' : ''} onClick={() => setTab('agent')}>Live Voice Agent</button><button className={tab === 'outbound' ? 'active' : ''} onClick={() => setTab('outbound')}>Outbound Calls</button><button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>Call History <span>{calls.length}</span></button></div>
    {error && <div className="voiceAlert error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
    {notice && <div className="voiceAlert" role="status">{notice}</div>}

    {tab === 'agent' && <div className="voiceAgentGrid">
      <section className="voicePanel voiceConversation"><div className="voicePanelHead"><div><span className="voiceMiniLabel">IN-APP · TWO-WAY CONVERSATION</span><h2>Talk to your AI agent</h2></div><span className="voiceLiveBadge"><i /> LIVE</span></div>
        <div className="voiceConversationBody">{messages.length === 0 ? <div className="voiceEmpty"><div className="voiceWaveIcon">〰</div><b>Your conversation starts here</b><p>Tap the microphone, speak naturally in Marathi, Hindi or English, then hear the AI response.</p></div> : messages.map((m, i) => <div className={`voiceBubble ${m.role}`} key={`${i}-${m.role}`}><small>{m.role === 'assistant' ? 'SHRIKANTAI AI' : 'YOU'}</small><p>{m.text}</p></div>)}{working && <div className="voiceTyping"><i /><i /><i /> Processing voice…</div>}<div ref={historyEnd} /></div>
        <div className="voiceComposer"><label>Conversation language<select value={language} onChange={e => setLanguage(e.target.value)}><option value="mr-IN">मराठी · Marathi</option><option value="hi-IN">हिन्दी · Hindi</option><option value="en-IN">English (India)</option></select></label><button className={`voiceMicButton ${recording ? 'recording' : ''}`} disabled={working || !status?.sarvamConfigured} onClick={recording ? stopRecording : startRecording}><span>{recording ? '■' : '●'}</span>{recording ? 'Stop recording' : 'Start speaking'}</button><button className="voiceClear" onClick={() => { setMessages([]); setNotice('Conversation cleared.'); }}>Clear conversation</button></div>
      </section>
      <aside className="voiceSideStack"><section className="voicePanel"><span className="voiceMiniLabel">CAPABILITIES</span><h3>Built for natural conversations</h3><ul className="voiceFeatureList"><li><b>01</b><span><strong>Speech recognition</strong><small>Sarvam Saaras v4 · Indic languages</small></span></li><li><b>02</b><span><strong>AI response engine</strong><small>Existing connected AI provider</small></span></li><li><b>03</b><span><strong>Neural voice output</strong><small>Sarvam Bulbul v4 Flash</small></span></li><li><b>04</b><span><strong>Private API credentials</strong><small>Keys remain on Render backend</small></span></li></ul></section><section className="voicePanel voiceHint"><b>Android microphone access</b><p>Allow microphone permission when Android asks. Use HTTPS for browser builds and an up-to-date Android System WebView.</p></section></aside>
    </div>}

    {tab === 'outbound' && <div className="voiceOutboundGrid"><section className="voicePanel"><span className="voiceMiniLabel">AI-POWERED TELEPHONY</span><h2>Launch an outbound call</h2><p className="voiceMuted">Calls are placed through Twilio. The agent identifies itself as AI and respects requests to stop calling.</p>
      <form className="voiceCallForm" onSubmit={startOutbound}><label>Customer mobile number<input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+919876543210" inputMode="tel" required /></label><label>Call language<select value={language} onChange={e => setLanguage(e.target.value)}><option value="mr-IN">Marathi</option><option value="hi-IN">Hindi</option><option value="en-IN">English</option></select></label><label>Call objective<textarea value={purpose} onChange={e => setPurpose(e.target.value)} rows={3} maxLength={500} /></label><label className="voiceConsent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>I confirm the recipient has given permission to receive this call, and this is not an unsolicited or do-not-disturb contact.</span></label><button className="voicePrimary" disabled={working || !consent || !status?.outboundConfigured}>{working ? 'Starting…' : 'Start AI phone call'} <span>→</span></button></form>
      {!status?.outboundConfigured && <div className="voiceSetupNote"><b>Telephony setup required</b><p>Add Twilio credentials and your public Render URL to the existing Render service environment. Sarvam alone does not provide a regular mobile/PSTN phone number.</p></div>}
    </section><section className="voicePanel"><span className="voiceMiniLabel">CALL WORKFLOW</span><h3>How outbound AI calling works</h3><ol className="voiceSteps"><li><b>01</b><span>Submit a consented customer number and call purpose.</span></li><li><b>02</b><span>Twilio connects the call using your verified caller ID.</span></li><li><b>03</b><span>AI introduces itself and listens to the customer.</span></li><li><b>04</b><span>Conversation and call status are saved in call history.</span></li></ol><p className="voiceMuted">Call recording is disabled by default. Speech transcripts are stored for the workspace.</p></section></div>}

    {tab === 'history' && <section className="voicePanel"><div className="voicePanelHead"><div><span className="voiceMiniLabel">ACTIVITY & TRANSCRIPTS</span><h2>Call history</h2></div><button className="voiceRefresh" onClick={() => void refresh()}>↻ Refresh</button></div>{calls.length === 0 ? <div className="voiceEmpty compact"><b>No calls yet</b><p>In-app conversations are private to the current session. Outbound call records will appear here.</p></div> : <div className="voiceCallList">{calls.map(c => <article className="voiceCallRow" key={c.id}><div className="voiceCallGlyph">{c.direction === 'outbound' ? '↗' : '◉'}</div><div className="voiceCallMain"><b>{c.to}</b><small>{formatDate(c.createdAt)} · {c.purpose}</small>{c.transcript?.slice(-4).map((m, i) => <p key={i}><strong>{m.role === 'assistant' ? 'AI' : 'Customer'}:</strong> {m.text}</p>)}{c.error && <small className="voiceErrorText">{c.error}</small>}</div><div className="voiceCallActions"><span className={`voiceCallStatus ${c.status}`}>{c.status}</span>{['queued','ringing','in-progress'].includes(c.status) && <button onClick={() => void hangup(c.id)}>End call</button>}</div></article>)}</div>}</section>}
    <footer className="voiceFooter">AI calling must follow applicable telecom, privacy, consent and DND requirements. Do not use this feature for spam or deceptive calls.</footer>
  </div>;
}
