-- eBay shop rows: every 30 minutes instead of 15 (2 Jan 2027). Safe to run more than once.
-- The eBay key allows 5,000 calls a day, shared by every job. GitHub's schedule was slowed on 16 Dec 2026,
-- but this Supabase schedule is the one that really starts the job, and it still said every 15 minutes.
-- Needs 2026-12-08d-on-time-starts.sql to have been run already (it makes _gh_dispatch).
do $$
begin
  if to_regprocedure('public._gh_dispatch(text)') is null then
    raise exception 'Run 2026-12-08d-on-time-starts.sql first';
  end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'gh:ebay-shop';
  perform cron.schedule('gh:ebay-shop', '4,34 * * * *', $c$select public._gh_dispatch('ebay-shop.yml')$c$);
end $$;

-- Should show one row with the schedule 4,34 * * * *
select jobname, schedule, command from cron.job where jobname = 'gh:ebay-shop';
