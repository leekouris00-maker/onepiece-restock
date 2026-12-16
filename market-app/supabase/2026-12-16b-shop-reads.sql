-- Shop prices for decks (16 Dec 2026): "the cards in this deck can be found here".
-- The restock watcher on the PC sends what each singles shop has in stock (one row per shop); a GitHub job turns
-- that into shop_prices.json for the app. Nobody reads this table from the app. Safe to run again.

create table if not exists public.shop_reads (
  shop text primary key,
  base text not null,
  read_at bigint not null,            -- when the watcher read the shop (unix time)
  items jsonb not null,               -- [[handle, title, price, variant], ...] in stock at that reading
  updated_at timestamptz not null default now()
);
alter table public.shop_reads enable row level security;
revoke all on public.shop_reads from anon, authenticated;
grant all on public.shop_reads to service_role;

-- The watcher sends with its own feed key (the Restocks feed's: app_keys 'bot_feed_sha'), not the master key.
create or replace function public.bot_put_shop_prices(p_token text, p_shop text, p_base text, p_read_at bigint, p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare want text := (select value from public.app_keys where name = 'bot_feed_sha'); now_s bigint := extract(epoch from now())::bigint;
begin
  if want is null or p_token is null or encode(sha256(convert_to(p_token, 'UTF8')), 'hex') <> want then raise exception 'Not allowed'; end if;
  if p_shop is null or length(p_shop) not between 1 and 60 or p_base is null or p_base !~ '^https://[a-z0-9.-]{4,80}$' then raise exception 'Bad shop'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 12000 then raise exception 'Send up to 12000 cards'; end if;
  if p_read_at is null or p_read_at > now_s + 600 or p_read_at < now_s - 14 * 86400 then raise exception 'Bad reading time'; end if;
  if not exists (select 1 from public.shop_reads s where s.shop = p_shop) and (select count(*) from public.shop_reads) >= 12 then
    raise exception 'Too many shops';
  end if;
  insert into public.shop_reads as s (shop, base, read_at, items, updated_at)
  values (p_shop, p_base, p_read_at, p_items, now())
  on conflict (shop) do update set base = excluded.base, read_at = excluded.read_at, items = excluded.items, updated_at = now()
  where excluded.read_at >= s.read_at;      -- an older reading never replaces a newer one
  return jsonb_array_length(p_items);
end $$;
revoke all on function public.bot_put_shop_prices(text, text, text, bigint, jsonb) from public;
grant execute on function public.bot_put_shop_prices(text, text, text, bigint, jsonb) to anon, authenticated, service_role;
