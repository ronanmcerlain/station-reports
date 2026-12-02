-- Stations from the sample reports (Rosemont EN1092, Groundrush EN1095, Griffin Pit EN1063) and Carlindi (draft).
insert into public.clients (name) values ('Macmahon'), ('Northern Star Resources'), ('Pilbara Minerals') on conflict (name) do nothing;

insert into public.stations (key, name, client_id, site, doc_prefix, benchmark_point_pct, benchmark_kwh_per_l, benchmark_spec, commissioned_on, intro, active)
select v.key, v.name, c.id, v.site, v.doc, v.pt, v.bm, v.spec, v.comm::date, v.intro, v.active
from (values
  ('rosemont', 'Rosemont', 'Regis Resources Ltd', 'Rosemont', 'EN1092', 50, 4.14, 'SS-STD-SPEC-005', null,
   'Rosemont Power Station supplies island-mode power to Regis Resources’ Rosemont operations from five Himoinsa HRYW-1275 D5/6 generator sets (G1 to G5), each rated 1,278 kVA prime, for 6,390 kVA installed.', true),
  ('groundrush', 'Groundrush', 'Macmahon', 'Groundrush', 'EN1095', 50, 4.31, 'SS-STD-SPEC-010', '2026-10-12',
   'Groundrush Power Station supplies island-mode power to Macmahon’s operations from four Himoinsa HSW-500 T5 generator sets (G1–G4), each rated 505 kVA prime, for 2,020 kVA installed.', true),
  ('griffin', 'Griffin Pit', 'Northern Star Resources', 'Jundee', 'EN1063', 70, 4.41, 'Himoinsa published data', null,
   'Griffin Pit Power Station supplies power to Northern Star’s Jundee mining operations from eight Himoinsa HRSY500 generator sets (G1–G8), each rated 500 kVA prime, for 4,000 kVA installed.', true),
  ('carlindi', 'Carlindi', 'Pilbara Minerals', 'Carlindi Camp', 'TBC', 50, null, null, null, null, false)
) as v(key, name, client, site, doc, pt, bm, spec, comm, intro, active)
join public.clients c on c.name = v.client
on conflict (key) do nothing;

insert into public.generators (station_id, label, asset, comap_unit_name, kva, role, fuel_factor, model, sort)
select s.id, g.label, g.asset, g.unit, g.kva, g.role, g.ff, g.model, g.sort
from public.stations s
join (values
  ('rosemont', 'G1', 'GE150', 'Rosemont G1 - GE150', 1278, 'Duty', 5, 'Himoinsa HRYW-1275 D5/6', 1),
  ('rosemont', 'G2', 'GE156', 'Rosemont G2 - GE156', 1278, 'Duty', 5, 'Himoinsa HRYW-1275 D5/6', 2),
  ('rosemont', 'G3', 'GE171', 'Rosemont G3 - GE171', 1278, 'Duty', 5, 'Himoinsa HRYW-1275 D5/6', 3),
  ('rosemont', 'G4', 'GE201', 'Rosemont G4 - GE201', 1278, 'Duty', 5, 'Himoinsa HRYW-1275 D5/6', 4),
  ('rosemont', 'G5', 'GE149', 'Rosemont G5 - GE149', 1278, 'Duty', 5, 'Himoinsa HRYW-1275 D5/6', 5),
  ('groundrush', 'G1', 'GE130', 'Groundrush G1 - GE130', 505, 'Duty', 1, 'Himoinsa HSW-500 T5', 1),
  ('groundrush', 'G2', 'GE099', 'Groundrush G2 - GE099', 505, 'Duty', 1, 'Himoinsa HSW-500 T5', 2),
  ('groundrush', 'G3', 'GE167', 'Groundrush G3 - GE167', 505, 'Duty', 1, 'Himoinsa HSW-500 T5', 3),
  ('groundrush', 'G4', 'GE165', 'Groundrush G4 - GE165', 505, 'Duty', 1, 'Himoinsa HSW-500 T5', 4),
  ('griffin', 'G1', 'GE081', 'Jundee G1 - GE081', 500, 'Duty', 1, 'Himoinsa HRSY500', 1),
  ('griffin', 'G2', 'GE086', 'Jundee G2- GE086', 500, 'Duty', 1, 'Himoinsa HRSY500', 2),
  ('griffin', 'G3', 'GE100', 'Jundee G3 - GE100', 500, 'Duty', 1, 'Himoinsa HRSY500', 3),
  ('griffin', 'G4', 'GE101', 'Jundee G4 - GE101', 500, 'Duty', 1, 'Himoinsa HRSY500', 4),
  ('griffin', 'G5', 'GE082', 'Jundee G5 - GE082', 500, 'Duty', 1, 'Himoinsa HRSY500', 5),
  ('griffin', 'G6', 'GE083', 'Jundee G6 - GE083', 500, 'Duty', 1, 'Himoinsa HRSY500', 6),
  ('griffin', 'G7', 'GE084', 'Jundee G7 - GE084', 500, 'Duty', 1, 'Himoinsa HRSY500', 7),
  ('griffin', 'G8', 'GE085', 'Jundee G8 - GE085', 500, 'Duty', 1, 'Himoinsa HRSY500', 8)
) as g(station_key, label, asset, unit, kva, role, ff, model, sort) on s.key = g.station_key
on conflict (station_id, label) do nothing;
