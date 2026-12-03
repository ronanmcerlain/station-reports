-- Site moved to https://silverstone-reports.vercel.app: point the 15-minute refresh there.
select cron.unschedule(jobid) from cron.job where jobname = 'refresh-stations';
select cron.schedule(
  'refresh-stations',
  '*/15 * * * *',
  $$
  select net.http_get(
    url := 'https://silverstone-reports.vercel.app/api/cron/refresh',
    headers := jsonb_build_object('x-refresh-key', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 300000
  );
  $$
);
