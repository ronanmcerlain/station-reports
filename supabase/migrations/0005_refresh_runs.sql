-- One row per refresh call: shows whether the 15-minute updates are working and why one failed.
create table public.refresh_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  source text not null,                    -- 'schedule' or 'manual'
  outcome text not null default 'running', -- running | ok | partial | failed | refused
  detail jsonb
);
alter table public.refresh_runs enable row level security;
create policy ss_read_runs on public.refresh_runs for select using (public.is_silverstone());
