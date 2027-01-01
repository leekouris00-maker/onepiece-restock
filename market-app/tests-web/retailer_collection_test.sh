#!/bin/sh
# Runs the 2 Jan 2027 migration, its checks and its rollback on a throwaway Postgres: PGBIN=/usr/lib/postgresql/16/bin sh retailer_collection_test.sh
set -e
cd "$(dirname "$0")/../supabase"
Q="psql -X -q -v ON_ERROR_STOP=1 ${DB:-shops_test}"
$Q <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create table public.app_keys (name text primary key, value text);
insert into public.app_keys values ('bot_feed_sha', encode(sha256(convert_to('good-key', 'UTF8')), 'hex'));
create function public._me_owner() returns boolean language sql stable security definer as $$ select current_setting('test.uid', true) = '00000000-0000-0000-0000-00000000000a' $$;
SQL
$Q -f 2026-12-16b-shop-reads.sql
$Q -f ../tests-web/shop_reads_test.sql
$Q -f 2027-01-02-retailer-collection.sql
$Q -f 2027-01-02-retailer-collection.sql
$Q -f ../tests-web/retailer_collection_test.sql
BEFORE=$($Q -At -c "select count(*) from public.shop_reads")
$Q -f 2027-01-02-retailer-collection-rollback.sql
[ "$($Q -At -c "select count(*) from public.shop_reads")" = "$BEFORE" ] && echo "ROLLBACK OK: $BEFORE shop readings kept"
$Q -f 2027-01-02-retailer-collection.sql && echo "APPLIES AGAIN AFTER ROLLBACK"
