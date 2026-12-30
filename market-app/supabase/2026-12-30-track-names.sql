-- 30 Dec 2026: count the newer pages. The app has been sending these names, but track() only keeps names on its list, so
-- Decks, Trades, Find traders, Verified trades, Consignment, Profit & loss, the weekly report, photo scanning and the
-- deals board never reached Owner stats. This is the list from 2026-12-15-lock-tracking.sql plus those names, so it's fine
-- whether or not that file was run. Only the daily count per person is kept, as before. Safe to run more than once.
-- tests-web/unit/track.test.mjs fails when the app sends a name that isn't on the newest list.
create or replace function public.track(what text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return; end if;
  if what not in ('open','search','card_add','scan_add','alert_set','import','export','trade','deck','sets','sales','watchlist','rewards','shop','share','meta','promos','binders','movers','poster','restocks',
                  'buy_tcg','buy_ebay','store','listing','store_ask','store_pay','pro','pro_start','trade_qr','trade_list',
                  'pick_open','pick_locked','suggest_open','suggest_locked','signals_seen','signals_locked',
                  'decks','topdeck','deck_view','trades','traders','verified','consign','report','pnl',
                  'ebay_row','binderscan','scan_photo','scan_photo_read','pick','pick_ourprice','solid_open','board_locked','board_rejected',
                  'board_banned','pick_approved','pick_rejected','pick_banned','pick_approved_suggest','pick_rejected_suggest','sponsors','help') then return; end if;
  insert into public.usage (user_id, name, day) values (uid, what, public._mel_today())
  on conflict (user_id, name, day) do update set n = least(public.usage.n + 1, 500);
end $$;
revoke all on function public.track(text) from public, anon;
grant execute on function public.track(text) to authenticated;
