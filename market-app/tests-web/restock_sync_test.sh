#!/bin/sh
# 2 Jan 2027: the restock board update, its checks and its rollback on a throwaway Postgres. DB=name sh restock_sync_test.sh
set -e
cd "$(dirname "$0")/../supabase"
Q="psql -X -q -v ON_ERROR_STOP=1 ${DB:-restock_test}"
$Q <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth; create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
create table public.app_keys (name text primary key, value text);
insert into public.app_keys values ('bot_feed_sha', encode(sha256(convert_to('good-key', 'UTF8')), 'hex'));
create function public._has_pro(u uuid) returns boolean language sql stable as $$ select current_setting('test.pro', true) = 'yes' $$;
create function public._bounty(u uuid) returns numeric language sql stable as $$ select 0::numeric $$;
create function public._nz(t text) returns text language sql immutable as $$ select nullif(btrim(t), '') $$;
create table public.restock_votes (post_id uuid, user_id uuid, still boolean);
SQL
# the posts table as the live database has it
sed -n '/^create table if not exists public.restock_posts/,/^);/p' 2026-11-27-restocks.sql | $Q
sed '1,3d' 2027-01-02b-restock-sync-rollback.sql | $Q        # the functions as they are before the update
$Q -f 2027-01-02b-restock-sync.sql
$Q -f 2027-01-02b-restock-sync.sql
$Q -f ../tests-web/restock_sync_test.sql
N=$($Q -At -c "select count(*) from public.restock_posts")
$Q -f 2027-01-02b-restock-sync-rollback.sql
[ "$($Q -At -c "select count(*) from public.restock_posts")" = "$N" ] && echo "ROLLBACK OK: $N posts kept"
$Q -At -c "set role anon; select public.bot_post_restock('good-key', '[{\"title\":\"After rollback\",\"store\":\"Shop\",\"url\":\"https://x.example/r\",\"ext_id\":\"r\",\"note\":\"x\"}]')" | grep -qx 1 && echo "THE BOT STILL POSTS AFTER ROLLBACK"
$Q -f 2027-01-02b-restock-sync.sql && echo "APPLIES AGAIN"
