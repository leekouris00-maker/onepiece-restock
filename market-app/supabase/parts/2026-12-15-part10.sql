-- ---------- Part 10 of 10: trade lists show the owner’s treasure chest (points spent) ----------
do $$ begin
  if to_regprocedure('public._get_trade_list_v2(text)') is null then
    alter function public.get_trade_list(text) rename to _get_trade_list_v2;
  end if;
end $$;
create or replace function public.get_trade_list(lid text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := public._get_trade_list_v2(lid); u uuid;
begin
  if r is null or r -> 'poster' is null then return r; end if;
  select user_id into u from public.trade_lists where id = lid;
  return jsonb_set(r, '{poster,spent}', to_jsonb(public._spent(u)));
end $$;
revoke all on function public._get_trade_list_v2(text) from public, anon, authenticated;
revoke all on function public.get_trade_list(text) from public;
grant execute on function public.get_trade_list(text) to anon, authenticated;
