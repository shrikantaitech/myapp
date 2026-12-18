-- ShrikantAI Autonomous Voice Agent tables.
-- Run in Supabase SQL Editor. Keep service_role credentials server-side only.
create table if not exists public.voice_sessions (
  id uuid primary key,
  owner_id text not null,
  stage text not null default 'greeting',
  language text not null default 'en-IN',
  lead jsonb not null default '{}'::jsonb,
  meeting_status text not null default 'not_requested',
  email_status text not null default 'not_requested',
  calendar_event_id text,
  calendar_event_link text,
  email_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists voice_sessions_owner_updated_idx on public.voice_sessions(owner_id, updated_at desc);

create table if not exists public.voice_messages (
  id uuid primary key,
  owner_id text not null,
  session_id uuid not null references public.voice_sessions(id) on delete cascade,
  role text not null check (role in ('user','assistant','system')),
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists voice_messages_session_idx on public.voice_messages(owner_id, session_id, created_at);

create table if not exists public.voice_actions (
  id uuid primary key,
  owner_id text not null,
  session_id uuid not null references public.voice_sessions(id) on delete cascade,
  idempotency_key text not null,
  action_type text not null,
  status text not null,
  email_status text,
  calendar_event_id text,
  calendar_event_link text,
  email_error text,
  error text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id, idempotency_key)
);
create index if not exists voice_actions_owner_created_idx on public.voice_actions(owner_id, created_at desc);

create table if not exists public.voice_google_tokens (
  owner_id text primary key,
  encrypted_tokens text not null,
  scopes text,
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.voice_sessions enable row level security;
alter table public.voice_messages enable row level security;
alter table public.voice_actions enable row level security;
alter table public.voice_google_tokens enable row level security;
-- No anon/authenticated policies: all access is through the authenticated Node backend
-- using the service_role key. Never expose this key in React, Capacitor or the APK.

create table if not exists public.voice_jobs (
  id uuid primary key,
  owner_id text not null,
  session_id uuid references public.voice_sessions(id) on delete cascade,
  idempotency_key text not null unique,
  job_type text not null,
  status text not null default 'queued',
  attempts integer not null default 0,
  due_at timestamptz not null,
  payload jsonb not null default '{}'::jsonb,
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists voice_jobs_due_idx on public.voice_jobs(status, due_at);
alter table public.voice_jobs enable row level security;
