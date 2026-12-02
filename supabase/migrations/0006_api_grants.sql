-- New Supabase projects don't grant the API roles access to tables automatically, so grant it explicitly.
-- Row-level security policies still decide which rows each signed-in user can see or change.
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

grant select on public.clients, public.profiles, public.stations, public.generators, public.reports, public.station_days, public.refresh_runs to authenticated;
grant insert, update, delete on public.clients, public.profiles, public.stations, public.generators, public.reports to authenticated; -- Silverstone only, via RLS
grant usage, select on all sequences in schema public to authenticated;

grant execute on function public.is_silverstone(), public.my_client_id() to authenticated, service_role;

-- Tables added later get the same.
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant select on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to service_role, authenticated;
