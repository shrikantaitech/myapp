import fs from 'node:fs';
import path from 'node:path';

const base = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const key = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ready = () => Boolean(base() && key());
const headers = () => ({ apikey: key(), Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' });
const dataDir = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const file = path.join(dataDir, 'voice-autonomous.json');
let state = { sessions: [], messages: [], actions: [], googleTokens: [], jobs: [] };
try { fs.mkdirSync(dataDir, { recursive: true }); if (fs.existsSync(file)) state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch (e) { console.warn('[voice-storage] local state load failed:', e.message); }
let writeQueue = Promise.resolve();
function persistLocal() { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, file); }
async function request(table, query = '', options = {}) {
  if (!ready()) throw new Error('Supabase voice tables are not configured. Run VOICE_AUTONOMOUS_SETUP.sql and set Supabase credentials.');
  const res = await fetch(`${base()}/rest/v1/${table}${query ? `?${query}` : ''}`, { ...options, headers: { ...headers(), ...(options.headers || {}) }, signal: AbortSignal.timeout(12000) });
  const body = await res.text();
  if (!res.ok) throw new Error(`Supabase ${table} request failed (${res.status}): ${body.slice(0, 240)}`);
  return body ? JSON.parse(body) : [];
}
const enc = v => encodeURIComponent(String(v));
export const voiceStorageReady = ready;
export async function listSessions(owner, limit = 50) {
  if (ready()) return request('voice_sessions', `owner_id=eq.${enc(owner)}&select=*&order=updated_at.desc&limit=${limit}`);
  return state.sessions.filter(x => x.owner_id === owner).sort((a,b) => b.updated_at.localeCompare(a.updated_at)).slice(0, limit);
}
export async function getSession(owner, id) {
  if (ready()) { const rows = await request('voice_sessions', `owner_id=eq.${enc(owner)}&id=eq.${enc(id)}&select=*&limit=1`); return rows[0] || null; }
  return state.sessions.find(x => x.owner_id === owner && x.id === id) || null;
}
export async function saveSession(row) {
  if (ready()) { const rows = await request('voice_sessions', 'on_conflict=id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(row) }); return rows[0] || row; }
  const i = state.sessions.findIndex(x => x.id === row.id && x.owner_id === row.owner_id); if (i < 0) state.sessions.unshift(row); else state.sessions[i] = row; persistLocal(); return row;
}
export async function addMessage(row) {
  if (ready()) { const rows = await request('voice_messages', '', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(row) }); return rows[0] || row; }
  state.messages.push(row); if (state.messages.length > 10000) state.messages = state.messages.slice(-10000); persistLocal(); return row;
}
export async function listMessages(owner, sessionId) {
  if (ready()) return request('voice_messages', `owner_id=eq.${enc(owner)}&session_id=eq.${enc(sessionId)}&select=*&order=created_at.asc&limit=300`);
  return state.messages.filter(x => x.owner_id === owner && x.session_id === sessionId);
}
export async function saveAction(row) {
  if (ready()) { const rows = await request('voice_actions', 'on_conflict=owner_id,idempotency_key', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(row) }); return rows[0] || row; }
  const i = state.actions.findIndex(x => x.idempotency_key === row.idempotency_key); if (i < 0) state.actions.push(row); else state.actions[i] = row; persistLocal(); return row;
}
export async function findAction(owner, idempotencyKey) {
  if (ready()) { const rows = await request('voice_actions', `owner_id=eq.${enc(owner)}&idempotency_key=eq.${enc(idempotencyKey)}&select=*&limit=1`); return rows[0] || null; }
  return state.actions.find(x => x.owner_id === owner && x.idempotency_key === idempotencyKey) || null;
}
export async function getGoogleToken(owner) {
  if (ready()) { const rows = await request('voice_google_tokens', `owner_id=eq.${enc(owner)}&select=*&limit=1`); return rows[0] || null; }
  return state.googleTokens.find(x => x.owner_id === owner) || null;
}
export async function saveGoogleToken(row) {
  if (ready()) { const rows = await request('voice_google_tokens', 'on_conflict=owner_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(row) }); return rows[0] || row; }
  const i = state.googleTokens.findIndex(x => x.owner_id === row.owner_id); if (i < 0) state.googleTokens.push(row); else state.googleTokens[i] = row; persistLocal(); return row;
}

export async function enqueueVoiceJob(row) {
  if (ready()) { const rows = await request('voice_jobs', 'on_conflict=idempotency_key', { method:'POST', headers:{ Prefer:'resolution=ignore-duplicates,return=representation' }, body:JSON.stringify(row) }); return rows[0] || row; }
  if (!state.jobs) state.jobs=[]; if (!state.jobs.some(x=>x.idempotency_key===row.idempotency_key)) state.jobs.push(row); persistLocal(); return row;
}
export async function claimDueVoiceJobs(limit=10) {
  if (ready()) {
    const stale=new Date(Date.now()-5*60_000).toISOString();
    await request('voice_jobs',`status=eq.running&updated_at=lt.${enc(stale)}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status:'failed',last_error:'Worker stopped while processing. Manual review required.',updated_at:new Date().toISOString()})});
    return request('voice_jobs', `status=eq.queued&due_at=lte.${enc(new Date().toISOString())}&select=*&order=due_at.asc&limit=${limit}`, { method:'PATCH', headers:{ Prefer:'return=representation' }, body:JSON.stringify({status:'running',updated_at:new Date().toISOString()}) });
  }
  if (!state.jobs) state.jobs=[]; const stale=Date.now()-5*60_000; state.jobs.filter(x=>x.status==='running'&&Date.parse(x.updated_at)<stale).forEach(x=>{x.status='failed';x.last_error='Worker stopped while processing. Manual review required.';}); const due=state.jobs.filter(x=>x.status==='queued'&&x.due_at<=new Date().toISOString()).slice(0,limit); due.forEach(x=>{x.status='running';x.updated_at=new Date().toISOString();}); persistLocal(); return due;
}
export async function updateVoiceJob(id, patch) {
  if (ready()) { await request('voice_jobs', `id=eq.${enc(id)}`, {method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({...patch,updated_at:new Date().toISOString()})}); return; }
  if (!state.jobs) state.jobs=[]; const j=state.jobs.find(x=>x.id===id); if(j){Object.assign(j,patch,{updated_at:new Date().toISOString()});persistLocal();}
}

export async function patchSession(owner,id,patch) {
  if (ready()) { const rows=await request('voice_sessions',`owner_id=eq.${enc(owner)}&id=eq.${enc(id)}`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({...patch,updated_at:new Date().toISOString()})}); return rows[0]||null; }
  const row=state.sessions.find(x=>x.owner_id===owner&&x.id===id); if(row){Object.assign(row,patch,{updated_at:new Date().toISOString()});persistLocal();} return row||null;
}
