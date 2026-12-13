-- Local Postgres check of supabase/2026-12-14-rank-rewards.sql (14 Dec 2026).
-- Load shim.sql and every earlier file first (as for set_bounties_test.sql), then run this file.
\set ON_ERROR_STOP 1
insert into auth.users (id, email, created_at) values
  ('00000000-0000-0000-0000-0000000000f1','free@x', now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000f2','pro@x',  now() - interval '60 days'),
  ('00000000-0000-0000-0000-0000000000f3','scan@x', now() - interval '60 days');
delete from public.members where user_id in ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000f3');
insert into public.members (user_id, source, until, status) values ('00000000-0000-0000-0000-0000000000f2','gift', now() + interval '30 days','gift');
insert into public.app_settings (key, value) values ('pro_link', '"https://buy.stripe.com/x"'), ('pro_live', 'true') on conflict (key) do update set value = excluded.value;
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$ begin if not coalesce(ok, false) then raise exception 'CHECK FAILED: %', what; end if; end $$;
create function pg_temp.fails(q text, msg text) returns boolean language plpgsql as $$ begin execute q; return false; exception when others then return sqlerrm like '%' || msg || '%'; end $$;
create function pg_temp.bal(u text) returns integer language sql as $$ select coalesce(sum(delta), 0)::int from public.points_ledger where user_id = u::uuid $$;

-- f3 scanned and added on two days before this file (usage counts), f1 earned 1,200 at normal amounts (paid at 25%)
insert into public.usage (user_id, name, day, n) values ('00000000-0000-0000-0000-0000000000f3', 'scan_add', current_date - 3, 40),
  ('00000000-0000-0000-0000-0000000000f3', 'scan_add', current_date - 2, 300);
insert into public.points_ledger (user_id, delta, base, kind, label) values ('00000000-0000-0000-0000-0000000000f1', 300, 1200, 'quest', 'old weeks');
insert into public.bounty_log (user_id, delta, label, ref) values ('00000000-0000-0000-0000-0000000000f1', 5000, 'fake set', 'set:OP05:100');

\ir ../supabase/2026-12-14-rank-rewards.sql
\ir ../supabase/2026-12-14-rank-rewards.sql

-- rank-up rewards
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(public.my_points() ->> 'rank_v' = '1' and public.my_points() ->> 'set_v' = '2' and public.my_points() ->> 'looks' = '2', 'flags kept');
select pg_temp.check((public.my_points() ->> 'act')::int = 1200, 'activity bounty 1200 (set bounty left out)');
select pg_temp.check((public.my_points() ->> 'bounty')::int = 6200, 'bounty still 6200');
select public.claim_rank('supernova');
select pg_temp.check((public.claim_rank('supernova') ->> 'claimed')::boolean = false, 'supernova once');
select public.claim_rank('worstgen');
select pg_temp.check(pg_temp.fails($$select public.claim_rank('warlord')$$, 'Rank not reached'), 'warlord not reached');
select pg_temp.check(pg_temp.fails($$select public.claim_rank('emperor')$$, 'Rank not reached'), 'set bounty does not count (total 6200)');
select pg_temp.check(pg_temp.fails($$select public.claim_rank('admiral')$$, 'No rank like that'), 'unknown rank');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('00000000-0000-0000-0000-0000000000f1') = 300 + 100 + 250, 'paid 100 + 250 in full (not scaled to 25%)');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((public.my_points() ->> 'bounty')::int = 6200 and (public.my_points() ->> 'act')::int = 1200, 'rank rewards add no bounty');
select pg_temp.check(public.my_points() -> 'ranks' ? 'supernova' and public.my_points() -> 'ranks' ? 'worstgen', 'ranks listed');
select pg_temp.reset();

-- scanned cards
select pg_temp.check((select sum(n) from public.scan_log where user_id = '00000000-0000-0000-0000-0000000000f3') = 160, 'seeded 40 + 120 (day cap)');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f3');
select pg_temp.check(public.log_scanned(1000) = 220, '60 a call');
select public.log_scanned(50); select public.log_scanned(50);
select pg_temp.check(public.log_scanned(5) = 280, '120 a day');
select pg_temp.check(public.log_scanned(-5) = 280 and public.log_scanned(null) = 280, 'nothing for 0 or less');
select pg_temp.check((public.my_points() ->> 'scanned')::int = 280, 'my_points scanned');
select public.claim_milestone('scan100');
select public.claim_milestone('scan250');
select pg_temp.check(pg_temp.fails($$select public.claim_milestone('scan500')$$, 'Not done yet'), 'scan500 not yet');
select pg_temp.check(public.my_points() -> 'ms' ? 'scan250', 'milestone listed');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('00000000-0000-0000-0000-0000000000f3') = (25 * 150 + 50) / 100 + (25 * 300 + 50) / 100, 'milestones scaled like any other (free 25%)');
set role anon;
select pg_temp.check(pg_temp.fails($$select public.log_scanned(5)$$, 'permission denied'), 'anon cannot log scans');
reset role;

-- 30 days of Pro
insert into public.points_ledger (user_id, delta, kind, label) values ('00000000-0000-0000-0000-0000000000f1', 4000, 'adjust', 'test');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select public.redeem('pass30');
select pg_temp.reset();
select pg_temp.check((select until > now() + interval '29 days' and source = 'pass' from public.members where user_id = '00000000-0000-0000-0000-0000000000f1'), 'Pro for 30 days');
select pg_temp.check(pg_temp.bal('00000000-0000-0000-0000-0000000000f1') = 650 + 4000 - 3750, 'cost 3750');
insert into public.points_ledger (user_id, delta, kind, label) values ('00000000-0000-0000-0000-0000000000f1', 3750, 'adjust', 'test');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check(pg_temp.fails($$select public.redeem('pass30')$$, 'You already have Pro'), 'not while Pro');
select pg_temp.reset();
select pg_temp.check(pg_temp.bal('00000000-0000-0000-0000-0000000000f1') = 900 + 3750, 'refused swap takes nothing');
select pg_temp.check((select count(*) from public.redemptions where user_id = '00000000-0000-0000-0000-0000000000f1' and item = 'pass30') = 1, 'one swap saved');
-- after it runs out it can be swapped again
update public.members set until = now() - interval '1 day' where user_id = '00000000-0000-0000-0000-0000000000f1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f1');
select public.redeem('pass30');
select pg_temp.reset();
select pg_temp.check((select count(*) from public.redemptions where user_id = '00000000-0000-0000-0000-0000000000f1' and item = 'pass30') = 2, 'again after it ran out');
insert into public.points_ledger (user_id, delta, kind, label) values ('00000000-0000-0000-0000-0000000000f2', 4000, 'adjust', 'test');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check(pg_temp.fails($$select public.redeem('pass30')$$, 'You already have Pro'), 'Pro member refused');
select pg_temp.reset();
update public.app_settings set value = 'false' where key = 'pro_live';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check(pg_temp.fails($$select public.redeem('pass30')$$, 'Everyone has Pro'), 'refused while Pro is off');
select pg_temp.reset();
update public.app_settings set value = 'true' where key = 'pro_live';

-- trade list shows the owner's poster
insert into public.trade_lists (user_id, id, name, live, groups) values ('00000000-0000-0000-0000-0000000000f3', 'abcdefabcdef', 'Scan Shop', true, '{Binder}');
insert into public.owned (id, user_id, name, card, num, status, grp) values ('f3-1', '00000000-0000-0000-0000-0000000000f3', 'Luffy', 't:1', 'OP01-001', 'owned', 'Binder');
insert into public.unlocks (user_id, id) values ('00000000-0000-0000-0000-0000000000f3', 'haki_observe'), ('00000000-0000-0000-0000-0000000000f3', 'pass7'),
  ('00000000-0000-0000-0000-0000000000f3', 'bonus_haki');
set role anon;
select pg_temp.check((public.get_trade_list('abcdefabcdef') -> 'poster' ->> 'frame') is null, 'no poster prefs: no frame');
select pg_temp.check(jsonb_array_length(public.get_trade_list('abcdefabcdef') -> 'items') = 1, 'items kept');
reset role;
insert into public.poster_prefs (user_id, item, frame, style) values ('00000000-0000-0000-0000-0000000000f3', 'f3-1', 'drift', '{"haki":"observe"}');
set role anon;
select pg_temp.check(public.get_trade_list('abcdefabcdef') -> 'poster' -> 'unlocks' = '["haki_observe", "bonus_haki"]'::jsonb
  or public.get_trade_list('abcdefabcdef') -> 'poster' -> 'unlocks' = '["bonus_haki", "haki_observe"]'::jsonb, 'looks only, not pass7');
select pg_temp.check(public.get_trade_list('abcdefabcdef') -> 'poster' -> 'style' ->> 'haki' = 'observe', 'style');
select pg_temp.check(public.get_trade_list('abcdefabcdef') -> 'poster' -> 'card' ->> 'num' = 'OP01-001', 'poster card');
select pg_temp.check(public.get_trade_list('zzzzzzzzzzzz') is null, 'unknown list');
select pg_temp.check(pg_temp.fails($$select public._get_trade_list_v1('abcdefabcdef')$$, 'permission denied'), 'inner function closed');
reset role;
select pg_temp.check((public.get_trade_list('abcdefabcdef') -> 'poster' ->> 'bounty')::int = public._bounty('00000000-0000-0000-0000-0000000000f3'), 'bounty');
update public.trade_lists set live = false where id = 'abcdefabcdef';
set role anon;
select pg_temp.check(public.get_trade_list('abcdefabcdef') is null, 'switched-off list stays hidden');
reset role;
select 'rank_rewards_test: ALL OK';
