-- Takes 2027-01-02b-restock-sync.sql back: the two functions as they were (2026-11-27 and 2026-11-29). No posts are removed.
-- The bot notices by itself that the sold-out updates are gone and carries on posting.
drop function if exists public.bot_sync_restocks(text, jsonb, jsonb);
create or replace function public.bot_post_restock(token text, rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare want text := (select value from public.app_keys where name = 'bot_feed_sha'); r jsonb; n integer := 0; added integer;
begin
  if want is null or token is null or encode(sha256(convert_to(token, 'UTF8')), 'hex') <> want then raise exception 'Not allowed'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 50 then raise exception 'Send up to 50 at a time'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    insert into public.restock_posts (source, k, title, kind, price, store, suburb, state, url, ext_id, expires_at)
    values ('bot', public._nz(r->>'k'), left(r->>'title', 120), coalesce(r->>'kind', 'other'), public._nz(r->>'price')::numeric,
            left(r->>'store', 80), public._nz(r->>'suburb'), coalesce(r->>'state', 'ONLINE'), r->>'url', r->>'ext_id', now() + interval '12 hours')
    on conflict (ext_id) do nothing;
    get diagnostics added = row_count;
    n := n + added;
  end loop;
  return n;
end $$;
create or replace function public.restock_feed(st text default null, lim integer default 60) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', p.id, 'source', p.source, 'k', p.k, 'title', p.title, 'kind', p.kind, 'price', p.price,
      'store', p.store, 'chain', p.chain, 'suburb', p.suburb, 'state', p.state, 'url', p.url, 'photo', p.photo, 'note', p.note,
      'created_at', p.created_at, 'expires_at', p.expires_at,
      'still', (select count(*) from public.restock_votes v where v.post_id = p.id and v.still),
      'gone', (select count(*) from public.restock_votes v where v.post_id = p.id and not v.still),
      'mine', p.user_id is not null and p.user_id = auth.uid(),
      'my_vote', (select v.still from public.restock_votes v where v.post_id = p.id and v.user_id = auth.uid()),
      'poster_bounty', case when p.user_id is null then null else public._bounty(p.user_id) end
    ) x
    from public.restock_posts p
    where not p.hidden and p.gone_at is null and p.expires_at > now()
      and (st is null or p.state = st or p.state = 'ONLINE')
      and (p.source = 'sighting' or p.created_at <= now() - interval '10 minutes' or public._has_pro(auth.uid()))
    order by p.created_at desc
    limit least(greatest(coalesce(lim, 60), 1), 200)
  ) q
$$;
alter table public.restock_posts drop column if exists checked_at;
notify pgrst, 'reload schema';
select 'Restock board update: undone' as result;
