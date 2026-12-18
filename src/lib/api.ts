const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
const TOKEN_KEY = 'shrikantai_growth_token';
let token = sessionStorage.getItem(TOKEN_KEY) || '';

export type LeadStatus = 'new' | 'qualified' | 'contacted' | 'proposal' | 'negotiation' | 'won' | 'lost';
export type Lead = {
  id: string; name: string; website: string; industry: string; location: string; contact: string;
  email: string; phone: string; need: string; evidence: string; sourceUrl: string; fitScore: number;
  estimatedValue: number; status: LeadStatus; notes: string; createdAt: string; updatedAt: string; verifiedAt?: string;
  reelId?: string; campaignId?: string; ctaUsed?: string; leadSource?: string;
  wa?: WaInfo;
};
export type Proposal = { id: string; leadId: string; leadName: string; service: string; content: string; status: string; createdAt: string };
export type Followup = { id: string; leadId: string; leadName: string; note: string; dueAt: string; done: boolean; createdAt: string };

async function call<T>(path: string, options: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { method: options.method || (options.body ? 'POST' : 'GET'), headers, ...(options.body ? { body: JSON.stringify(options.body) } : {}) });
  } catch { throw new Error('API connection failed. Check internet or server status.'); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && options.auth !== false) { logout(); window.location.reload(); }
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data as T;
}

export const login = async (user: string, password: string) => {
  const result = await call<{ token: string; user: string }>('/auth/login', { body: { user, password }, auth: false });
  token = result.token; sessionStorage.setItem(TOKEN_KEY, token); return result;
};
export const register = (email: string, password: string) => call<{ ok: boolean; email: string }>('/auth/register', { body: { email, password }, auth: false });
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

export type RenderJobState = { id?: string; status: 'queued' | 'rendering' | 'completed' | 'failed'; progress: number; step: string; error?: string; durationSec?: number | null };
export type ReelScene = { sceneType: string; onScreenText: string; voiceover: string; visual: string; cameraMotion?: string; transition?: string; durationSec?: number };
export type SocialMetrics = { reels: number; profileVisits: number; dms: number; qualifiedEnquiries: number; demosBooked: number; clientsWon: number; revenue: number; attributionMode: 'manual' | 'webhook' };
export type PostInsights = { views?: number | null; reach?: number | null; watchTimeSec?: number | null; avgViewDurationSec?: number | null; retentionPct?: number | null; shares?: number | null; saves?: number | null; source?: string };
export type SocialPost = {
  id: string; campaignId?: string; industry?: string; audience: string; area: string; format: 'reel' | 'image'; hook: string; script: string; caption: string;
  mediaUrl: string; scheduledAt: string; status: string; error: string; heygenId?: string; slides?: string[]; voice?: string[];
  scenes?: ReelScene[]; framework?: string; frameworkName?: string; creativeStyle?: string; conversionGoal?: string; conversionGoalLabel?: string;
  dmKeyword?: string; cta?: string; pinnedComment?: string; firstDmReply?: string; followupDm?: string; hashtags?: string[];
  voiceSettings?: { languageCode?: string; speaker?: string; pace?: number; temperature?: number; cta?: string };
  creativeScore?: number; offer?: string; pain?: string; hookReason?: string; qualifyingQuestions?: string[]; generationType?: string;
  renderJob?: RenderJobState | null; insights?: PostInsights;
};
export type RevenueReelInput = {
  industry: string; audience: string; service: string; language: 'auto' | 'mr-IN' | 'hi-IN' | 'en-IN';
  style: 'energetic' | 'professional' | 'storytelling' | 'cinematic'; voiceGender: 'male' | 'female'; location?: string;
  framework?: string; creativeStyle?: string; conversionGoal?: string; campaignId?: string;
};
export type SocialConfig = {
  services: string[];
  frameworks: { id: string; name: string; goal: string }[];
  conversionGoals: { id: string; label: string; keyword: string; cta: string }[];
  creativeStyles: { id: string; label: string; description: string }[];
  optimization: { recentHooks: string[]; recentFrameworks: string[]; bestFramework: string; bestCta: string; totalPosts: number; totalConversionEvents: number };
};
export type StrategyAnalysis = {
  source: string; industry: string; service: string; location: string; conversionGoal: string;
  targetAudience: string; purchasingIntent: string; painPoints: string[]; commonObjections: string[];
  competitorPositioning: string; acquisitionOpportunity: string; recommendedFrameworks: string[];
  recommendedCreativeStyle: string; angleIdeas: { framework: string; hook: string; angle: string; sceneFocus: string }[];
};
export type PerformanceReport = {
  generatedAt: string; metaInsightsAvailable: boolean; metaStatusMessage: string;
  summary: {
    totalReels: number; publishedReels: number; views: number | null; reach: number | null;
    avgWatchTimeSec: number | null; avgRetentionPct: number | null; shares: number | null; saves: number | null;
    profileVisits: number; dmEnquiries: number; whatsappLeads: number; demoBookings: number; payingCustomers: number; revenue: number;
  };
  topHooks: any[]; weakHooks: any[]; repetitiveTopics: { topic: string; count: number }[];
  bestFrameworks: { framework: string; reels: number; leads: number; demos: number; customers: number; revenue: number }[];
  bestCtas: { cta: string; reels: number; enquiries: number; customers: number; revenue: number }[];
  optimalSchedule: { slot: string; reels: number; score: number }[];
  optimizationRecommendations: string[];
  posts: any[];
};
export type AttributionDashboard = {
  summary: { totalReels: number; totalDms: number; totalLeads: number; totalDemos: number; totalWon: number; pipelineValue: number; collectedRevenue: number };
  reels: { reelId: string; campaignId: string; hook: string; audience: string; offer: string; cta: string; status: string; dms: number; qualifiedLeads: number; demosBooked: number; clientsWon: number; pipelineValue: number; collectedRevenue: number }[];
  attributedLeads: { id: string; name: string; industry: string; location: string; phone: string; reelId: string; campaignId: string; ctaUsed: string; leadSource: string; status: string; estimatedValue: number; createdAt: string }[];
};

export const getSocialConfig = () => call<SocialConfig>('/api/social/config');
export const analyzeContentStrategy = (input: { industry: string; audience?: string; service: string; location: string; conversionGoal: string }) =>
  call<{ ok: boolean; analysis: StrategyAnalysis; optimization: SocialConfig['optimization'] }>('/api/social/strategy/analyze', { body: input });
export const getSocial = () => call<{ connected: boolean; posts: SocialPost[]; metrics: SocialMetrics; jobs?: RenderJobState[] }>('/api/social');
export const generateRevenueReel = (input: RevenueReelInput) =>
  call<{ ok: boolean; post: SocialPost; mediaUrl: string; renderJob?: RenderJobState | null; voiceConfigured: boolean }>('/api/social/revenue/generate', { body: input });
export const renderSocialPost = (id: string, creativeStyle?: string) =>
  call<{ ok: boolean; renderJob: RenderJobState }>(`/api/social/${encodeURIComponent(id)}/render`, { body: creativeStyle ? { creativeStyle } : {} });
export const getRenderJobs = () => call<{ jobs: RenderJobState[] }>('/api/social/jobs');
export const getSocialPerformance = () => call<PerformanceReport>('/api/social/performance');
export const savePostInsights = (id: string, metrics: Partial<PostInsights>) =>
  call<{ ok: boolean; post: SocialPost }>(`/api/social/${encodeURIComponent(id)}/metrics`, { body: metrics });
export const getAttributionDashboard = () => call<AttributionDashboard>('/api/social/attribution/dashboard');
export const captureReelLead = (payload: {
  postId: string; name: string; phone?: string; email?: string; industry?: string; location?: string;
  need?: string; channel: 'instagram_dm' | 'whatsapp_reel'; estimatedValue?: number; demoBooked?: boolean; consent: boolean; note?: string;
}) => call<{ ok: boolean; lead: Lead; attribution: AttributionDashboard }>('/api/social/attribution/capture-lead', { body: payload });
export const deleteSocialPost = (id: string) => call<{ ok: boolean }>(`/api/social/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const createTextVideo = (prompt: string, script: string, caption: string) =>
  call<{ ok: boolean; post: SocialPost }>('/api/social/video/text', { body: { prompt, script, caption } });
export const createImageVideo = async (file: File, caption: string) => {
  const headers: Record<string, string> = { 'Content-Type': file.type || 'application/octet-stream' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let response: Response;
  try {
    response = await fetch(`${BASE}/api/social/video/image?caption=${encodeURIComponent(caption)}`, { method: 'POST', headers, body: file });
  } catch { throw new Error('API connection failed. Check internet or server status.'); }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) { logout(); window.location.reload(); }
  if (!response.ok) throw new Error(data.error || `Image video request failed (${response.status})`);
  return data as { ok: boolean; post: SocialPost };
};
export const trackSocialEvent = (postId: string, type: string, amount = 0, note = '') => call<{ ok: boolean; metrics: SocialMetrics }>('/api/social/attribution', { body: { postId, type, amount, note } });
export const getSocialMetrics = () => call<{ metrics: SocialMetrics }>('/api/social/metrics');
export const planSocial = () => call<{ ok: boolean }>('/api/social/plan', { method: 'POST' });
export const trendSocial = () => call<{ ok: boolean }>('/api/social/trends', { method: 'POST' });
export const avatarVideo = (script: string) => call<{ ok: boolean }>('/api/social/avatar', { body: { script } });
export const refreshVideo = (id: string) => call<{ post: SocialPost }>(`/api/social/${id}/refresh`, { method: 'POST' });
export const saveSocial = (id: string, changes: Partial<SocialPost> & { approve?: boolean }) => call<{ post: SocialPost }>(`/api/social/${id}`, { method: 'PATCH', body: changes });

export type MsgLang = 'en' | 'mr' | 'hi';
export type WaStatus = 'confirmed' | 'likely' | 'unknown' | 'unlikely' | 'none' | 'invalid';
export type OutreachAction = 'sent' | 'replied' | 'call_booked' | 'proposal_sent' | 'no_reply' | 'not_interested' | 'bad_number' | 'reset';
export type WaInfo = {
  status: WaStatus; source: string; display: string; link: string; message: string;
  step: 'first' | 'followup1' | 'followup2' | 'none'; stage: string; stageLabel: string;
  nextStep: string; nextStepAt: string;
};
export type OutreachQueue = {
  summary: { replied: number; due: number; ready: number; waiting: number; booked: number; sentToday: number; dailyLimit: number };
  replied: Lead[]; due: Lead[]; ready: Lead[]; booked: Lead[]; waiting: Lead[]; other: Lead[]; closed: Lead[];
};
export const getOutreachQueue = (lang: MsgLang) => call<OutreachQueue>(`/api/outreach?lang=${lang}`);
export const recordOutreach = (leadId: string, action: OutreachAction, lang: MsgLang) =>
  call<{ ok: boolean }>(`/api/outreach/${encodeURIComponent(leadId)}`, { method: 'POST', body: { action, lang } });

export type PublicPlan = { id: string; name: string; price: number; description: string; features: string[] };
export const getPublicPlans = () => call<{ plans: PublicPlan[]; checkoutConfigured: boolean }>('/public/plans', { auth: false });
export const submitPublicEnquiry = (form: { name: string; email: string; phone: string; industry: string; location: string; service: string; need: string; consent: boolean; website: string }) =>
  call<{ ok: boolean; message: string }>('/public/enquiry', { body: form, auth: false });
export const startPublicCheckout = (input: { plan: string; name: string; email: string; phone: string }) =>
  call<{ ok: boolean; checkoutUrl?: string; message?: string }>('/public/checkout', { body: input, auth: false });

export type RevenuePayment = { id: string; customer: string; amount: number; service: string; dueAt: string; reference: string; reelId?: string; leadId?: string; status: 'pending' | 'paid'; createdAt: string };
export type RevenueSubscription = { id: string; customer: string; plan: string; amount: number; billing: 'monthly' | 'yearly'; nextBillingAt: string; status: 'active' | 'paused'; createdAt: string };
export type RevenueData = { summary: { paid: number; pending: number; overdue: number; activeMrr: number; subscriptions: number }; payments: RevenuePayment[]; subscriptions: RevenueSubscription[] };
export const getRevenue = () => call<RevenueData>('/api/revenue');
export const addRevenuePayment = (input: Omit<RevenuePayment, 'id' | 'createdAt'>) => call<{ payment: RevenuePayment }>('/api/revenue/payments', { body: input });
export const updateRevenuePayment = (id: string, status: RevenuePayment['status']) => call<{ payment: RevenuePayment }>(`/api/revenue/payments/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });
export const addRevenueSubscription = (input: Omit<RevenueSubscription, 'id' | 'createdAt' | 'status'>) => call<{ subscription: RevenueSubscription }>('/api/revenue/subscriptions', { body: input });
export const updateRevenueSubscription = (id: string, status: RevenueSubscription['status']) => call<{ subscription: RevenueSubscription }>(`/api/revenue/subscriptions/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } });
export const askSalesAssistant = (customer: string, message: string) => call<{ conversation: { reply: string } }>('/api/revenue/assistant', { body: { customer, message } });

export type SalesIntelligence = {
  mode: 'rules-based' | 'ai-assisted'; provider?: string; generatedAt: string;
  summary: { openLeads: number; prioritized: number; overdueFollowups: number };
  dailyPlan: { leadId: string; leadName: string; task: string }[];
  priorities: { id: string; name: string; score: number; status: LeadStatus; industry: string; fitScore: number; ageDays: number; action: string; evidence: string; estimatedValue: number; overdueFollowups: number }[];
  opportunities: string[]; coaching: string;
};
export type SalesPitch = { mode: 'rules-based' | 'ai-assisted'; provider?: string; lead: { name: string }; draft: { whatsapp: string; emailSubject: string; emailBody: string; callOpener: string; objections: { objection: string; response: string }[]; nextFollowup: string }; disclaimer: string };
export type AcquisitionAudit = { mode: 'rules-based' | 'ai-assisted'; provider?: string; lead: { name: string }; report: { executiveSummary: string; observedFacts: string[]; recommendedService: string; confidence: string; opportunities: { area: string; hypothesis: string; validation: string }[]; discoveryQuestions: string[]; experiment: string[]; proposalOutline: string[]; caveats: string[] }; disclaimer: string };
export const getSalesIntelligence = () => call<SalesIntelligence>('/api/sales/intelligence');
export const generateSalesPitch = (leadId: string) => call<SalesPitch>('/api/sales/pitch', { body: { leadId } });
export const createAcquisitionAudit = (leadId: string) => call<AcquisitionAudit>('/api/sales/audit', { body: { leadId } });

// ---- Revenue Autopilot: offers, tracked links, Razorpay, daily report ----
export type Offer = { id: string; slug: string; name: string; description: string; kind: 'product' | 'service' | 'affiliate'; price: number; url: string; deliveryUrl: string; keyword: string; active: boolean; createdAt: string; stats: { clicks: number } };
export type OfferInput = Pick<Offer, 'name' | 'description' | 'kind' | 'price' | 'url' | 'deliveryUrl' | 'keyword'>;
export type DailyReport = { day: string; generatedAt: string; revenueToday: number; salesToday: number; revenueMonth: number; leadsToday: number; clicksToday: number; clicks7: number; reach7: number; postsToday: number; pendingPayments: number; topReel: { id: string; hook: string; revenue: number; reach: number } | null; next: string[] };
export type OsStatus = { baseUrl: string; checks: { key: string; label: string; ok: boolean }[]; webhooks: { razorpay: string; instagram: string } };
export const getOffers = () => call<{ offers: Offer[] }>('/api/offers');
export const createOffer = (input: OfferInput) => call<{ offer: Offer }>('/api/offers', { body: input });
export const updateOffer = (id: string, patch: Partial<Offer>) => call<{ offer: Offer }>(`/api/offers/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
export const deleteOffer = (id: string) => call<{ ok: boolean }>(`/api/offers/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const getOsStatus = () => call<OsStatus>('/api/revenue-os/status');
export const getTodayReport = () => call<{ report: DailyReport }>('/api/revenue-os/today');
export const getReports = () => call<{ reports: DailyReport[] }>('/api/revenue-os/reports');
export const generateReport = () => call<{ report: DailyReport }>('/api/revenue-os/report', { method: 'POST', body: {} });

export type CofounderBrief = {
  date: string; headline: string; actions: string[];
  pipeline: { id: string; name: string; leads: number; contacted: number; value: number }[];
  emails: { queued: number; sentToday: number; left: number; auto: boolean; resendConfigured: boolean };
  whatsappReady: number; followupsDue: number; hot: number;
  instagram: { product: string; reel: string; keyword: string; caption: string };
  dmReplies: { product: string; keyword: string; reply: string }[];
};
export type CofounderState = {
  settings: { enabled: boolean; runAt: string; autoEmail: boolean; dailyEmailLimit: number; lastRunAt: string };
  runs: { id: string; at: string; trigger: string; sent: number; failed: number; drafted: number; mode: string; errors: string[] }[];
  running: boolean; brief: CofounderBrief; resendConfigured: boolean; ownerEmailConfigured: boolean;
  drafts: { leadId: string; leadName: string; email: string; step: string; product: string; subject: string; text: string }[];
};
export const getCofounder = () => call<CofounderState>('/api/cofounder');
export const saveCofounder = (s: Partial<CofounderState['settings']>) => call<{ ok: boolean }>('/api/cofounder/settings', { method: 'PUT', body: s });
export const runCofounder = () => call<{ run: CofounderState['runs'][0]; brief: CofounderBrief }>('/api/cofounder/run', { body: {} });
export const stopCofounderLead = (id: string) => call<{ ok: boolean }>(`/api/cofounder/leads/${id}/stop`, { body: {} });
