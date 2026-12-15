const BASE = (import.meta.env.VITE_API_URL || 'https://myapp-ufla.onrender.com').replace(/\/$/, '');
const TOKEN_KEY = 'shrikantai_growth_token';
let token = sessionStorage.getItem(TOKEN_KEY) || '';

export type LeadStatus = 'new' | 'qualified' | 'contacted' | 'proposal' | 'negotiation' | 'won' | 'lost';
export type Lead = {
  id: string; name: string; website: string; industry: string; location: string; contact: string;
  email: string; phone: string; need: string; evidence: string; sourceUrl: string; fitScore: number;
  estimatedValue: number; status: LeadStatus; notes: string; createdAt: string; updatedAt: string; verifiedAt?: string;
};
export type Proposal = { id: string; leadId: string; leadName: string; service: string; content: string; status: string; createdAt: string };
export type Followup = { id: string; leadId: string; leadName: string; note: string; dueAt: string; done: boolean; createdAt: string };

async function call<T>(path: string, options: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { method: options.method || (options.body ? 'POST' : 'GET'), headers, ...(options.body ? { body: JSON.stringify(options.body) } : {}) });
  } catch { throw new Error('API connection failed. Check internet or Render service status.'); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && options.auth !== false) { logout(); window.location.reload(); }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}

export const login = async (user: string, password: string) => {
  const result = await call<{ token: string; user: string }>('/auth/login', { body: { user, password }, auth: false });
  token = result.token; sessionStorage.setItem(TOKEN_KEY, token); return result;
};
export const logout = () => { token = ''; sessionStorage.removeItem(TOKEN_KEY); };
export const isLoggedIn = () => Boolean(token);
export const getBootstrap = () => call<any>('/api/bootstrap');
export const getLeads = (q = '', status = 'all') => call<{ leads: Lead[] }>(`/api/leads?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}`);
export const createLead = (lead: Partial<Lead>) => call<{ lead: Lead }>('/api/leads', { body: lead });
export const updateLead = (id: string, changes: Partial<Lead>) => call<{ lead: Lead }>(`/api/leads/${id}`, { method: 'PATCH', body: changes });
export const deleteLead = (id: string) => call<{ ok: boolean }>(`/api/leads/${id}`, { method: 'DELETE' });
export const discover = (params: { city: string; service: string; industry: string; count: number }) => call<{ added: Lead[]; totalFound: number; sources: { title: string; uri: string }[]; note: string }>('/api/agents/discover', { body: params });
export const createProposal = (leadId: string, service: string, offer: string) => call<{ proposal: Proposal }>('/api/agents/proposal', { body: { leadId, service, offer } });
export const getProposals = () => call<{ proposals: Proposal[] }>('/api/proposals');
export const updateProposal = (id: string, changes: Partial<Proposal>) => call<{ proposal: Proposal }>(`/api/proposals/${id}`, { method: 'PATCH', body: changes });
export const getFollowups = () => call<{ followups: Followup[] }>('/api/followups');
export const createFollowup = (leadId: string, dueAt: string, note: string) => call<{ followup: Followup }>('/api/followups', { body: { leadId, dueAt, note } });
export const updateFollowup = (id: string, done: boolean) => call<{ followup: Followup }>(`/api/followups/${id}`, { method: 'PATCH', body: { done } });
export const getDailyPlan = () => call<{ plan: string; dueFollowups: number; generatedAt: string }>('/api/agents/daily-plan', { body: {} });
export const health = () => call<{ ok: boolean; timestamp: string; aiConfigured: boolean }>('/health', { auth: false });

export type AutopilotRun = {
  id: string; startedAt: string; finishedAt: string; trigger: string; status: string;
  added: number; report?: string; markets: { city: string; found: number; added: number; sources: { title: string; uri: string }[] }[];
  errors: { city?: string; message: string }[];
};
export type AutopilotSettings = {
  enabled: boolean; timezone: string; runAt: string; dailyTargets: number; countPerMarket: number;
  markets: string[]; industry: string; service: string; lastRunDate: string; lastRunAt: string; marketCursor?: number;
};
export const getAutopilot = () => call<{ settings: AutopilotSettings; runs: AutopilotRun[]; running: boolean }>('/api/autopilot');
export const saveAutopilot = (settings: Partial<AutopilotSettings>) => call<{ settings: AutopilotSettings; running: boolean }>('/api/autopilot', { method: 'PUT', body: settings });
export const runAutopilotNow = () => call<{ run: AutopilotRun }>('/api/autopilot/run', { body: {} });

export type Insights = {
  mode: 'ml' | 'rules'; closed: number; won: number; needed: number; generatedAt: string;
  items: { id: string; name: string; status: LeadStatus; value: number; probability: number; expectedValue: number; overdue: boolean; action: string }[];
};
export const getInsights = () => call<Insights>('/api/insights');

export const growthGet = <T,>(path: string) => call<T>(`/api/growth/${path}`);
export const aiAnalysis = <T,>() => call<T>('/api/growth/ai-analysis', { method: 'POST' });

export type PostMetrics = { reach?: number; views?: number; saved?: number; shares?: number; likes?: number; comments?: number; at?: string };
export type SocialPost = { renderState?: 'pending' | 'rendering' | 'ready' | 'failed'; pillar?: string; monthKey?: string; id: string; audience: string; area: string; format: 'reel' | 'image'; hook: string; script: string; caption: string; mediaUrl: string; scheduledAt: string; status: string; error: string; heygenId?: string; igId?: string; attempts?: number; retryAt?: string; publishedAt?: string; metrics?: PostMetrics };
export type SocialSummary = { sample: number; totalReach: number; best: { id: string; hook: string; score: number; reach: number }[]; worst: { id: string; hook: string; score: number }[]; byAudience: { name: string; posts: number; avgScore: number }[]; byFormat: { name: string; posts: number; avgScore: number }[] };
export type SocialAccount = { quota: { used: number; total: number } | null; lastSyncAt: string; tokenExpiresAt: string; autoReply: boolean };
export type SocialData = { connected: boolean; posts: SocialPost[]; summary: SocialSummary; account: SocialAccount };
export const getSocial = () => call<SocialData>('/api/social');

// Monthly calendar: plan a month of sales-focused reels, approve it in one tap, then read the month's results.
export type MonthSummary = {
  key: string; status: 'none' | 'planning' | 'rendering' | 'ready' | 'failed'; error: string; language: 'mr' | 'hi' | 'en'; autoPlan: boolean; perMonth: number;
  total: number; ready: number; rendering: number; renderFailed: number; drafts: number; approved: number; published: number; failed: number; warning: string;
  results: { published: number; reach: number; saves: number; shares: number; comments: number; likes: number; enquiries: number;
    best: { hook: string; reach: number; score: number }[]; byPillar: { pillar: string; posts: number; avgScore: number }[] };
};
export const getMonth = () => call<MonthSummary>('/api/social/month');
export const planMonth = (language: 'mr' | 'hi' | 'en', replace = false) => call<{ ok: boolean }>('/api/social/month/plan', { body: { language, replace } });
export const approveMonth = () => call<{ approved: number; waiting: number; skipped: number; connected: boolean }>('/api/social/month/approve', { method: 'POST' });
export const retryMonth = () => call<{ retried: number }>('/api/social/month/retry', { method: 'POST' });
export const syncSocial = () => call<{ ok: boolean; updated: number }>('/api/social/sync', { method: 'POST' });
export const deleteSocial = (id: string) => call<{ ok: boolean }>(`/api/social/${id}`, { method: 'DELETE' });
export const retrySocial = (id: string) => call<{ post: SocialPost }>(`/api/social/${id}/retry`, { method: 'POST' });
export const planSocial = () => call<{ ok: boolean }>('/api/social/plan', { method: 'POST' });
export const trendSocial = () => call<{ ok: boolean }>('/api/social/trends', { method: 'POST' });
export const avatarVideo = (script: string) => call<{ ok: boolean }>('/api/social/avatar', { body: { script } });
export const refreshVideo = (id: string) => call<{ post: SocialPost }>(`/api/social/${id}/refresh`, { method: 'POST' });
export const saveSocial = (id: string, changes: Partial<SocialPost> & { approve?: boolean }) => call<{ post: SocialPost }>(`/api/social/${id}`, { method: 'PATCH', body: changes });


// Instagram Video Creator: authenticated requests stay behind the existing API.
export const createTextVideo = (prompt: string, script: string, caption: string) =>
  call<{ ok: boolean; post: SocialPost }>('/api/social/video/text', { body: { prompt, script, caption } });

export const createImageVideo = async (file: File, caption: string) => {
  const headers: Record<string, string> = { 'Content-Type': file.type || 'application/octet-stream' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${BASE}/api/social/video/image?caption=${encodeURIComponent(caption)}`, {
      method: 'POST', headers, body: file
    });
  } catch {
    throw new Error('API connection failed. Check internet or Render service status.');
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { logout(); window.location.reload(); }
  if (!response.ok) throw new Error(data.error || `Image video request failed (${response.status})`);
  return data as { ok: boolean; post: SocialPost };
};

// Auto viral reel: only an idea is needed. The server researches trends, writes the script and records the voice-over.
export type AutoReelState = { status: 'working' | 'done' | 'failed'; step: string; error: string; warning: string; post: SocialPost | null };
export const startAutoReel = (idea: string, language: 'mr' | 'hi' | 'en') =>
  call<{ jobId: string }>('/api/social/video/auto', { body: { idea, language } });
export const autoReelStatus = (jobId: string) => call<AutoReelState>(`/api/social/video/auto/${encodeURIComponent(jobId)}`);
