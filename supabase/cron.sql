-- Qorb: run the time-slot scheduler every minute.
-- Vercel's free (Hobby) plan only runs cron jobs once a day, so Supabase calls Qorb instead.
-- Run this in Supabase → SQL Editor AFTER db/schema.sql, once the app is deployed.
-- Replace the two values marked CHANGE_ME first.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Remove an older copy of the job if you run this file again.
select cron.unschedule(jobid) from cron.job where jobname = 'qorb-tick';

select cron.schedule(
  'qorb-tick',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://CHANGE_ME_YOUR_DOMAIN/api/cron/tick',
    headers := jsonb_build_object('Authorization', 'Bearer CHANGE_ME_CRON_SECRET'),
    timeout_milliseconds := 30000
  );
  $$
);

-- Check it is working (after a couple of minutes):
--   select status_code, created from net._http_response order by created desc limit 5;
-- Every row should show status_code 200.
