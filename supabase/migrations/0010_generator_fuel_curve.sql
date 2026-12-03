-- Each generator can be given a specific fuel curve (by curve name). Fuel correction factors are retired:
-- sets either report fuel from the engine ECU, or are estimated from a fuel curve.
alter table public.generators add column if not exists fuel_curve text references public.fuel_curves (model) on update cascade on delete set null;
update public.generators set fuel_curve = model where fuel_source = 'estimate' and model in (select model from public.fuel_curves);
update public.generators set fuel_factor = 1 where fuel_factor <> 1;
comment on column public.generators.fuel_source is 'ecu (engine fuel-used counter via ComAp) or estimate (from fuel_curve)';
comment on column public.generators.fuel_factor is 'Retired: always 1';
comment on column public.fuel_curves.model is 'Curve name, e.g. Himoinsa HRYW-1275 D5/6 (PRP 50 Hz)';
