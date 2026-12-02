-- One row per station per Perth calendar day, holding each generator's 1-minute kW and hourly counter readings.
-- Finished days never change, so the 15-minute job only re-fetches today (and any day not yet complete).
create table public.station_days (
  station_id uuid not null references public.stations (id) on delete cascade,
  day date not null,                       -- Perth calendar day
  -- { "<gen label>": { "kw": [1440 ints or null], "kwh": [25], "fuel": [25], "hours": [25] } }
  -- Counter arrays hold readings at 00:00, 01:00 … 24:00 (index 24 = next midnight). Fuel is raw (before meter correction).
  gens jsonb not null,
  complete boolean not null default false, -- true once fetched after the day ended
  as_of timestamptz not null,              -- data current to this instant
  fetched_at timestamptz not null default now(),
  primary key (station_id, day)
);

alter table public.station_days enable row level security;
create policy ss_all_days on public.station_days for all using (public.is_silverstone()) with check (public.is_silverstone());
create policy client_own_days on public.station_days for select
  using (station_id in (select id from public.stations where client_id = public.my_client_id()));
