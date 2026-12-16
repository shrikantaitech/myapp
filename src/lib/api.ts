const BASE = (import.meta as any).env?.VITE_API_URL || '';
const TOKEN_KEY = 'shrikantai_growth_token';
const REFRESH_KEY = 'shrikantai_growth_refresh';
let token = sessionStorage.getItem(TOKEN_KEY) || '';
let refreshToken = sessionStorage.getItem(REFRESH_KEY) || '';
let refreshInFlight: Promise<boolean> | null = null;

function setSession(access: string, refresh: string) {
  token = access; refreshToken = refresh;
  sessionStorage.setItem(TOKEN_KEY, access); sessionStorage.setItem(REFRESH_KEY, refresh);
}
function clearSession(notify = false) {
  token = ''; refreshToken = '';
  sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(REFRESH_KEY);
  if (notify) window.dispatchEvent(new Event('shrikantai:unauthorized'));
}
async function renewSession(): Promise<boolean> {
  if (!refreshToken) return false;
  if (!refreshInFlight) {
    refreshInFlight = (async () => {
      try {
        const response = await fetch(`${BASE}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.token || !data.refreshToken) return false;
        setSession(data.token, data.refreshToken); return true;
      } catch { return false; }
    })().finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

export type LeadStatus = 'new' | 'qualified' | 'contacted' | 'proposal' | 'negotiation' | 'won' | 'lost';
export type Lead = {
  id: string; name: string; website: string; industry: string; location: string; contact: string;
  email: string; phone: string; need: string; evidence: string; sourceUrl: string; fitScore: number;
  estimatedValue: number; status: LeadStatus; notes: string; createdAt: string; updatedAt: string; verifiedAt?: string; wa?: WaInfo;
};
// confirmed: their own website links to WhatsApp with this number. likely: a mobile number. unlikely: a landline. invalid: the owner found it is not on WhatsApp.
export type WaStatus = 'confirmed' | 'likely' | 'unknown' | 'unlikely' | 'none' | 'invalid';
export type WaInfo = {
  status: WaStatus; number: string; display: string; source: string; type: string; country: string;
  link: string; message: string; step: 'first' | 'followup1' | 'followup2' | 'none';
  stage: string; stageLabel: string; nextStep: string; nextStepAt: string; due: boolean; lastActionAt: string;
  history: { at: string; action: string; note?: string }[];
};
export type OutreachAction = 'sent' | 'replied' | 'call_booked' | 'proposal_sent' | 'no_reply' | 'not_interested' | 'bad_number' | 'reset';
export type OutreachSummary = { ready: number; due: number; replied: number; waiting: number; booked: number; noWhatsapp: number; sentToday: number; dailyLimit: number };
export type OutreachQueue = { summary: OutreachSummary; replied: Lead[]; due: Lead[]; ready: Lead[]; booked: Lead[]; waiting: Lead[]; other: Lead[]; closed: Lead[] };
export type MarketPreset = { id: string; label: string; cities: string[] };
export type MsgLang = 'en' | 'mr' | 'hi';
export type Proposal = { id: string; leadId: string; leadName: string; service: string; content: string; status: string; createdAt: string };
export type Followup = { id: string; leadId: string; leadName: string; note: string; dueAt: string; done: boolean; createdAt: string };

async function call<T>(path: string, options: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  const request = () => fetch(`${BASE}${path}`, { method: options.method || (options.body ? 'POST' : 'GET'), headers: { ...headers, ...(token && options.auth !== false ? { Authorization: `Bearer ${token}` } : {}) }, ...(options.body ? { body: JSON.stringify(options.body) } : {}) });
  let response: Response;
  try { response = await request(); } catch { throw new Error('API connection failed. Check internet or Render service status.'); }
  if (response.status === 401 && options.auth !== false) {
    const renewed = await renewSession();
    if (renewed) { try { response = await request(); } catch { throw new Error('API connection failed. Check internet or Render service status.'); } }
    else { clearSession(true); throw new Error('Session expired. Please sign in again.'); }
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}

export const login = async (user: string, password: string) => {
  const result = await call<{ token: string; refreshToken: string; user: string }>('/auth/login', { body: { user, password }, auth: false });
  setSession(result.token, result.refreshToken); return result;
};
export const logout = () => {
  const currentRefresh = refreshToken;
  if (currentRefresh) void fetch(`${BASE}/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: currentRefresh }) }).catch(() => undefined);
  clearSession();
};
export const isLoggedIn = () => Boolean(token && refreshToken);
export const getBootstrap = () => call<any>('/api/bootstrap');
export const getLeads = (q = '', status = 'all', lang: MsgLang = 'en') => call<{ leads: Lead[] }>(`/api/leads?q=${encodeURIComponent(q)}&status=${encodeURIComponent(status)}&lang=${lang}`);
export const getOutreachQueue = (lang: MsgLang) => call<OutreachQueue>(`/api/outreach/queue?lang=${lang}`);
export const recordOutreach = (id: string, action: OutreachAction, lang: MsgLang, note = '') => call<{ lead: Lead; summary: OutreachSummary }>(`/api/leads/${id}/outreach`, { body: { action, lang, note } });
export const createLead = (lead: Partial<Lead>) => call<{ lead: Lead }>('/api/leads', { body: lead });
export const updateLead = (id: string, changes: Partial<Lead>) => call<{ lead: Lead }>(`/api/leads/${id}`, { method: 'PATCH', body: changes });
export const deleteLead = (id: string) => call<{ ok: boolean }>(`/api/leads/${id}`, { method: 'DELETE' });
export type DiscoverResult = {
  added: Lead[]; totalFound: number; whatsappReady: number; skippedNoWhatsapp: number; listingOnly: number; note: string;
  perCity: { city: string; found: number; added: number; whatsappReady: number; skipped: number }[]; errors: { city: string; message: string }[]; sources: { title: string; uri: string }[];
};
// Discovery runs on the server as a job (it takes minutes); this starts it and checks it every 3 seconds.
export const discover = async (params: { cities: string[]; service: string; industry: string; count: number; contact: 'whatsapp' | 'any' }, onStep: (step: string) => void = () => undefined) => {
  const { jobId } = await call<{ jobId: string }>('/api/agents/discover', { body: params });
  for (let i = 0; i < 600; i++) {
    await new Promise(r => setTimeout(r, 3000));
    const s = await call<{ status: 'working' | 'done' | 'failed'; step: string; error: string; result: DiscoverResult | null }>(`/api/agents/discover/${encodeURIComponent(jobId)}`);
    onStep(s.step);
    if (s.status === 'failed') throw new Error(s.error || 'Discovery failed.');
    if (s.status === 'done' && s.result) return s.result;
  }
  throw new Error('Discovery is still running. Check your leads in a few minutes.');
};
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
  added: number; whatsappReady?: number; skippedNoWhatsapp?: number; report?: string; markets: { city: string; found: number; added: number; whatsappReady?: number; skipped?: number; sources: { title: string; uri: string }[] }[];
  errors: { city?: string; message: string }[];
};
export type AutopilotSettings = {
  enabled: boolean; timezone: string; runAt: string; dailyTargets: number; countPerMarket: number;
  markets: string[]; industry: string; service: string; lastRunDate: string; lastRunAt: string; marketCursor?: number; contactMode: 'whatsapp' | 'any';
};
export const getAutopilot = () => call<{ settings: AutopilotSettings; runs: AutopilotRun[]; running: boolean; presets: MarketPreset[]; outreach: OutreachSummary }>('/api/autopilot');
export const saveAutopilot = (settings: Partial<AutopilotSettings>) => call<{ settings: AutopilotSettings; running: boolean }>('/api/autopilot', { method: 'PUT', body: settings });
export const runAutopilotNow = () => call<{ run: AutopilotRun }>('/api/autopilot/run', { body: {} });

export type Insights = {
  mode: 'ml' | 'rules'; closed: number; won: number; needed: number; generatedAt: string;
  items: { id: string; name: string; status: LeadStatus; value: number; probability: number; expectedValue: number; overdue: boolean; action: string }[];
};
export const getInsights = () => call<Insights>('/api/insights');

export const growthGet = <T,>(path: string) => call<T>(`/api/growth/${path}`);
export const aiAnalysis = <T,>() => call<T>('/api/growth/ai-analysis', { method: 'POST' });

export type PostMetrics = { reach?: number; views?: number; follows?: number; saved?: number; shares?: number; likes?: number; comments?: number; at?: string };
export type SocialPost = { renderState?: 'pending' | 'rendering' | 'ready' | 'failed'; pillar?: string; monthKey?: string; id: string; audience: string; area: string; format: 'reel' | 'image'; hook: string; script: string; caption: string; mediaUrl: string; scheduledAt: string; status: string; error: string; igId?: string; attempts?: number; retryAt?: string; publishedAt?: string; metrics?: PostMetrics };
export type SocialSummary = { sample: number; totalReach: number; totalFollows?: number; best: { id: string; hook: string; score: number; reach: number }[]; worst: { id: string; hook: string; score: number }[]; byAudience: { name: string; posts: number; avgScore: number }[]; byFormat: { name: string; posts: number; avgScore: number }[] };
export type SocialAccount = { quota: { used: number; total: number } | null; lastSyncAt: string; tokenExpiresAt: string; autoReply: boolean };
export type SocialData = { connected: boolean; posts: SocialPost[]; summary: SocialSummary; account: SocialAccount };
export const getSocial = () => call<SocialData>('/api/social');

// Monthly calendar: plan a month of sales-focused reels, approve it in one tap, then read the month's results.
export type MonthSummary = {
  key: string; status: 'none' | 'planning' | 'rendering' | 'ready' | 'failed'; error: string; language: 'mr' | 'hi' | 'en'; autoPlan: boolean; perMonth: number;
  total: number; ready: number; rendering: number; renderFailed: number; drafts: number; approved: number; published: number; failed: number; warning: string;
  results: { published: number; reach: number; follows: number; saves: number; shares: number; comments: number; likes: number; enquiries: number;
    best: { hook: string; reach: number; score: number }[]; byPillar: { pillar: string; posts: number; avgScore: number }[] };
};
export const getMonth = () => call<MonthSummary>('/api/social/month');
export const planMonth = (language: 'mr' | 'hi' | 'en', replace = false) => call<{ ok: boolean }>('/api/social/month/plan', { body: { language, replace } });
export const retryMonth = () => call<{ retried: number }>('/api/social/month/retry', { method: 'POST' });
export const syncSocial = () => call<{ ok: boolean; updated: number }>('/api/social/sync', { method: 'POST' });
export const deleteSocial = (id: string) => call<{ ok: boolean }>(`/api/social/${id}`, { method: 'DELETE' });
export const retrySocial = (id: string) => call<{ post: SocialPost }>(`/api/social/${id}/retry`, { method: 'POST' });
export const planSocial = () => call<{ ok: boolean }>('/api/social/plan', { method: 'POST' });
export const trendSocial = () => call<{ ok: boolean }>('/api/social/trends', { method: 'POST' });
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
  if (response.status === 401) {
    const renewed = await renewSession();
    if (renewed) {
      headers.Authorization = `Bearer ${token}`;
      try { response = await fetch(`${BASE}/api/social/video/image?caption=${encodeURIComponent(caption)}`, { method: 'POST', headers, body: file }); }
      catch { throw new Error('API connection failed. Check internet or Render service status.'); }
    } else { clearSession(true); throw new Error('Session expired. Please sign in again.'); }
  }
  if (!response.ok) throw new Error(data.error || `Image video request failed (${response.status})`);
  return data as { ok: boolean; post: SocialPost };
};

// Auto viral reel: only an idea is needed. The server researches trends, writes the script and records the voice-over.
export type AutoReelState = { status: 'working' | 'done' | 'failed'; step: string; error: string; warning: string; post: SocialPost | null };
export const startAutoReel = (idea: string, language: 'mr' | 'hi' | 'en') =>
  call<{ jobId: string }>('/api/social/video/auto', { body: { idea, language } });
export const autoReelStatus = (jobId: string) => call<AutoReelState>(`/api/social/video/auto/${encodeURIComponent(jobId)}`);

export type RevenuePayment = { id: string; customer: string; amount: number; service: string; status: 'paid'|'pending'|'refunded'|'cancelled'; dueAt: string; reference: string; createdAt: string; paidAt: string };
export type RevenueSubscription = { id: string; customer: string; plan: string; amount: number; billing: 'monthly'|'yearly'; status: 'active'|'paused'|'cancelled'|'pending'; startedAt: string; nextBillingAt: string; notes: string; email?: string; phone?: string; provider?: string; providerSubscriptionId?: string; shortUrl?: string };
export type RevenueData = { summary: { paid: number; pending: number; activeMrr: number; subscriptions: number; overdue: number }; payments: RevenuePayment[]; subscriptions: RevenueSubscription[] };
export const getRevenue = () => call<RevenueData>('/api/revenue');
export const addRevenuePayment = (data: Partial<RevenuePayment>) => call<{ payment: RevenuePayment }>('/api/revenue/payments', { body: data });
export const updateRevenuePayment = (id: string, status: RevenuePayment['status']) => call<{ payment: RevenuePayment }>(`/api/revenue/payments/${id}`, { method: 'PATCH', body: { status } });
export const addRevenueSubscription = (data: Partial<RevenueSubscription>) => call<{ subscription: RevenueSubscription }>('/api/revenue/subscriptions', { body: data });
export const updateRevenueSubscription = (id: string, status: RevenueSubscription['status']) => call<{ subscription: RevenueSubscription }>(`/api/revenue/subscriptions/${id}`, { method: 'PATCH', body: { status } });
export const askSalesAssistant = (customer: string, message: string) => call<{ conversation: { reply: string; service: string; intent: string }; disclaimer: string }>('/api/sales/assistant', { body: { customer, message } });

// Public-facing acquisition funnel and SaaS subscription checkout.
export type PublicPlan = { id: string; name: string; price: number; cycle: string; description: string; features: string[] };
export const getPublicPlans = () => call<{ plans: PublicPlan[]; checkoutConfigured: boolean }>('/public/plans', { auth: false });
export const submitPublicEnquiry = (data: { name: string; email: string; phone: string; industry: string; location: string; service: string; need: string; consent: boolean; website?: string }) =>
  call<{ ok: boolean; message: string }>('/public/lead-capture', { body: data, auth: false });
export const startPublicCheckout = (data: { plan: string; name: string; email: string; phone: string }) =>
  call<{ ok: boolean; checkoutUrl: string; subscriptionId: string }>('/public/checkout', { body: data, auth: false });


export type SalesIntelligence = {
  mode: 'rules' | 'ai-assisted'; generatedAt: string;
  summary: { openLeads: number; prioritized: number; overdueFollowups: number };
  priorities: { id: string; name: string; industry: string; status: LeadStatus; score: number; fitScore: number; estimatedValue: number; ageDays: number; overdueFollowups: number; action: string; evidence: string }[];
  dailyPlan: { leadId: string; leadName: string; task: string }[];
  coaching: string; opportunities?: string[]; provider?: string;
};
export const getSalesIntelligence = () => call<SalesIntelligence>('/api/sales/intelligence', { method: 'POST', body: {} });
export type SalesPitch = {
  lead: { id: string; name: string }; mode: 'template' | 'ai-assisted'; provider?: string; generatedAt: string;
  draft: { whatsapp: string; emailSubject: string; emailBody: string; callOpener: string; objections: { objection: string; response: string }[]; nextFollowup: string };
  disclaimer: string;
};
export const generateSalesPitch = (leadId: string) => call<SalesPitch>('/api/sales/pitch', { method: 'POST', body: { leadId } });
export type AcquisitionAudit = {
  lead: { id: string; name: string }; mode: 'rules' | 'ai-assisted'; provider?: string; generatedAt: string;
  report: {
    executiveSummary: string; observedFacts: string[];
    opportunities: { area: string; hypothesis: string; validation: string }[];
    recommendedService: string; discoveryQuestions: string[]; experiment: string[];
    proposalOutline: string[]; confidence: string; caveats: string[];
  };
  disclaimer: string;
};
export const createAcquisitionAudit = (leadId: string) => call<AcquisitionAudit>(`/api/acquisition/audit/${encodeURIComponent(leadId)}`, { method: 'POST', body: {} });

