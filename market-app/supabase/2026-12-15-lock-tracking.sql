-- 15 Dec 2026: count Pro locks. The app already sends these names, but track() only keeps names on its list,
-- so taps on a locked Top pick or locked Market signals were never saved. This adds them, plus 'signals_seen'
-- (a free account saw a locked signal), so taps can be compared with views. Safe to run more than once.
create or replace function public.track(what text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  if what not in ('open','search','card_add','scan_add','alert_set','import','export','trade','deck','sets','sales','watchlist','rewards','shop','share','meta','promos','binders','movers','poster','restocks',
                  'buy_tcg','buy_ebay','store','listing','store_ask','store_pay','pro','pro_start','trade_qr','trade_list',
                  'pick_open','pick_locked','suggest_open','suggest_locked','signals_seen','signals_locked') then return; end if;
  insert into public.usage (user_id, name, day) values (uid, what, public._mel_today())
  on conflict (user_id, name, day) do update set n = least(public.usage.n + 1, 500);
end $$;
revoke all on function public.track(text) from public, anon;
grant execute on function public.track(text) to authenticated;
