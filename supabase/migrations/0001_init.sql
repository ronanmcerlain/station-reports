-- Silverstone station reports: core schema.
-- Clients see only their own stations and only published reports.
-- Silverstone staff can read and edit everything. The import job uses the service role.

create extension if not exists pgcrypto;

-- Companies that receive reports (e.g. Regis Resources).
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

-- One row per signed-in user. role decides what they can see.
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  role text not null check (role in ('silverstone', 'client')),
  client_id uuid references public.clients (id),
  receives_report_email boolean not null default true,
  created_at timestamptz not null default now(),
  check (role = 'silverstone' or client_id is not null)
);

create table public.stations (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,                      -- short code, e.g. 'gw'
  name text not null,                            -- e.g. 'Garden Well'
  client_id uuid not null references public.clients (id),
  site text,
  doc_prefix text not null,                      -- EN job number, e.g. 'EN1070'
  prime_factor numeric not null default 0.8,     -- prime kW per kVA
  benchmark_point_pct numeric not null default 50,
  benchmark_kwh_per_l numeric,
  benchmark_spec text,                           -- e.g. 'SS-STD-SPEC-005'
  commissioned_on date,                          -- first report may be a part month
  intro text,                                    -- station introduction, carried month to month
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.generators (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations (id) on delete cascade,
  label text not null,                           -- 'G1'
  asset text not null,                           -- 'GE153'
  comap_unit_name text not null,                 -- exact WebSupervisor unit name
  kva numeric not null,
  role text not null default 'Duty',
  fuel_factor numeric not null default 1,        -- meter correction, e.g. 5
  model text,
  engine text,
  alternator text,
  sort int not null default 0,
  active boolean not null default true,
  unique (station_id, label)
);

-- One report per station per month.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references public.stations (id) on delete cascade,
  year int not null,
  month int not null check (month between 1 and 12),
  status text not null default 'draft' check (status in ('draft', 'approved', 'published')),
  telemetry jsonb,                               -- calculated figures from ComAp (MonthImport)
  content jsonb not null default '{}'::jsonb,    -- Silverstone's text: key points, commentary, O&M/HSE, actions, recommendations
  actions_approved boolean not null default false, -- section 07 shown to client only when true
  rev int not null default 0,
  issue_date date,
  imported_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references auth.users (id),
  published_at timestamptz,
  pdf_path text,
  updated_at timestamptz not null default now(),
  unique (station_id, year, month)
);

create index reports_station_period on public.reports (station_id, year desc, month desc);

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger reports_touch before update on public.reports for each row execute function public.touch_updated_at();

-- Helpers for row-level security.
create or replace function public.is_silverstone() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where user_id = auth.uid() and role = 'silverstone');
$$;

create or replace function public.my_client_id() returns uuid
language sql stable security definer set search_path = public as $$
  select client_id from public.profiles where user_id = auth.uid();
$$;

alter table public.clients enable row level security;
alter table public.profiles enable row level security;
alter table public.stations enable row level security;
alter table public.generators enable row level security;
alter table public.reports enable row level security;

-- Silverstone: full access.
create policy ss_all_clients on public.clients for all using (public.is_silverstone()) with check (public.is_silverstone());
create policy ss_all_profiles on public.profiles for all using (public.is_silverstone()) with check (public.is_silverstone());
create policy ss_all_stations on public.stations for all using (public.is_silverstone()) with check (public.is_silverstone());
create policy ss_all_generators on public.generators for all using (public.is_silverstone()) with check (public.is_silverstone());
create policy ss_all_reports on public.reports for all using (public.is_silverstone()) with check (public.is_silverstone());

-- Everyone can read their own profile.
create policy own_profile on public.profiles for select using (user_id = auth.uid());

-- Clients: read-only, own company only, published reports only.
create policy client_own_company on public.clients for select using (id = public.my_client_id());
create policy client_own_stations on public.stations for select using (client_id = public.my_client_id());
create policy client_own_generators on public.generators for select
  using (station_id in (select id from public.stations where client_id = public.my_client_id()));
create policy client_published_reports on public.reports for select
  using (status = 'published' and station_id in (select id from public.stations where client_id = public.my_client_id()));
