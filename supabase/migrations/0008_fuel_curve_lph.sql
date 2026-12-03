-- Fuel curves can be given in litres per hour at % of prime load (preferred, straight from spec sheets).
-- SS-STD-SPEC-005 rev 1 (Himoinsa HRYW-1275 D5/6, PRP 50 Hz, 1,278 kVA / 1,022 kW).
update public.fuel_curves set
  points = '[{"pct":25,"lph":66.4},{"pct":50,"lph":123.3},{"pct":75,"lph":182.2},{"pct":100,"lph":245.7}]',
  source = 'SS-STD-SPEC-005 rev 1, 3.2 Fuel consumption (PRP, 50 Hz)', updated_at = now()
where model = 'Himoinsa HRYW-1275 D5/6';

-- Kathleen Valley sets are the 1,250 kVA-class HRYW-1275: PRP rating 1,278 kVA per SS-STD-SPEC-005.
update public.generators g set kva = 1278
from public.stations s where s.id = g.station_id and s.key = 'kathleen-valley';
