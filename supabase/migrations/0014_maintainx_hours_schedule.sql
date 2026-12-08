-- Daily at 00:20 AWST (16:20 UTC): send ComAp engine hours to MaintainX for generators with sync turned on.
select cron.unschedule(jobid) from cron.job where jobname = 'maintainx-hours';
select cron.schedule(
  'maintainx-hours',
  '20 16 * * *',
  $$
  select net.http_get(
    url := 'https://silverstone-reports.vercel.app/api/cron/maintainx-hours',
    headers := jsonb_build_object('x-refresh-key', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 300000
  );
  $$
);
