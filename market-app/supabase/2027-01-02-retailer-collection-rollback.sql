-- Undo 2027-01-02-retailer-collection.sql. The bot carries on by itself (each copy then keeps only its own cooldowns).
-- Shop readings (shop_reads) are kept. The limit of 12 shops comes back only if 2026-12-16b-shop-reads.sql is run again.
drop function if exists public.owner_retailer_health();
drop function if exists public.bot_retailer_sync(text, text, jsonb);
drop function if exists public.bot_retailer_lease(text, text, text, integer);
drop function if exists public._bot_key_ok(text);
drop table if exists public.retailer_leases;
drop table if exists public.retailer_health;
drop table if exists public.retailer_state;
