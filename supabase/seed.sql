-- First stations, checked against the October 2026 PDFs. Safe to re-run.
insert into public.clients (name) values ('Regis Resources Ltd') on conflict (name) do nothing;

insert into public.stations (key, name, client_id, site, doc_prefix, benchmark_point_pct, benchmark_kwh_per_l, benchmark_spec, intro)
select 'gw', 'Garden Well', c.id, 'Garden Well', 'EN1070', 50, 4.14, 'SS-STD-SPEC-005',
  'Garden Well Power Station supplies island-mode power to Regis Resources’ Garden Well operations from four Himoinsa HRYW-1275 D5/6 generator sets (G1, G3, G4 and G5), each rated 1,278 kVA prime, for 5,112 kVA installed.'
from public.clients c where c.name = 'Regis Resources Ltd'
on conflict (key) do nothing;

insert into public.stations (key, name, client_id, site, doc_prefix, benchmark_point_pct, benchmark_kwh_per_l, benchmark_spec, intro)
select 'pp', 'Paste Plant', c.id, 'Garden Well Paste Plant', 'EN1094', 50, 4.31, 'SS-STD-SPEC-010',
  'Paste Plant Power Station supplies island-mode power to Regis Resources’ Garden Well paste plant from three Himoinsa HSW-500 T5 generator sets (G1, G2 and G3), each rated 505 kVA prime, for 1,515 kVA installed.'
from public.clients c where c.name = 'Regis Resources Ltd'
on conflict (key) do nothing;

insert into public.generators (station_id, label, asset, comap_unit_name, kva, role, model, engine, alternator, sort)
select s.id, g.label, g.asset, g.unit, g.kva, g.role, g.model, g.engine, g.alt, g.sort
from public.stations s
join (values
  ('gw', 'G1', 'GE153', 'Garden Well G1 - GE153', 1278, 'Duty', 'Himoinsa HRYW-1275 D5/6', 'Yanmar AY40L.ET', 'Stamford PI734B', 1),
  ('gw', 'G3', 'GE154', 'Garden Well G3 - GE154', 1278, 'Duty', 'Himoinsa HRYW-1275 D5/6', 'Yanmar AY40L.ET', 'Stamford PI734B', 2),
  ('gw', 'G4', 'GE112', 'Garden Well G4 - GE112', 1278, 'Duty / standby', 'Himoinsa HRYW-1275 D5/6', 'Yanmar AY40L.ET', 'Stamford PI734B', 3),
  ('gw', 'G5', 'GE155', 'Garden Well G5 - GE155', 1278, 'Standby / duty', 'Himoinsa HRYW-1275 D5/6', 'Yanmar AY40L.ET', 'Stamford PI734B', 4),
  ('pp', 'G1', 'GEN_01', 'GEN_01 - Paste Plant', 505, 'Standby', 'Himoinsa HSW-500 T5', 'Scania DC13-72A', 'Stamford', 1),
  ('pp', 'G2', 'GEN_02', 'GEN_02 - Paste Plant', 505, 'Duty', 'Himoinsa HSW-500 T5', 'Scania DC13-72A', 'Stamford', 2),
  ('pp', 'G3', 'GEN_03', 'GEN_03 - Paste Plant', 505, 'Duty', 'Himoinsa HSW-500 T5', 'Scania DC13-72A', 'Stamford', 3)
) as g(station_key, label, asset, unit, kva, role, model, engine, alt, sort) on s.key = g.station_key
on conflict (station_id, label) do nothing;
