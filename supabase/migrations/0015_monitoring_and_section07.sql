-- 2.3: monitoring and refresh safeguards, and section 07 kept from clients until approved.

-- ── One refresh at a time ────────────────────────────────────────────────────────────────────────────────────
-- A lease rather than an advisory lock: each API call may use a different pooled connection.
create table if not exists public.app_leases (
  name text primary key,
  holder uuid not null,
  expires_at timestamptz not null
);
alter table public.app_leases enable row level security;  -- no policies: service role only
revoke all on public.app_leases from anon, authenticated;
grant select, insert, update, delete on public.app_leases to service_role;

-- Returns a holder id when the lease was free (or expired), null when someone else holds it.
create or replace function public.try_lease(p_name text, p_seconds int) returns uuid
language plpgsql security definer set search_path = public as $$
declare h uuid := gen_random_uuid(); got uuid;
begin
  insert into app_leases (name, holder, expires_at) values (p_name, h, now() + make_interval(secs => p_seconds))
  on conflict (name) do update set holder = excluded.holder, expires_at = excluded.expires_at
    where app_leases.expires_at < now()
  returning holder into got;
  return got;
end $$;

create or replace function public.release_lease(p_name text, p_holder uuid) returns void
language sql security definer set search_path = public as $$
  delete from app_leases where name = p_name and holder = p_holder;
$$;
revoke all on function public.try_lease(text, int), public.release_lease(text, uuid) from public, anon, authenticated;
grant execute on function public.try_lease(text, int), public.release_lease(text, uuid) to service_role;

-- ── Never replace a day with an older fetch ───────────────────────────────────────────────────────────────────
create or replace function public.save_station_day(p_station uuid, p_day date, p_gens jsonb, p_complete boolean, p_as_of timestamptz)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into station_days (station_id, day, gens, complete, as_of, fetched_at)
  values (p_station, p_day, p_gens, p_complete, p_as_of, now())
  on conflict (station_id, day) do update
    set gens = excluded.gens, complete = excluded.complete, as_of = excluded.as_of, fetched_at = excluded.fetched_at
    where station_days.as_of <= excluded.as_of;
  get diagnostics n = row_count;
  return n > 0;  -- false: a newer fetch was already saved
end $$;
revoke all on function public.save_station_day(uuid, date, jsonb, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.save_station_day(uuid, date, jsonb, boolean, timestamptz) to service_role;

-- ── MaintainX sync log written at the start, so a run that dies still leaves a row ───────────────────────────
alter table public.maintainx_syncs add column if not exists finished_at timestamptz;
update public.maintainx_syncs set finished_at = ran_at where finished_at is null;

-- ── Watchdog (every 5 minutes): runs Vercel stopped part-way are marked, not left "running" forever ──────────
select cron.unschedule(jobid) from cron.job where jobname = 'watchdog';
select cron.schedule('watchdog', '*/5 * * * *', $$
  update public.refresh_runs set outcome = 'timeout', finished_at = now()
    where finished_at is null and started_at < now() - interval '10 minutes';
  update public.maintainx_syncs set error = coalesce(error, 'stopped before finishing (timed out)'), finished_at = now()
    where finished_at is null and ran_at < now() - interval '10 minutes';
$$);

-- ── Housekeeping (daily 03:40 AWST): keep logs from growing without limit ────────────────────────────────────
select cron.unschedule(jobid) from cron.job where jobname = 'purge-logs';
select cron.schedule('purge-logs', '40 19 * * *', $$
  delete from public.refresh_runs where started_at < now() - interval '60 days';
  delete from public.maintainx_syncs where ran_at < now() - interval '180 days';
  delete from cron.job_run_details where end_time < now() - interval '14 days';
$$);

-- ── Section 07: clients read reports through a view that leaves out actions and recommendations ──────────────
-- until Silverstone approves them. The page already hid them; now the data isn't sent either.
create or replace view public.client_reports
with (security_barrier = true) as
  select r.id, r.station_id, r.year, r.month, r.status, r.telemetry,
         case when r.actions_approved then r.content else r.content - 'actions' - 'recs' end as content,
         r.actions_approved, r.rev, r.issue_date, r.published_at
  from public.reports r
  where r.status = 'published'
    and r.station_id in (select id from public.stations where client_id = public.my_client_id());
revoke all on public.client_reports from public, anon;
grant select on public.client_reports to authenticated;

-- Clients no longer read the reports table directly (Silverstone's own policy is unchanged).
drop policy if exists client_published_reports on public.reports;

-- ── Latest data time per active station (health check): the last minute any set has a kW value ─────────────
-- (as_of is when the day was fetched, which keeps moving even when a site has gone quiet).
create or replace function public.latest_station_data() returns table (name text, as_of timestamptz)
language sql stable security definer set search_path = public as $$
  select s.name,
    (select max((d.day::timestamp + (e.i - 1) * interval '1 minute') at time zone 'Australia/Perth')
       from station_days d
       cross join lateral jsonb_each(d.gens) g
       cross join lateral jsonb_array_elements(g.value -> 'kw') with ordinality as e(v, i)
      where d.station_id = s.id and d.day >= current_date - 3 and e.v <> 'null'::jsonb)
  from stations s
  where s.active and exists (select 1 from generators g where g.station_id = s.id and g.active)
  order by s.name;
$$;
revoke all on function public.latest_station_data() from public, anon, authenticated;
grant execute on function public.latest_station_data() to service_role;
