-- local Postgres 16 check of supabase/2026-12-30-audit-fixes.sql (load shim.sql and the whole chain first)
begin;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1','own@x'),('00000000-0000-0000-0000-0000000000a2','test@x'),('00000000-0000-0000-0000-0000000000a3','plain@x') on conflict do nothing;
delete from public.owners; insert into public.owners (user_id) values ('00000000-0000-0000-0000-0000000000a1');
insert into public.testers (user_id) values ('00000000-0000-0000-0000-0000000000a2') on conflict do nothing;
insert into public.deal_private (id, data, listing_time) values (1, '{"pick":{"id":"p"},"board":[{"id":"b"}],"queue":[{"id":"q"}],"recorded":["r"],"suggest_queue":[]}', 5) on conflict (id) do update set data = excluded.data;
insert into public.owned (id, user_id, name) values ('x1','00000000-0000-0000-0000-0000000000a2','Mine'),('x2','00000000-0000-0000-0000-0000000000a3','Theirs');
create function pg_temp.as_user(u text) returns void language sql as $$ select set_config('request.jwt.claim.sub', u, true), set_config('request.jwt.claim.role','authenticated', true) $$;
do $$ declare j jsonb; n int; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true); j := public.deals_private();
  assert j ? 'queue' and not j ? 'recorded', 'owner sees the review list';
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',true); j := public.deals_private();
  assert j #>> '{board,0,id}' = 'b' and not j ? 'queue', 'tester sees the board, not the review list';
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',true); assert public.deals_private() is null, 'nobody else';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2',true);
do $$ begin
  assert (select count(*) from public.owned) = 1 and (select name from public.owned) = 'Mine', 'own rows only';
  update public.owned set name = 'hacked' where id = 'x2'; assert not found, 'cannot change another person''s row';
  begin insert into public.owned (id, user_id, name) values ('x3','00000000-0000-0000-0000-0000000000a3','no'); raise exception 'allowed'; exception when insufficient_privilege then null; end;
  begin perform * from public.deal_private; raise exception 'readable'; exception when insufficient_privilege then null; end;
end $$;
reset role; set local role anon;
do $$ begin
  perform public.report_error('Cannot read x of undefined for lee@example.com', 'at f (a.js:1)', '/market', 'v1', 'web');
  perform public.report_error('Cannot read x of undefined for lee@example.com', 'at f (a.js:1)', '/market', 'v1', 'web');
  begin perform public.owner_errors(); raise exception 'anon read errors'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare j jsonb; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1',true); j := public.owner_errors();
  assert jsonb_array_length(j) = 1 and (j #>> '{0,times}')::int = 2 and j #>> '{0,message}' not like '%@%', 'counted once, no email: ' || j::text;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3',true);
  begin perform public.owner_errors(); raise exception 'member read errors'; exception when raise_exception then if sqlerrm = 'member read errors' then raise; end if; end;
end $$;
set local role anon;
do $$ begin begin perform public.deals_private(); raise exception 'anon ran it'; exception when insufficient_privilege then null; end; end $$;
rollback;
\echo ALL OK
