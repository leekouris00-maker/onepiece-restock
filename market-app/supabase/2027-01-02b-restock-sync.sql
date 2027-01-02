-- OneMate: the Restocks board says what is in stock now (2 Jan 2027). Needs 2026-11-27-restocks.sql and 2026-11-29-earn.sql.
-- Safe to run twice. Undo: 2027-01-02b-restock-sync-rollback.sql.
--   * the bot says which posts are still in stock and which have sold out (bot_sync_restocks), so a sold-out product
--     comes off the board and the rest say when they were last checked
--   * the bot posts stay up 4 hours after the last check, and 2 days at most (was: 12 hours, whatever happened)
--   * "Pre-order" is kept with a post; a product that sold out and comes back the same day is shown again
-- Nothing is deleted. Sightings and shop posts work as before.
alter table public.restock_posts add column if not exists checked_at timestamptz;

create or replace function public.bot_post_restock(token text, rows jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare want text := (select value from public.app_keys where name = 'bot_feed_sha'); r jsonb; n integer := 0; added integer;
begin
  if want is null or token is null or encode(sha256(convert_to(token, 'UTF8')), 'hex') <> want then raise exception 'Not allowed'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 50 then raise exception 'Send up to 50 at a time'; end if;
  for r in select * from jsonb_array_elements(rows) loop
    insert into public.restock_posts as p (source, k, title, kind, price, store, suburb, state, url, note, ext_id, expires_at, checked_at)
    values ('bot', public._nz(r->>'k'), left(r->>'title', 120), coalesce(r->>'kind', 'other'), public._nz(r->>'price')::numeric,
            left(r->>'store', 80), public._nz(r->>'suburb'), coalesce(r->>'state', 'ONLINE'), r->>'url', left(public._nz(r->>'note'), 200),
            r->>'ext_id', now() + interval '4 hours', now())
    on conflict (ext_id) do update set gone_at = null, created_at = now(), checked_at = now(), expires_at = now() + interval '4 hours',
      price = excluded.price, note = excluded.note
      where p.source = 'bot' and p.gone_at is not null;
    get diagnostics added = row_count;
    n := n + added;
  end loop;
  return n;
end $$;

create or replace function public.bot_sync_restocks(token text, seen jsonb, gone jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare want text := (select value from public.app_keys where name = 'bot_feed_sha'); a integer; b integer;
begin
  if want is null or token is null or encode(sha256(convert_to(token, 'UTF8')), 'hex') <> want then raise exception 'Not allowed'; end if;
  if jsonb_typeof(seen) is distinct from 'array' or jsonb_typeof(gone) is distinct from 'array'
     or jsonb_array_length(seen) > 200 or jsonb_array_length(gone) > 200 then raise exception 'Send up to 200 at a time'; end if;
  update public.restock_posts p set gone_at = now(), checked_at = now()
    where p.source = 'bot' and p.gone_at is null and p.expires_at > now() and p.url in (select jsonb_array_elements_text(gone));
  get diagnostics a = row_count;
  update public.restock_posts p set checked_at = now(), expires_at = least(now() + interval '4 hours', p.created_at + interval '48 hours')
    where p.source = 'bot' and p.gone_at is null and p.expires_at > now() and p.created_at > now() - interval '48 hours'
      and p.url in (select jsonb_array_elements_text(seen));
  get diagnostics b = row_count;
  return a + b;
end $$;

create or replace function public.restock_feed(st text default null, lim integer default 60) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'created_at' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', p.id, 'source', p.source, 'k', p.k, 'title', p.title, 'kind', p.kind, 'price', p.price,
      'store', p.store, 'chain', p.chain, 'suburb', p.suburb, 'state', p.state, 'url', p.url, 'photo', p.photo, 'note', p.note,
      'created_at', p.created_at, 'expires_at', p.expires_at, 'checked_at', p.checked_at,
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

revoke all on function public.bot_post_restock(text, jsonb) from public;
revoke all on function public.bot_sync_restocks(text, jsonb, jsonb) from public;
grant execute on function public.bot_post_restock(text, jsonb) to anon, authenticated;
grant execute on function public.bot_sync_restocks(text, jsonb, jsonb) to anon, authenticated;
revoke all on function public.restock_feed(text, integer) from public;
grant execute on function public.restock_feed(text, integer) to anon, authenticated;
notify pgrst, 'reload schema';
select 'Restock board update: done' as result;
