-- run by restock_sync_test.sh
do $$
declare r jsonb; n integer; t timestamptz;
begin
  perform set_config('test.pro', 'yes', false);
  set local role anon;
  begin perform public.bot_sync_restocks('bad', '[]', '[]'); raise exception 'a wrong key got in'; exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;
  begin perform public.bot_sync_restocks(null, '[]', '[]'); raise exception 'no key got in'; exception when others then if sqlerrm <> 'Not allowed' then raise; end if; end;
  begin perform public.bot_sync_restocks('good-key', null, '[]'); raise exception 'null list taken'; exception when others then if sqlerrm not like 'Send up to%' then raise; end if; end;
  n := public.bot_post_restock('good-key', '[
    {"title":"OP-18 Booster Box","kind":"box","price":"359.95","store":"Shop A","url":"https://a.example/1","ext_id":"a1","note":""},
    {"title":"EB-06 Booster Box","kind":"box","price":"399.99","store":"Shop B","url":"https://b.example/1","ext_id":"b1","note":"Pre-order"}]');
  assert n = 2, 'two posts';
  assert public.bot_post_restock('good-key', '[{"title":"OP-18 Booster Box","price":"1","store":"Shop A","url":"https://a.example/1","ext_id":"a1"}]') = 0, 'a live post is not touched';
  r := public.restock_feed();
  assert jsonb_array_length(r) = 2 and (r->0->>'checked_at') is not null, 'the feed carries checked_at';
  assert exists (select 1 from jsonb_array_elements(r) x where x->>'note' = 'Pre-order'), 'pre-order kept';
  reset role;
  insert into public.restock_posts (source, title, store, state, url, expires_at) values ('sighting', 'OP-18 on the shelf', 'Kmart', 'VIC', 'https://a.example/1', now() + interval '12 hours');
  update public.restock_posts set created_at = now() - interval '5 hours', checked_at = now() - interval '3 hours', expires_at = now() + interval '1 hour' where source = 'bot';
  set local role anon;
  n := public.bot_sync_restocks('good-key', '["https://a.example/1","https://nobody.example"]', '["https://b.example/1"]');
  assert n = 2, 'one still there, one gone';
  reset role;
  select expires_at into t from public.restock_posts where ext_id = 'a1';
  assert t > now() + interval '3 hours 50 minutes', 'still there: stays up';
  assert (select gone_at is not null from public.restock_posts where ext_id = 'b1'), 'sold out: down';
  assert (select gone_at is null and checked_at is null from public.restock_posts where source = 'sighting'), 'a person''s sighting is never touched';
  update public.restock_posts set created_at = now() - interval '47 hours' where ext_id = 'a1';
  perform public.bot_sync_restocks('good-key', '["https://a.example/1"]', '[]');
  select expires_at into t from public.restock_posts where ext_id = 'a1';
  assert t <= now() + interval '1 hour', 'two days at most';
  assert public.bot_post_restock('good-key', '[{"title":"EB-06 Booster Box","price":"389","store":"Shop B","url":"https://b.example/1","ext_id":"b1"}]') = 1, 'back the same day';
  assert (select gone_at is null and price = 389 and created_at > now() - interval '1 minute' from public.restock_posts where ext_id = 'b1'), 'shown as new';
  perform set_config('test.pro', 'no', false);
  assert jsonb_array_length(public.restock_feed()) = 2, 'not Pro: the watcher''s new post waits 10 minutes, as before';
end $$;
select 'RESTOCK BOARD SQL OK' as result;
