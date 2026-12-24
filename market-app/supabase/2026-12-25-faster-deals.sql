-- Faster deal jobs (25 Dec 2026). Safe to run more than once.
-- Needs 2026-12-08d-on-time-starts.sql to have been run already (it makes _gh_dispatch and holds the GitHub token).
--   eBay deal alerts: every 30 minutes (was every 2 hours)
--   Deal Hunter:      every hour, on time (GitHub's own schedule was starting it only about 4 times a day)
-- Run this AFTER the matching code is on master.
do $$
declare j record;
begin
  if to_regprocedure('public._gh_dispatch(text)') is null then
    raise exception 'Run 2026-12-08d-on-time-starts.sql first';
  end if;
  for j in select * from (values
    ('gh:deal-alerts', '23,53 * * * *', 'deal-alerts.yml'),
    ('gh:deal-hunter', '37 * * * *',    'deal-hunter.yml')
  ) as t(name, sched, wf) loop
    perform cron.unschedule(jobid) from cron.job where jobname = j.name;
    perform cron.schedule(j.name, j.sched, format('select public._gh_dispatch(%L)', j.wf));
  end loop;
end $$;

-- to go back: run 2026-12-08d-on-time-starts.sql again, then
--   select cron.unschedule('gh:deal-hunter');
select jobname, schedule, command from cron.job where jobname in ('gh:deal-alerts', 'gh:deal-hunter') order by jobname;
