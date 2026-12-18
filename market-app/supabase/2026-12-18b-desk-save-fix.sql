-- OneMate: Trade desk > Setup wouldn't save ("UPDATE requires a WHERE clause") (18 Dec 2026).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Supabase refuses an UPDATE that has no WHERE. The setup table has one row, so the save now names it.
-- (2026-12-18-verified-consign.sql has the same fix, for anyone running it fresh.)

-- cfg: any of { open, address, pay_link, post_fee }
create or replace function public.owner_set_desk(cfg jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  if cfg ? 'pay_link' and nullif(btrim(cfg->>'pay_link'), '') is not null and (cfg->>'pay_link') !~ '^https://' then raise exception 'Paste a link starting with https://'; end if;
  if cfg ? 'post_fee' and ((cfg->>'post_fee')::numeric < 0 or (cfg->>'post_fee')::numeric > 100) then raise exception 'Postage between A$0 and A$100'; end if;
  update public.desk_config set
    open = case when cfg ? 'open' then (cfg->>'open')::boolean else open end,
    address = case when cfg ? 'address' then nullif(left(btrim(cfg->>'address'), 300), '') else address end,
    pay_link = case when cfg ? 'pay_link' then nullif(btrim(cfg->>'pay_link'), '') else pay_link end,
    post_fee = case when cfg ? 'post_fee' then round((cfg->>'post_fee')::numeric, 2) else post_fee end,
    updated_at = now()
  where id = true;
end $$;
revoke all on function public.owner_set_desk(jsonb) from public, anon;
grant execute on function public.owner_set_desk(jsonb) to authenticated;
