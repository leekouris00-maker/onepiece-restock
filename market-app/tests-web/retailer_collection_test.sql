-- Local Postgres 16 check of supabase/2027-01-02-retailer-collection.sql. Needs app_keys, _me_owner() (see the shim in
-- retailer_collection_test.sh) and 2026-12-16b-shop-reads.sql first, then the file itself (twice: it must be safe to repeat).
\set ON_ERROR_STOP on
do $$
declare j jsonb; t double precision := extract(epoch from now()); n integer;
begin
  -- wrong or missing key, bad worker, not a list
  begin perform public.bot_retailer_sync('bad', 'pc', '[]'); raise exception 'FAIL key'; exception when others then if sqlerrm not like 'Not allowed%' then raise; end if; end;
  begin perform public.bot_retailer_sync(null, 'pc', '[]'); raise exception 'FAIL null key'; exception when others then if sqlerrm not like 'Not allowed%' then raise; end if; end;
  begin perform public.bot_retailer_sync('good-key', 'PC; drop', '[]'); raise exception 'FAIL worker'; exception when others then if sqlerrm not like 'Bad worker%' then raise; end if; end;
  begin perform public.bot_retailer_sync('good-key', 'pc', '{}'); raise exception 'FAIL object'; exception when others then if sqlerrm not like 'Bad rows%' then raise; end if; end;

  -- the PC is told to wait two hours; the cloud hears about it
  perform public.bot_retailer_sync('good-key', 'pc', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', t + 7200, 'why', 'rate_limited', 'set_at', t, 'health', '{"requests":5,"scan":{"complete":100,"n":9}}'::jsonb)));
  j := public.bot_retailer_sync('good-key', 'cloud', '[]');
  assert (j -> 0 ->> 'cooldown')::double precision = t + 7200, 'the cloud sees it';
  assert j -> 0 #>> '{health,scan,n}' = '9', 'and the last complete list';
  -- a shorter one never shortens it, a longer one extends it
  j := public.bot_retailer_sync('good-key', 'cloud', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', t + 60, 'set_at', t + 1)));
  assert (j -> 0 ->> 'cooldown')::double precision = t + 7200, 'never shortened';
  j := public.bot_retailer_sync('good-key', 'cloud', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', t + 9000, 'why', 'challenge', 'set_at', t + 2)));
  assert (j -> 0 ->> 'cooldown')::double precision = t + 9000 and j -> 0 ->> 'why' = 'challenge', 'extended';
  -- a person clears it: the old one can't come back, a new refusal still counts
  j := public.bot_retailer_sync('good-key', 'pc', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', 0, 'cleared', t + 3)));
  assert (j -> 0 ->> 'cooldown')::double precision = 0, 'cleared';
  j := public.bot_retailer_sync('good-key', 'cloud', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', t + 9000, 'set_at', t + 2)));
  assert (j -> 0 ->> 'cooldown')::double precision = 0, 'stays cleared';
  j := public.bot_retailer_sync('good-key', 'cloud', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', t + 500, 'set_at', t + 4)));
  assert (j -> 0 ->> 'cooldown')::double precision = t + 500, 'a new one counts';
  -- cleared and refused again before the next sync: the new one is kept, and survives the one after
  perform public.bot_retailer_sync('good-key', 'cloud', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', t + 90000, 'set_at', t + 5)));
  perform public.bot_retailer_sync('good-key', 'pc', jsonb_build_array(jsonb_build_object('host', 'a.com.au', 'cooldown', t + 700, 'set_at', t + 9, 'cleared', t + 8)));
  j := public.bot_retailer_sync('good-key', 'pc', '[{"host":"a.com.au"}]');
  assert (j -> 0 ->> 'cooldown')::double precision = t + 700, 'a new refusal after clearing survives';
  -- suspended on one copy is suspended on both, until lifted
  j := public.bot_retailer_sync('good-key', 'pc', jsonb_build_array(jsonb_build_object('host', 'b.com.au', 'suspended', t, 'suspended_why', 'HTTP 403')));
  assert (public.bot_retailer_sync('good-key', 'cloud', '[{"host":"b.com.au"}]') -> 1 ->> 'suspended')::double precision > 0, 'suspended everywhere';
  j := public.bot_retailer_sync('good-key', 'cloud', jsonb_build_array(jsonb_build_object('host', 'b.com.au', 'cleared', t + 5)));
  assert (j -> 1 ->> 'suspended')::double precision = 0, 'lifted';
  -- nonsense addresses are skipped
  perform public.bot_retailer_sync('good-key', 'pc', '[{"host":"<script>"},{"host":null},{"x":1}]');
  assert (select count(*) from public.retailer_state) = 2, 'only real addresses';

  -- one reader at a time
  assert public.bot_retailer_lease('good-key', 'pc', 'catalogue:a', 600), 'pc reads';
  assert not public.bot_retailer_lease('good-key', 'cloud', 'catalogue:a', 600), 'cloud waits';
  assert public.bot_retailer_lease('good-key', 'pc', 'catalogue:a', 600), 'pc may go on';
  perform public.bot_retailer_lease('good-key', 'cloud', 'catalogue:a', 0);
  assert not public.bot_retailer_lease('good-key', 'cloud', 'catalogue:a', 600), 'only the reader can finish it';
  perform public.bot_retailer_lease('good-key', 'pc', 'catalogue:a', 0);
  assert public.bot_retailer_lease('good-key', 'cloud', 'catalogue:a', 600), 'free again';
  update public.retailer_leases set until_at = now() - interval '1 second';
  assert public.bot_retailer_lease('good-key', 'pc', 'catalogue:a', 600), 'a reader that died';

  -- more than 12 shops, and the rest of that function as before
  for i in 1..40 loop perform public.bot_put_shop_prices('good-key', 'Shop ' || i, 'https://s' || i || '.example', t::bigint, '[["a","A - OP01-001",1,1]]'::jsonb); end loop;
  assert (select count(*) from public.shop_reads where shop like 'Shop %') = 40, '40 shops';
  perform public.bot_put_shop_prices('good-key', 'Shop 1', 'https://s1.example', t::bigint, '[["a","A - OP01-001",1,1]]'::jsonb);
  assert (select count(*) from public.shop_reads where shop = 'Shop 1') = 1, 'sending twice changes nothing';
  perform public.bot_put_shop_prices('good-key', 'Shop 1', 'https://s1.example', t::bigint - 500, '[]'::jsonb);
  assert (select jsonb_array_length(items) from public.shop_reads where shop = 'Shop 1') = 1, 'older never replaces newer';
  begin perform public.bot_put_shop_prices('bad', 'X', 'https://x.example', t::bigint, '[]'); raise exception 'FAIL key 2'; exception when others then if sqlerrm not like 'Not allowed%' then raise; end if; end;
end $$;
-- nobody reads any of it from the app, and only the owner gets the report
set role anon;
do $$ declare x text; begin
  foreach x in array array['retailer_state', 'retailer_health', 'retailer_leases'] loop
    begin execute 'select 1 from public.' || x; raise exception 'FAIL anon reads %', x; exception when insufficient_privilege then null; end;
  end loop;
  begin perform public.owner_retailer_health(); raise exception 'FAIL anon report'; exception when insufficient_privilege then null; end;
  begin perform public._bot_key_ok('good-key'); raise exception 'FAIL anon key check'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
do $$ begin
  begin perform 1 from public.retailer_health; raise exception 'FAIL member reads'; exception when insufficient_privilege then null; end;
  begin perform public.owner_retailer_health(); raise exception 'FAIL member report'; exception when others then if sqlerrm not like 'Only the owner%' then raise; end if; end;
  perform set_config('test.uid', '00000000-0000-0000-0000-00000000000a', false);
  assert jsonb_array_length(public.owner_retailer_health()) = 2, 'the owner sees it';
end $$;
reset role;
select 'ALL OK' as retailer_collection;
