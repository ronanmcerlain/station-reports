-- Refresh station data every 15 minutes by calling the app's refresh endpoint from the database.
-- (Vercel's Hobby plan only allows daily cron jobs.) The bearer secret lives in Supabase Vault as 'cron_secret'
-- and must match CRON_SECRET in Vercel.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobid) from cron.job where jobname = 'refresh-stations';
select cron.schedule(
  'refresh-stations',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := 'https://station-reports-eight.vercel.app/api/cron/refresh',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 300000
  );
  $$
);
