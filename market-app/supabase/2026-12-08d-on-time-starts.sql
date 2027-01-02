-- On-time starts for the GitHub jobs (8 Dec 2026).
-- GitHub runs scheduled jobs late or skips them when it's busy: on 7–8 Dec the 10-minute Stripe sync ran about
-- once in 10 hours, deal alerts and the top pick twice a day, and the 9am price alerts at 6:30pm. A job started
-- by hand ("workflow_dispatch") starts within a minute, so Supabase now presses that button on schedule.
--
-- Before running this file:
--   1. GitHub › Settings › Developer settings › Fine-grained tokens › Generate new token
--      Name "OneMate on-time starts", expiry 1 year, Repository access: Only onepiece-restock,
--      Permissions › Actions: Read and write. Copy the token (github_pat_…).
--   2. Supabase › Project Settings › Vault (or Integrations › Vault) › Add new secret:
--      name  github_token   value  the token.   (Or uncomment the vault.create_secret line below, once.)
--   3. Supabase › Database › Extensions: pg_cron and pg_net on (this file also tries to turn them on).
-- Then run this whole file. Check: select * from cron.job;  and after a few minutes
--   select status_code, created from net._http_response order by created desc limit 10;   (204 = started)
-- Last: GitHub › repo › Settings › Secrets and variables › Actions › Variables › New variable
--   ON_TIME_STARTS = on   (GitHub's own late copies of these jobs then skip themselves).
-- To undo: select cron.unschedule(jobname) from cron.job where jobname like 'gh:%';  and delete the variable.
-- Safe to run again (each job is replaced). Times are UTC, like the workflow files (Melbourne = UTC+11 in summer).

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- select vault.create_secret('github_pat_PASTE_HERE', 'github_token', 'GitHub: start OneMate jobs');

create or replace function public._gh_dispatch(wf text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare tok text;
begin
  select decrypted_secret into tok from vault.decrypted_secrets where name = 'github_token' limit 1;
  if tok is null then raise warning 'github_token missing from Vault'; return null; end if;
  return net.http_post(
    url := 'https://api.github.com/repos/leekouris00-maker/onepiece-restock/actions/workflows/' || wf || '/dispatches',
    body := jsonb_build_object('ref', 'master'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || tok, 'Accept', 'application/vnd.github+json',
                                  'X-GitHub-Api-Version', '2022-11-28', 'User-Agent', 'onemate-supabase', 'Content-Type', 'application/json'),
    timeout_milliseconds := 10000);
end $$;
revoke all on function public._gh_dispatch(text) from public, anon, authenticated;

do $$
declare j record;
begin
  for j in select * from (values
    -- every few minutes / hours
    ('gh:stripe-sync',     '*/5 * * * *',   'stripe-sync.yml'),      -- Pro switches on within ~5 minutes of paying
    ('gh:ebay-shop',       '4,34 * * * *',  'ebay-shop.yml'),      -- every 30 min since 2 Jan 2027 (was 15: eBay's 5,000 calls a day ran out)
    ('gh:deal-alerts',     '23 */2 * * *',  'deal-alerts.yml'),
    ('gh:ebay-value',      '11,41 * * * *', 'ebay-value.yml'),       -- eBay deals + Our top pick (every 30 min since 12 Dec 2026)
    -- the morning chain, in order (8:41–9:07am Melbourne)
    ('gh:tcgplayer',       '41 20 * * *',   'tcgplayer.yml'),
    ('gh:meta-radar',      '41 20 * * *',   'meta-radar.yml'),
    ('gh:market-catalog',  '17 21 * * *',   'market-catalog.yml'),
    ('gh:recap',           '27 21 * * *',   'recap.yml'),
    ('gh:price-history',   '37 21 * * *',   'price-history.yml'),
    ('gh:card-images',     '41 21 * * *',   'card-images.yml'),
    ('gh:ebay-comps',      '47 21 * * *',   'ebay-comps.yml'),
    ('gh:push-alerts',     '7 22 * * *',    'push-alerts.yml'),     -- price alerts, collection alerts, Monday report
    -- evening
    ('gh:streak-reminder', '4 8 * * *',     'streak-reminder.yml')  -- 7:04pm Melbourne
  ) as t(name, sched, wf) loop
    perform cron.unschedule(jobid) from cron.job where jobname = j.name;
    perform cron.schedule(j.name, j.sched, format('select public._gh_dispatch(%L)', j.wf));
  end loop;
end $$;

select jobname, schedule, command from cron.job where jobname like 'gh:%' order by jobname;
