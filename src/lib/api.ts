const BASE = (import.meta.env.VITE_API_URL ?? 'https://myapp-ufla.onrender.com').replace(/\/$/, '');
let token = sessionStorage.getItem('sai_token') || '';
export type Health = { status: 'online' | 'offline' | 'checking'; time?: string; service?: string };
const call = async (path: string, body?: unknown, auth = true) => {
  const r = await fetch(BASE + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
};
export const getHealth = async (): Promise<Health> => {
  const h = await call('/health', undefined, false);
  return { status: h.status === 'ok' ? 'online' : 'offline', time: h.time, service: h.service };
};
export const login = async (user: string, password: string) => {
  const response = await call('/auth/login', { user, password }, false);
  token = response.token;
  sessionStorage.setItem('sai_token', token);
};
export const logout = () => { token = ''; sessionStorage.removeItem('sai_token'); };
export const automate = (task: string, text: string) => call('/automate', { task, text });
