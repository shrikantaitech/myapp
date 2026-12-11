const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8080';
let token = '';
const call = async (path: string, body: unknown, auth = true) => {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
};
export const login = async (user: string, password: string) => { token = (await call('/auth/login', { user, password }, false)).token; };
export const automate = (task: string, text: string) => call('/automate', { task, text });