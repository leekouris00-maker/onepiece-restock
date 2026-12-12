-- OneMate: most watched and most wanted cards, for Our top pick's extra picks (12 Dec 2026).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again. Needs watchlist.sql and 2026-11-24b.sql.
--
-- Counts only, across everyone: never who. A card shows up only when at least 2 people watch or want it, so no one's
-- own watchlist can be worked out from it. "Wanted" = people with a buy alert on the card: "tell me if it drops to A$X"
-- (below) or an eBay deal alert (deal_below). The typical price they want it at is the median of those prices
-- (shown only when 3 or more people have set one).

create or replace function public.card_interest() returns jsonb
language sql stable security definer set search_path = '' as $$
  with w as (
    select card, count(*) as n from public.watchlist group by card having count(*) >= 2
  ), b as (
    select card, count(*) as n,
           case when count(*) >= 3 then percentile_cont(0.5) within group (order by coalesce(below, deal_below)) end as at
    from public.watchlist where below is not null or deal_below is not null
    group by card having count(*) >= 2
  )
  select jsonb_build_object(
    'watched', coalesce((select jsonb_agg(jsonb_build_object('card', card, 'n', n) order by n desc, card) from (select * from w order by n desc, card limit 25) x), '[]'::jsonb),
    'wanted', coalesce((select jsonb_agg(jsonb_build_object('card', card, 'n', n, 'at', round(at::numeric, 2)) order by n desc, card) from (select * from b order by n desc, card limit 25) y), '[]'::jsonb),
    'at', now())
$$;
revoke all on function public.card_interest() from public;
grant execute on function public.card_interest() to anon, authenticated;
