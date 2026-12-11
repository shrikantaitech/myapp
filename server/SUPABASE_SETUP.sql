-- Run once in Supabase Dashboard > SQL Editor.
-- Keep the service_role key private on the backend only.
create table if not exists public.growth_os (
  id integer primary key check (id = 1),
  data jsonb not null default '{"leads":[],"proposals":[],"followups":[],"activity":[]}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.growth_os enable row level security;

-- Do not add anon/authenticated policies. The server uses the service_role key.
-- The service_role key bypasses RLS; never expose it in the React app or APK.
