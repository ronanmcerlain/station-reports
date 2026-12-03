-- Sets without a working fuel meter: estimate fuel from each minute's load using the model's fuel curve.
alter table public.generators add column if not exists fuel_source text not null default 'meter' check (fuel_source in ('meter', 'estimate'));

create table if not exists public.fuel_curves (
  model text primary key,                 -- matches generators.model
  points jsonb not null,                  -- [{ "pct": 50, "kwhPerL": 4.14 }, …] in % of prime kW
  source text,                            -- e.g. 'SS-STD-SPEC-005'
  updated_at timestamptz not null default now()
);
alter table public.fuel_curves enable row level security;
create policy ss_all_curves on public.fuel_curves for all using (public.is_silverstone()) with check (public.is_silverstone());
create policy read_curves on public.fuel_curves for select using (auth.uid() is not null);
grant select on public.fuel_curves to authenticated;
grant select, insert, update, delete on public.fuel_curves to service_role;

-- Manufacturer figures from the issued reports' benchmark tables.
insert into public.fuel_curves (model, points, source) values
  ('Himoinsa HRYW-1275 D5/6', '[{"pct":25,"kwhPerL":3.85},{"pct":50,"kwhPerL":4.14},{"pct":75,"kwhPerL":4.21}]', 'SS-STD-SPEC-005'),
  ('Himoinsa HSW-500 T5', '[{"pct":50,"kwhPerL":4.31},{"pct":75,"kwhPerL":4.33},{"pct":100,"kwhPerL":4.13}]', 'SS-STD-SPEC-010'),
  ('Himoinsa HRSY500', '[{"pct":70,"kwhPerL":4.41}]', 'Himoinsa published data')
on conflict (model) do nothing;

-- Kathleen Valley: no fuel metering on its 1,250 kVA sets.
update public.generators g set fuel_source = 'estimate', model = coalesce(nullif(g.model, ''), 'Himoinsa HRYW-1275 D5/6'), kva = case when g.kva > 0 then g.kva else 1250 end
from public.stations s where s.id = g.station_id and s.key = 'kathleen-valley';
