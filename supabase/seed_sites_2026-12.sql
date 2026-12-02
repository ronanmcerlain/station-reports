-- Remaining WebSupervisor sites, added as drafts (EN number, kVA and benchmark to be completed in Admin → Stations).
-- Client names as grouped in WebSupervisor; edit them on the Users page if needed.
insert into public.clients (name) values
  ('Vault'), ('Valiant Gold'), ('Rox'), ('Mt Morgan'), ('Mt Marion'), ('Meeka Metals'), ('Liontown'), ('Gold Fields')
on conflict (name) do nothing;

insert into public.stations (key, name, client_id, site, doc_prefix, benchmark_point_pct, active)
select v.key, v.name, c.id, v.site, 'TBC', 50, false
from (values
  ('king-of-the-hill', 'King of the Hill', 'Vault', 'King of the Hill'),
  ('comet', 'Comet', 'Valiant Gold', 'Comet'),
  ('united-north', 'United North', 'Rox', 'United North'),
  ('main-pit', 'Main Pit', 'Rox', 'Main Pit'),
  ('rox-camp', 'Camp', 'Rox', 'Camp'),
  ('mt-morgan', 'Mt Morgan Village', 'Mt Morgan', 'Village Power Station'),
  ('mt-marion-north-pit', 'Mt Marion North Pit', 'Mt Marion', 'North Pit'),
  ('centrals', 'Centrals', 'Mt Marion', 'Centrals'),
  ('box-cut', 'Box Cut', 'Mt Marion', 'Box Cut'),
  ('turnberry', 'Turnberry', 'Meeka Metals', 'Turnberry'),
  ('kathleen-valley', 'Kathleen Valley', 'Liontown', 'KC Pit'),
  ('st-ives', 'St Ives', 'Gold Fields', 'St Ives')
) as v(key, name, client, site)
join public.clients c on c.name = v.client
on conflict (key) do nothing;

insert into public.generators (station_id, label, asset, comap_unit_name, kva, role, sort)
select s.id, g.label, g.asset, g.unit, 0, 'Duty', g.sort
from public.stations s
join (values
  ('king-of-the-hill','G1','GE170','KOH G1 - GE170',1), ('king-of-the-hill','G2','GE169','KOH G2 - GE169',2),
  ('comet','G1','GE202','Comet G1 - GE202',1), ('comet','G2','GE204','Comet G2 - GE204',2), ('comet','G3','GE152','Comet G3 - GE152',3), ('comet','G4','GE091','Comet G4 - GE091',4),
  ('united-north','G1','GE095','U.North G1 - GE095',1), ('united-north','G2','GE094','U.North G2 - GE094',2), ('united-north','G3','GE117','U.North G3 - GE117',3),
  ('united-north','G4','GE079','U.North G4 - GE079',4), ('united-north','G5','GE103','U.North G5 - GE103',5), ('united-north','G6','GE107','U.North G6 - GE107',6),
  ('main-pit','G1','GE104','Main G1 - GE104',1), ('main-pit','G2','GE105','Main G2 - GE105',2), ('main-pit','G3','GE106','Main G3 - GE106',3), ('main-pit','G4','GE102','Main G4 - GE102',4),
  ('rox-camp','G1','GE127','Camp G1 - GE127',1), ('rox-camp','G2','GE128','Camp G2 - GE128',2), ('rox-camp','G3','GE123','Camp G3 - GE123',3),
  ('mt-morgan','G1','G1','Mt.Morgan G1',1), ('mt-morgan','G2','G2','Mt.Morgan G2',2), ('mt-morgan','G3','G3','Mt.Morgan G3',3), ('mt-morgan','G4','G4','Mt.Morgan G4',4),
  ('mt-marion-north-pit','G1','GE172','G1- GE 172',1), ('mt-marion-north-pit','G2','GE173','G2- GE173',2), ('mt-marion-north-pit','G3','GE175','G3- GE 175',3),
  ('mt-marion-north-pit','G4','GE179','G4- GE 179',4), ('mt-marion-north-pit','G5','GE180','G5- GE 180',5),
  ('centrals','G1','GE136','Centrals G1 - GE136',1), ('centrals','G2','GE168','Centrals G2 - GE168',2), ('centrals','G3','GE166','Centrals G3 - GE166',3),
  ('box-cut','G1','GE134','Mount Marion Boxcut GE134 G1',1), ('box-cut','G2','GE132','Mount Marion Boxcut GE132 G2',2), ('box-cut','G3','GE133','Mount Marion Boxcut GE133 G3',3),
  ('turnberry','G1','GEN 1','Meeka Turnberry GEN 1',1), ('turnberry','G2','GEN 2','Meeka Turnberry GEN 2',2), ('turnberry','G3','GEN 3','Meeka Turnberry GEN 3',3), ('turnberry','G4','GEN 4','Meeka Turnberry Gen 4',4),
  ('kathleen-valley','G1','GE157','KC Pit G1 - GE157',1), ('kathleen-valley','G2','GE158','KC Pit G2 - G158',2),
  ('st-ives','G1','GE096','St. Ives G1 - GE096',1), ('st-ives','G2','GE097','St. Ives G2 - GE097',2), ('st-ives','G3','GE098','St. Ives G3 - GE098',3), ('st-ives','G4','GE190','St. Ives G4 - GE190',4),
  ('carlindi','G1','GEN_01','Carlindi - GEN_01',1), ('carlindi','G2','GEN_02','Carlindi - GEN_02',2), ('carlindi','G3','GEN_03','Carlindi - GEN_03',3), ('carlindi','G4','GEN_04','Carlindi - GEN_04',4)
) as g(station_key, label, asset, unit, sort) on s.key = g.station_key
on conflict (station_id, label) do nothing;
