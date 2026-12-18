import crypto from 'node:crypto';
import { getGoogleToken, saveGoogleToken } from './voice-storage.js';

const now = () => new Date().toISOString();
const required = ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REDIRECT_URI','GOOGLE_TOKEN_ENCRYPTION_KEY'];
export const googleConfigured = () => required.every(k => Boolean(process.env[k]));
function keyBytes() {
  const raw = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || '';
  let b; try { b = Buffer.from(raw, 'base64'); } catch {}
  if (!b || b.length !== 32) b = Buffer.from(raw, 'hex');
  if (b.length !== 32) throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY must be 32 bytes encoded as base64 or 64 hex characters.');
  return b;
}
function encrypt(value) {
  const iv = crypto.randomBytes(12); const cipher = crypto.createCipheriv('aes-256-gcm', keyBytes(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
  return [iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join('.');
}
function decrypt(value) {
  const [iv, tag, data] = String(value || '').split('.'); if (!iv || !tag || !data) throw new Error('Stored Google credentials are invalid. Reconnect Google.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyBytes(), Buffer.from(iv,'base64')); decipher.setAuthTag(Buffer.from(tag,'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data,'base64')), decipher.final()]).toString('utf8'));
}
async function tokenFor(owner) {
  if (!googleConfigured()) throw new Error('Google OAuth is not configured on the server.');
  const row = await getGoogleToken(owner); if (!row?.encrypted_tokens) throw new Error('Google account is not connected. Connect Google Calendar and Gmail first.');
  const tokens = decrypt(row.encrypted_tokens);
  if (tokens.expiry_date && tokens.expiry_date > Date.now() + 60000) return tokens.access_token;
  if (!tokens.refresh_token) throw new Error('Google refresh token is missing. Reconnect Google with offline access.');
  const form = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: tokens.refresh_token, grant_type: 'refresh_token' });
  const res = await fetch('https://oauth2.googleapis.com/token', { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:form, signal:AbortSignal.timeout(15000) });
  const data = await res.json().catch(()=>({})); if (!res.ok) throw new Error(data.error_description || data.error || 'Google token refresh failed. Reconnect Google.');
  const next = { ...tokens, ...data, refresh_token: tokens.refresh_token, expiry_date: Date.now() + Number(data.expires_in || 3600) * 1000 };
  await saveGoogleToken({ ...row, encrypted_tokens: encrypt(next), updated_at: now() }); return next.access_token;
}
async function googleApi(owner, url, options = {}) {
  const access = await tokenFor(owner);
  const res = await fetch(url, { ...options, headers: { Authorization:`Bearer ${access}`, ...(options.headers || {}) }, signal:AbortSignal.timeout(20000) });
  const data = await res.json().catch(()=>({}));
  if (!res.ok) { const e = new Error(data.error?.message || `Google API failed (${res.status}).`); e.status=res.status; throw e; }
  return data;
}
export function buildGoogleAuthUrl(state) {
  if (!googleConfigured()) throw new Error(`Google OAuth setup missing: ${required.filter(k=>!process.env[k]).join(', ')}`);
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({ client_id:process.env.GOOGLE_CLIENT_ID, redirect_uri:process.env.GOOGLE_REDIRECT_URI, response_type:'code', access_type:'offline', prompt:'consent', include_granted_scopes:'true', scope:'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/gmail.send', state }).toString();
  return u.toString();
}
export async function exchangeGoogleCode(code, owner) {
  const form = new URLSearchParams({ code, client_id:process.env.GOOGLE_CLIENT_ID, client_secret:process.env.GOOGLE_CLIENT_SECRET, redirect_uri:process.env.GOOGLE_REDIRECT_URI, grant_type:'authorization_code' });
  const res = await fetch('https://oauth2.googleapis.com/token', { method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'}, body:form, signal:AbortSignal.timeout(15000) });
  const data = await res.json().catch(()=>({})); if (!res.ok) throw new Error(data.error_description || data.error || 'Google OAuth exchange failed.');
  if (!data.refresh_token) { const old=await getGoogleToken(owner); if (old?.encrypted_tokens) data.refresh_token=decrypt(old.encrypted_tokens).refresh_token; }
  if (!data.refresh_token) throw new Error('Google did not return a refresh token. Remove the app access from your Google Account and connect again.');
  data.expiry_date=Date.now()+Number(data.expires_in||3600)*1000;
  await saveGoogleToken({ owner_id:owner, encrypted_tokens:encrypt(data), scopes:'calendar.events calendar.readonly gmail.send', connected_at:now(), updated_at:now() });
  return await googleApi(owner,'https://www.googleapis.com/oauth2/v2/userinfo');
}
export async function googleConnectionStatus(owner) {
  const row=await getGoogleToken(owner); if (!row) return { connected:false, configured:googleConfigured() };
  try { const profile=await googleApi(owner,'https://www.googleapis.com/oauth2/v2/userinfo'); return { connected:true, configured:true, email:profile.email }; }
  catch(e) { return { connected:false, configured:true, error:e.message }; }
}
export async function checkCalendarAvailability(owner, start, end) {
  const data=await googleApi(owner,'https://www.googleapis.com/calendar/v3/freeBusy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({timeMin:start,timeMax:end,items:[{id:'primary'}]})});
  const busy=data.calendars?.primary?.busy||[]; return { available:busy.length===0, busy };
}
export async function createCalendarEvent(owner, event) {
  return googleApi(owner,'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all&conferenceDataVersion=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({summary:event.summary,description:event.description,start:{dateTime:event.start,timeZone:event.timeZone||'Asia/Kolkata'},end:{dateTime:event.end,timeZone:event.timeZone||'Asia/Kolkata'},attendees:[{email:event.email}],conferenceData:{createRequest:{requestId:event.requestId,conferenceSolutionKey:{type:'hangoutsMeet'}}}})});
}
export async function sendGmail(owner,{to,subject,body}) {
  const raw=`To: ${to}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(body,'utf8').toString('base64')}`;
  const encoded=Buffer.from(raw,'utf8').toString('base64url');
  return googleApi(owner,'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({raw:encoded})});
}
