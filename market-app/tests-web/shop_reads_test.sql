-- Local Postgres 16 check of supabase/2026-12-16b-shop-reads.sql. Load shim.sql, then (for app_keys)
-- 2026-11-24.sql or the two lines below, then the file itself, then this.
\set ON_ERROR_STOP on
insert into public.app_keys (name, value) values ('bot_feed_sha', encode(sha256(convert_to('good-key', 'UTF8')), 'hex'))
  on conflict (name) do update set value = excluded.value;
do $$
declare n integer; t bigint := extract(epoch from now())::bigint;
begin
  -- the right key: saved
  n := public.bot_put_shop_prices('good-key', 'Elemental Arcade', 'https://elementalarcade.com.au', t - 60, '[["nami-op01016","Nami - OP01-016",2.5,111],["zoro","Zoro - OP01-025",9,112]]'::jsonb);
  assert n = 2, 'returns how many cards';
  assert (select jsonb_array_length(items) from public.shop_reads where shop = 'Elemental Arcade') = 2, 'saved';
  -- a newer reading replaces it, an older one doesn't
  perform public.bot_put_shop_prices('good-key', 'Elemental Arcade', 'https://elementalarcade.com.au', t - 30, '[["nami-op01016","Nami - OP01-016",2.0,111]]'::jsonb);
  assert (select jsonb_array_length(items) from public.shop_reads where shop = 'Elemental Arcade') = 1, 'newer replaces';
  perform public.bot_put_shop_prices('good-key', 'Elemental Arcade', 'https://elementalarcade.com.au', t - 3600, '[]'::jsonb);
  assert (select read_at from public.shop_reads where shop = 'Elemental Arcade') = t - 30, 'older ignored';
  -- refused: wrong key, no key, bad shop address, not a list, a reading from the future or weeks ago
  begin perform public.bot_put_shop_prices('bad-key', 'X', 'https://x.example', t, '[]'::jsonb); raise exception 'FAIL wrong key'; exception when others then if sqlerrm not like 'Not allowed%' then raise; end if; end;
  begin perform public.bot_put_shop_prices(null, 'X', 'https://x.example', t, '[]'::jsonb); raise exception 'FAIL no key'; exception when others then if sqlerrm not like 'Not allowed%' then raise; end if; end;
  begin perform public.bot_put_shop_prices('good-key', 'X', 'http://x.example', t, '[]'::jsonb); raise exception 'FAIL http'; exception when others then if sqlerrm not like 'Bad shop%' then raise; end if; end;
  begin perform public.bot_put_shop_prices('good-key', 'X', 'https://x.example/path?x=1', t, '[]'::jsonb); raise exception 'FAIL path'; exception when others then if sqlerrm not like 'Bad shop%' then raise; end if; end;
  begin perform public.bot_put_shop_prices('good-key', 'X', 'https://x.example', t, '{"a":1}'::jsonb); raise exception 'FAIL object'; exception when others then if sqlerrm not like 'Send up to%' then raise; end if; end;
  begin perform public.bot_put_shop_prices('good-key', 'X', 'https://x.example', t + 86400, '[]'::jsonb); raise exception 'FAIL future'; exception when others then if sqlerrm not like 'Bad reading time%' then raise; end if; end;
  begin perform public.bot_put_shop_prices('good-key', 'X', 'https://x.example', t - 30 * 86400, '[]'::jsonb); raise exception 'FAIL old'; exception when others then if sqlerrm not like 'Bad reading time%' then raise; end if; end;
  assert (select count(*) from public.shop_reads) = 1, 'nothing else saved';
  -- at most 12 shops
  for i in 2..12 loop perform public.bot_put_shop_prices('good-key', 'Shop ' || i, 'https://s' || i || '.example', t, '[]'::jsonb); end loop;
  begin perform public.bot_put_shop_prices('good-key', 'Shop 13', 'https://s13.example', t, '[]'::jsonb); raise exception 'FAIL 13th'; exception when others then if sqlerrm not like 'Too many shops%' then raise; end if; end;
  perform public.bot_put_shop_prices('good-key', 'Shop 5', 'https://s5.example', t, '[["a","A - OP01-001",1,1]]'::jsonb);   -- a shop already there still updates
end $$;
-- members and visitors can't read or write the table itself
set role anon;
do $$ begin perform 1 from public.shop_reads; raise exception 'FAIL anon read'; exception when insufficient_privilege then null; end $$;
do $$ begin insert into public.shop_reads values ('x', 'https://x.example', 1, '[]'); raise exception 'FAIL anon write'; exception when insufficient_privilege then null; end $$;
reset role;
set role authenticated;
do $$ begin perform 1 from public.shop_reads; raise exception 'FAIL member read'; exception when insufficient_privilege then null; end $$;
reset role;
select 'ALL OK' as shop_reads;
