-- ---------- Part 7 of 7: trade lists show the owner’s wanted poster (bounty, card, looks) ----------
do $$ begin
  if to_regprocedure('public._get_trade_list_v1(text)') is null then
    alter function public.get_trade_list(text) rename to _get_trade_list_v1;
  end if;
end $$;
create or replace function public.get_trade_list(lid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public._get_trade_list_v1(lid); u uuid; p record;
begin
  if r is null then return null; end if;
  select user_id into u from public.trade_lists where id = lid;
  select * into p from public.poster_prefs where user_id = u;
  return r || jsonb_build_object('poster', jsonb_build_object(
    'bounty', public._bounty(u), 'frame', p.frame, 'style', coalesce(p.style, '{}'::jsonb),
    'card', (select jsonb_build_object('card', o.card, 'name', o.name, 'num', o.num)
               from public.owned o where o.user_id = u and o.id = p.item and o.status = 'owned'),
    'unlocks', coalesce((select jsonb_agg(x.id) from public.unlocks x where x.user_id = u
      and (x.id like 'bonus_%' or exists (select 1 from public.shop_items s where s.id = x.id and s.tier is not null))), '[]'::jsonb)));
end $$;
revoke all on function public._get_trade_list_v1(text) from public, anon, authenticated;
revoke all on function public.get_trade_list(text) from public;
grant execute on function public.get_trade_list(text) to anon, authenticated;
