// Persistent voice data. Supabase REST when configured (same env as Growth OS), otherwise a local JSON file.
// Every row is tenant-scoped by `owner` (JWT subject). Columns: id, owner, idem_key, status, due_at, created_at, updated_at + data jsonb.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const COLS = ['id', 'owner', 'idem_key', 'status', 'due_at', 'created_at', 'updated_at'];
export const TABLES = ['voice_sessions', 'voice_messages', 'voice_events', 'voice_leads', 'voice_meetings', 'voice_emails', 'voice_jobs', 'voice_tasks', 'voice_google_tokens'];
const now = () => new Date().toISOString();
const split = f => { const col = {}, data = {}; for (const [k, v] of Object.entries(f || {})) (COLS.includes(k) ? col : data)[k === 'idem_key' ? k : k] = v; return { col, data }; };
const flat = r => r && ({ ...(r.data || {}), id: r.id, owner: r.owner, idem_key: r.idem_key, status: r.status, due_at: r.due_at, created_at: r.created_at, updated_at: r.updated_at });
const assertTable = t => { if (!TABLES.includes(t)) throw new Error(`Unknown voice table ${t}`); };

export function createVoiceStore() {
  const { SUPABASE_URL = '', SUPABASE_SERVICE_ROLE_KEY = '', DATA_DIR } = process.env;
  const remote = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
  const base = SUPABASE_URL.replace(/\/$/, '') + '/rest/v1';
  const H = { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' };

  // ---- local fallback (single process) ----
  const dir = DATA_DIR || path.join(process.cwd(), 'data');
  const file = path.join(dir, 'voice-store.json');
  let mem = {};
  if (!remote) {
    fs.mkdirSync(dir, { recursive: true });
    try { mem = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { mem = {}; }
  }
  const persistLocal = () => { const tmp = `${file}.tmp`; fs.writeFileSync(tmp, JSON.stringify(mem)); fs.renameSync(tmp, file); };
  const rows = t => (mem[t] ||= []);

  async function rest(method, p, body, prefer) {
    const r = await fetch(base + p, { method, headers: { ...H, ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000) });
    const text = await r.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* non-json */ }
    return { ok: r.ok, status: r.status, json, text };
  }
  const q = v => encodeURIComponent(v);

  return {
    remote,
    // Insert a row. With idemKey, a second insert with the same (owner, idemKey) returns the existing row and created=false.
    async insert(table, owner, fields = {}, { idemKey } = {}) {
      assertTable(table);
      const { col, data } = split(fields);
      const row = { id: crypto.randomUUID(), owner, idem_key: idemKey || null, status: col.status ?? null, due_at: col.due_at ?? null, data, created_at: now(), updated_at: now() };
      if (!remote) {
        if (idemKey) { const hit = rows(table).find(r => r.owner === owner && r.idem_key === idemKey); if (hit) return { row: flat(hit), created: false }; }
        rows(table).push(row); persistLocal(); return { row: flat(row), created: true };
      }
      const res = await rest('POST', `/${table}`, row, 'return=representation');
      if (res.ok) return { row: flat(res.json[0]), created: true };
      if (res.status === 409 && idemKey) { const hit = await this.findByIdem(table, owner, idemKey); if (hit) return { row: hit, created: false }; }
      throw new Error(`${table} insert failed (${res.status}) ${res.text.slice(0, 160)}`);
    },
    async findByIdem(table, owner, key) {
      assertTable(table);
      if (!remote) return flat(rows(table).find(r => r.owner === owner && r.idem_key === key)) || null;
      const res = await rest('GET', `/${table}?owner=eq.${q(owner)}&idem_key=eq.${q(key)}&limit=1`);
      return res.ok && res.json?.[0] ? flat(res.json[0]) : null;
    },
    async get(table, owner, id) {
      assertTable(table);
      if (!remote) return flat(rows(table).find(r => r.owner === owner && r.id === id)) || null;
      const res = await rest('GET', `/${table}?owner=eq.${q(owner)}&id=eq.${q(id)}&limit=1`);
      return res.ok && res.json?.[0] ? flat(res.json[0]) : null;
    },
    async list(table, owner, { limit = 50, status, oldestFirst = false } = {}) {
      assertTable(table);
      if (!remote) {
        let r = rows(table).filter(x => x.owner === owner && (!status || x.status === status));
        r = r.sort((a, b) => (a.created_at < b.created_at ? -1 : 1) * (oldestFirst ? 1 : -1));
        return r.slice(0, limit).map(flat);
      }
      const res = await rest('GET', `/${table}?owner=eq.${q(owner)}${status ? `&status=eq.${q(status)}` : ''}&order=created_at.${oldestFirst ? 'asc' : 'desc'}&limit=${limit}`);
      if (!res.ok) throw new Error(`${table} list failed (${res.status})`);
      return res.json.map(flat);
    },
    // Merge patch into data / update columns. Tenant-checked.
    async update(table, owner, id, patch = {}) {
      assertTable(table);
      const cur = await this.get(table, owner, id);
      if (!cur) return null;
      const { col, data } = split(patch);
      const { id: _i, owner: _o, idem_key, status, due_at, created_at, updated_at, ...curData } = cur;
      const next = { status: col.status ?? status, due_at: col.due_at ?? due_at, data: { ...curData, ...data }, updated_at: now() };
      if (!remote) { const r = rows(table).find(x => x.id === id && x.owner === owner); Object.assign(r, next); persistLocal(); return flat(r); }
      const res = await rest('PATCH', `/${table}?owner=eq.${q(owner)}&id=eq.${q(id)}`, next, 'return=representation');
      if (!res.ok) throw new Error(`${table} update failed (${res.status})`);
      return flat(res.json[0]);
    },
    // Background worker (system scope): due jobs across tenants, claimed atomically (pending -> running).
    async claimDueJobs(limit = 10) {
      const iso = now();
      if (!remote) {
        const due = rows('voice_jobs').filter(j => j.status === 'pending' && j.due_at && j.due_at <= iso).slice(0, limit);
        due.forEach(j => { j.status = 'running'; j.updated_at = now(); }); if (due.length) persistLocal();
        return due.map(flat);
      }
      const res = await rest('GET', `/voice_jobs?status=eq.pending&due_at=lte.${q(iso)}&order=due_at.asc&limit=${limit}`);
      if (!res.ok) throw new Error(`job poll failed (${res.status})`);
      const claimed = [];
      for (const j of res.json) {
        const c = await rest('PATCH', `/voice_jobs?id=eq.${j.id}&status=eq.pending`, { status: 'running', updated_at: now() }, 'return=representation');
        if (c.ok && c.json?.[0]) claimed.push(flat(c.json[0])); // empty result = another instance claimed it
      }
      return claimed;
    },
    // Jobs left 'running' after a crash go back to pending.
    async recoverStuckJobs(olderThanMs = 10 * 60_000) {
      const cutoff = new Date(Date.now() - olderThanMs).toISOString();
      if (!remote) { rows('voice_jobs').filter(j => j.status === 'running' && j.updated_at < cutoff).forEach(j => { j.status = 'pending'; }); persistLocal(); return; }
      await rest('PATCH', `/voice_jobs?status=eq.running&updated_at=lt.${q(cutoff)}`, { status: 'pending' });
    }
  };
}