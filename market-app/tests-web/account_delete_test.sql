-- Local Postgres 16 check of supabase/2026-12-28b-account-delete.sql (28 Dec 2026): closing an account at every stage of
-- a verified trade and a consignment. Load the whole chain first (see README), then run this from the repo root.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@x' from unnest(array['a','b','c','d']) x;
insert into public.owners values ('00000000-0000-0000-0000-00000000000a'); delete from public.members;
insert into public.testers (user_id) values ('00000000-0000-0000-0000-00000000000b'), ('00000000-0000-0000-0000-00000000000c'), ('00000000-0000-0000-0000-00000000000d');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000' || u, false), set_config('role', 'authenticated', false) $$;
create function pg_temp.reset() returns void language sql as $$ select set_config('role', 'postgres', false), set_config('request.jwt.claim.sub', '', false) $$;
create function pg_temp.is(got anyelement, want anyelement, what text) returns text language plpgsql as $$ begin if got is distinct from want then raise exception '% : got % want %', what, got, want; end if; return 'ok ' || what; end $$;
create function pg_temp.fails(q text, want text, what text) returns text language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like want then raise exception '% : failed with "%", wanted "%"', what, sqlerrm, want; end if;
    return 'ok ' || what;
  end;
  raise exception '% : should have failed', what;
end $$;
-- a fresh trade between Ann (a) and Ben (b)
create function pg_temp.trade(vid text, b text default 'c') returns void language sql security definer as $$
  insert into public.verified_trades (id, a_user, b_user, a_name, b_name) values (vid, '00000000-0000-0000-0000-00000000000b', ('00000000-0000-0000-0000-00000000000' || b)::uuid, 'Ann', 'Ben') $$;
create function pg_temp.st(v text) returns text language sql security definer as $$ select status from public.verified_trades where id = v $$;
create function pg_temp.rev(v text) returns int language sql security definer as $$ select rev from public.verified_trades where id = v $$;
create function pg_temp.sql(q text) returns void language plpgsql security definer as $$ begin execute q; end $$;
create function pg_temp.mine(v text) returns jsonb language sql as $$ select x from jsonb_array_elements(public.my_vts()) x where x->>'id' = v $$;
grant execute on all functions in schema pg_temp to authenticated;
grant insert, select, delete, update on storage.objects to authenticated;
insert into public.desk_config (id) values (true) on conflict do nothing;
update public.desk_config set address = 'PO Box 1', pay_link = 'https://buy.stripe.com/x', post_fee = 12 where id = true;


create function pg_temp.at(vid text, st text, extra text default '') returns void language plpgsql security definer as $$ begin
  insert into public.verified_trades (id, a_user, b_user, a_name, b_name, status, a_items, b_items)
    values (vid, '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'Ann', 'Ben', st, '[{"id":"a1","name":"A"}]', '[{"id":"b1","name":"B"}]');
  if extra <> '' then execute 'update public.verified_trades set ' || extra || ' where id = ' || quote_literal(vid); end if; end $$;
grant execute on all functions in schema pg_temp to authenticated;
select pg_temp.at('T-LINES', 'lines'); select pg_temp.at('T-PAY', 'pay', 'a_paid_at = now(), b_paid_at = null'); select pg_temp.at('T-POST0', 'post');
select pg_temp.at('T-POST1', 'post', 'a_posted_at = now(), a_track = ''AB123456'''); select pg_temp.at('T-CHECK', 'check', 'a_here_at = now(), b_here_at = now()');
select pg_temp.at('T-CHOOSE', 'problem', 'a_here_at = now(), b_here_at = now(), problem_side = ''a'''); select pg_temp.at('T-WAIT', 'problem', 'a_here_at = now(), b_here_at = now(), problem_side = ''b''');
select pg_temp.at('T-SENT', 'sent'); select pg_temp.at('T-DONE', 'done', 'updated_at = now() - interval ''5 days'''); select pg_temp.at('T-OLD', 'done', 'updated_at = now() - interval ''100 days''');
insert into storage.objects (bucket_id, name) values ('deskphotos', '00000000-0000-0000-0000-00000000000c/T-CHECK/f.jpg');
insert into public.desk_photos values ('T-CHECK', 'b', 'b1', 'front', '00000000-0000-0000-0000-00000000000c/T-CHECK/f.jpg'), ('T-DONE', 'b', 'b1', 'front', '00000000-0000-0000-0000-00000000000c/T-DONE/gone.jpg');
insert into public.consignments (id, user_id, name, est, floor, status, payout, updated_at) select 'C-' || s, '00000000-0000-0000-0000-00000000000c', s, 100, 80, s, 85, now() - case when s = 'paid' then interval '100 days' else interval '1 day' end
  from unnest(array['asked','accepted','posted','here','listed','sold','paid']) s;
insert into public.desk_events (kind, ref, who, act) values ('vt', 'T-CHECK', '00000000-0000-0000-0000-00000000000c', 'posted'), ('vt', 'T-CHECK', '00000000-0000-0000-0000-00000000000b', 'posted'), ('vt', 'T-CHECK', '00000000-0000-0000-0000-00000000000a', 'owner:here');

-- Ben closes his account from the app
select pg_temp.as_user('c'); select public.delete_my_account(); select pg_temp.reset();
select pg_temp.is((select count(*)::int from auth.users where email = 'c@x'), 0, 'the login is gone, whatever was open');
select pg_temp.is((select count(*)::int from public.verified_trades), 10, 'no trade vanished');
select pg_temp.is((select string_agg(id || '=' || status, ' ' order by id) from public.verified_trades),
  'T-CHECK=check T-CHOOSE=return T-DONE=done T-LINES=cancelled T-OLD=done T-PAY=cancelled T-POST0=cancelled T-POST1=post T-SENT=sent T-WAIT=problem', 'nothing posted: cancelled. Cards moving: kept open');
select pg_temp.is((select count(*)::int from public.verified_trades where b_user is null and b_name = 'Closed account' and a_name = 'Ann'), 10, 'his side is marked closed, hers untouched');
select pg_temp.is((select string_agg(id, ' ' order by id) from public.verified_trades where b_contact is distinct from 'c@x'), 'T-OLD', 'email kept, except on one finished over 90 days ago');
select pg_temp.is((select string_agg(id || '=' || status, ' ' order by id) from public.consignments),
  'C-accepted=withdrawn C-asked=withdrawn C-here=here C-listed=listed C-paid=paid C-posted=posted C-sold=sold', 'consignments we hold or owe on stay open');
select pg_temp.is((select contact from public.consignments where id = 'C-paid'), null, 'an old finished one keeps no email');
select pg_temp.is((select count(*)::int from public.desk_photos), 1, 'the open trade keeps its photo; a removed file’s row goes');

-- Ann's side carries on
select pg_temp.as_user('b');
select pg_temp.is(jsonb_array_length(public.my_vts()), 10, 'Ann still has every trade');
select pg_temp.is(pg_temp.mine('T-CHECK')->>'side', 'a', 'as the same side'); select pg_temp.is(pg_temp.mine('T-CHECK')::text like '%c@x%', false, 'and never sees his email');
select pg_temp.is(pg_temp.mine('T-CHECK')->>'note' like 'The other trader closed%', true, 'she’s told');
select pg_temp.is(pg_temp.mine('T-DONE')->>'note', null, 'a finished one isn’t touched');
select pg_temp.is((select count(*)::int from storage.objects), 1, 'she still sees his photo of the card');
select pg_temp.is(public.vt_got('T-SENT'), 'done', 'her confirming is enough');
select pg_temp.fails('select public.desk_forget(true)', 'permission denied%', 'members can’t run the clean-up');
select pg_temp.as_user('d'); select pg_temp.is((select count(*)::int from storage.objects), 0, 'nobody else sees the photo');

-- the owner can reach him and finish every one
select pg_temp.as_user('a');
create temp table desk as select public.owner_desk() d;
select pg_temp.is((select x->>'b_email' from desk, jsonb_array_elements(d->'trades') x where x->>'id' = 'T-CHECK'), 'c@x', 'the owner has his email');
select pg_temp.is((select x->>'email' from desk, jsonb_array_elements(d->'consignments') x where x->>'id' = 'C-sold'), 'c@x', 'and can pay him for a sale');
select pg_temp.is((select string_agg(distinct (e->>'act') || ':' || (e->>'side'), ' ' order by (e->>'act') || ':' || (e->>'side')) from desk, jsonb_array_elements(d->'trades') x, jsonb_array_elements(x->'log') e where x->>'id' = 'T-CHECK'),
  'account closed:b owner:here:us posted:a posted:b', 'the log still says who did what');
select public.owner_check('T-CHECK', 'b', 'b1', 'pass'); select public.owner_check('T-CHECK', 'a', 'a1', 'condition', 'Bent');
select pg_temp.is(public.owner_vt('T-CHECK', 'result'), 'return', 'a choice nobody can make: everything goes back');
select public.owner_vt('T-CHECK', 'recheck'); select public.owner_check('T-CHECK', 'a', 'a1', 'pass'); select public.owner_check('T-CHECK', 'b', 'b1', 'condition', 'Bent');
select pg_temp.is(public.owner_vt('T-CHECK', 'result'), 'problem', 'Ann can still choose'); 
select pg_temp.fails('select public.owner_vt(''T-CHECK'', ''ban'', ''b'')', 'That account is already closed', 'nobody to stop');
select pg_temp.is(public.owner_vt('T-POST1', 'noshow'), 'return', 'her posted cards can go back');
select pg_temp.is(public.owner_consign('C-sold', 'paid'), 'paid', 'the payout can be closed'); select pg_temp.is(public.owner_consign('C-posted', 'here'), 'here', 'and a parcel received');
select pg_temp.as_user('b'); select public.vt_choose('T-CHECK', 'go');

-- both gone, and a login deleted from the dashboard instead of the app
select pg_temp.reset(); delete from auth.users where email = 'b@x';
select pg_temp.is((select a_contact || ' ' || b_contact from public.verified_trades where id = 'T-CHECK'), 'b@x c@x', 'both reachable, deleted from the dashboard too');
select pg_temp.is((select count(*)::int from public.verified_trades), 10, 'still nothing lost');

-- 90 days on
select pg_temp.is(public.desk_forget(true)->>'cleared', '0', 'nothing forgotten early');
update public.verified_trades set updated_at = now() - interval '91 days'; update public.consignments set updated_at = now() - interval '91 days';
select public.desk_forget(true);
select pg_temp.is((select count(*)::int from public.verified_trades where a_contact is null and b_contact is null), (select count(*)::int from public.verified_trades where status in ('done', 'cancelled')), 'closed 90 days: emails gone; open ones keep theirs');
select pg_temp.is((select count(*)::int from public.consignments where contact is not null), 3, 'the same for consignments');
select pg_temp.is((select count(*)::int from public.desk_photos), 1, 'an open trade’s photo stays');
update public.verified_trades set status = 'done' where id = 'T-CHECK';
select pg_temp.is(public.desk_forget()->'photos', '["00000000-0000-0000-0000-00000000000c/T-CHECK/f.jpg"]'::jsonb, 'then its file is listed for deleting');
select pg_temp.is((select count(*)::int from public.desk_photos), 1, 'listing changes nothing'); select public.desk_forget(true);
select pg_temp.is((select count(*)::int from public.desk_photos), 0, 'and forgotten');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ff', 'new@x'); delete from auth.users where email = 'new@x';
select pg_temp.is((select count(*)::int from auth.users where email = 'new@x'), 0, 'an account with no deals just goes');
select 'ALL OK' as result;
