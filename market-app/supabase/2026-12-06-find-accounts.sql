-- Find an account by part of its email (6 Dec 2026), for Earn settings › Gift Pro: "No account with that email"
-- usually means the person signed up with a slightly different address. Owner only. Needs 2026-11-29-earn.sql.
-- Safe to run more than once.
create or replace function public.owner_find_accounts(q text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s text := lower(btrim(coalesce(q, '')));
  head text;
  out jsonb;
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  -- the part before the @, so a typo in the domain (gmail.co, gmial.com) still finds them
  head := split_part(s, '@', 1);
  if length(head) < 2 then return '[]'::jsonb; end if;
  for i in 1..2 loop
    select coalesce(jsonb_agg(x), '[]'::jsonb) into out from (
      select jsonb_build_object('email', u.email, 'joined', u.created_at, 'last_in', u.last_sign_in_at,
                                'confirmed', u.email_confirmed_at is not null, 'member', coalesce(m.until > now(), false)) x
      from auth.users u left join public.members m on m.user_id = u.id
      where strpos(lower(u.email), head) > 0
      order by u.created_at desc limit 8) t;
    -- nothing: try just the first 4 letters (owenbyrne00 vs owenbyrne0, owen.byrne…)
    exit when jsonb_array_length(out) > 0 or length(head) <= 4;
    head := left(head, 4);
  end loop;
  return out;
end $$;

revoke all on function public.owner_find_accounts(text) from public, anon;
grant execute on function public.owner_find_accounts(text) to authenticated;
