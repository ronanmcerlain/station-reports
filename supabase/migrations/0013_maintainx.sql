-- MaintainX link per generator. Hours sync is off until Silverstone has checked each meter.
alter table public.generators
  add column if not exists maintainx_asset_id bigint,
  add column if not exists maintainx_meter_id bigint,
  add column if not exists maintainx_sync_hours boolean not null default false;

-- Log of hour readings sent to MaintainX.
create table if not exists public.maintainx_syncs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  sent int not null default 0,
  skipped jsonb,
  error text
);
alter table public.maintainx_syncs enable row level security;
create policy ss_read_mx on public.maintainx_syncs for select using (public.is_silverstone());
grant select on public.maintainx_syncs to authenticated;
grant select, insert, update on public.maintainx_syncs to service_role;
