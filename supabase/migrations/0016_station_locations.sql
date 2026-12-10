-- 2.4: station locations for the map.

alter table public.stations
  add column if not exists latitude numeric(9, 6),
  add column if not exists longitude numeric(9, 6);

alter table public.stations drop constraint if exists stations_lat_lng_check;
alter table public.stations add constraint stations_lat_lng_check check (
  (latitude is null and longitude is null)
  or (latitude between -90 and 90 and longitude between -180 and 180)
);

-- Latest minute with kW data in the last 3 days and the site load at that minute, per station.
-- Security invoker: RLS on station_days means a client only gets rows for their own stations.
create or replace function public.station_map_status()
returns table (station_id uuid, last_at timestamptz, site_kw numeric)
language sql stable security invoker set search_path = public as $$
  with d as (
    select sd.station_id, sd.day::timestamp + (e.i - 1) * interval '1 minute' as t, (e.v #>> '{}')::numeric as kw
    from station_days sd
    cross join lateral jsonb_each(sd.gens) g
    cross join lateral jsonb_array_elements(g.value -> 'kw') with ordinality as e(v, i)
    where sd.day >= (now() at time zone 'Australia/Perth')::date - 2
      and jsonb_typeof(e.v) = 'number'
  ), last as (
    select station_id, max(t) as t from d group by station_id
  )
  select l.station_id, l.t at time zone 'Australia/Perth', sum(d.kw)
  from last l join d on d.station_id = l.station_id and d.t = l.t
  group by l.station_id, l.t;
$$;
revoke all on function public.station_map_status() from public, anon;
grant execute on function public.station_map_status() to authenticated, service_role;

-- Initial locations from public sources (mine-level, approximate). Unknown sites are left empty.
update public.stations s set latitude = v.lat, longitude = v.lng
from (values
  ('box-cut',             -31.0794, 121.4336),  -- Mt Marion (Mindat, Mount Marion)
  ('centrals',            -31.0794, 121.4336),
  ('mt-marion-north-pit', -31.0794, 121.4336),
  ('carlindi',            -21.0708, 118.9008),  -- Pilgangoora (Mindat, Pilgangoora pegmatites)
  ('griffin',             -26.3578, 120.6183),  -- Jundee (Wikipedia)
  ('groundrush',          -19.7103, 129.9928),  -- Groundrush, Central Tanami (Wikipedia mines list)
  ('kathleen-valley',     -27.5089, 120.5639),  -- Kathleen townsite, centre of the Kathleen Valley pegmatites (Wikipedia)
  ('king-of-the-hill',    -28.6661, 121.1669),  -- King of the Hills (Wikipedia)
  ('main-pit',            -28.6111, 118.8403),  -- Youanmi (Wikipedia / Mindat)
  ('rox-camp',            -28.6111, 118.8403),
  ('united-north',        -28.6111, 118.8403),
  ('st-ives',             -31.3206, 121.7403),  -- St Ives (Wikipedia)
  ('mt-morgan',           -28.8072, 122.2022),  -- Mt Morgans, WA (Wikipedia)
  ('rosemont',            -27.8456, 122.2780),  -- Rosemont (Mindat)
  ('pp',                  -27.8456, 122.2780),  -- Paste plant at Rosemont (per Silverstone)
  ('gw',                  -27.8975, 122.3622),  -- Duketon project centre, ~10 km SE of Rosemont = Garden Well (Wikipedia)
  ('comet',               -29.9420, 121.1260),  -- Comet Vale townsite (Wikipedia)
  ('turnberry',           -26.3330, 118.7870)   -- ~41 km NE of Meekatharra (estimated from distance)
) as v(key, lat, lng)
where s.key = v.key and s.latitude is null;
