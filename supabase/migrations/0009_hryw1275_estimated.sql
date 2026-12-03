-- 1,278 kVA Himoinsa HRYW-1275 D5/6 sets: fuel metering is not reliable, so fuel is estimated from load
-- using SS-STD-SPEC-005 (only the 500 kVA sets have reasonably accurate ECU fuel figures).
update public.generators g set
  fuel_source = 'estimate', kva = 1278, model = 'Himoinsa HRYW-1275 D5/6',
  engine = coalesce(g.engine, 'Yanmar AY40L.ET'), alternator = coalesce(g.alternator, 'Stamford')
from public.stations s
where s.id = g.station_id and (s.key in ('gw', 'rosemont', 'kathleen-valley', 'comet') or g.kva = 1278 or g.model = 'Himoinsa HRYW-1275 D5/6');
