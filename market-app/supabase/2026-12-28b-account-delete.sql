-- OneMate: deleting an account no longer wipes trades and consignments we're still handling (28 Dec 2026).
-- Paste into Supabase > SQL Editor > New query, then Run. Safe to run again.
-- Needs 2026-12-28-desk-gaps.sql. If that file or the 18 Dec one is ever run again, run this one after it.
--
-- Anyone can still delete their account at any time. What happens to their deals:
--   nothing posted yet      the trade is cancelled (the desk shows any fee to refund); a consignment is withdrawn
--   cards on the way or here, or a sale to pay out      the record stays open, with their email so we can reach them
--   finished in the last 90 days      the record stays, with their email, in case something turns out to be wrong
-- 90 days after a deal closes, desk_forget() (run each morning by desk_prices.py) removes the email and their photos.
-- The other trader keeps their own copy of the trade throughout, under the name "Closed account".

-- ---------- the record outlives the account ----------
alter table public.verified_trades alter column a_user drop not null;
alter table public.verified_trades alter column b_user drop not null;
alter table public.consignments alter column user_id drop not null;
alter table public.verified_trades add column if not exists a_contact text;   -- set only once that account is gone
alter table public.verified_trades add column if not exists b_contact text;
alter table public.consignments add column if not exists contact text;
alter table public.verified_trades drop constraint if exists verified_trades_a_user_fkey;
alter table public.verified_trades drop constraint if exists verified_trades_b_user_fkey;
alter table public.consignments drop constraint if exists consignments_user_id_fkey;
alter table public.verified_trades add constraint verified_trades_a_user_fkey foreign key (a_user) references auth.users on delete set null;
alter table public.verified_trades add constraint verified_trades_b_user_fkey foreign key (b_user) references auth.users on delete set null;
alter table public.consignments add constraint consignments_user_id_fkey foreign key (user_id) references auth.users on delete set null;

-- runs just before a login is deleted, from the app or from the Supabase dashboard
create or replace function public._desk_leave() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v public.verified_trades; s text; st text; still boolean;
begin
  for v in select * from public.verified_trades t where old.id in (t.a_user, t.b_user) for update loop
    s := case when v.a_user = old.id then 'a' else 'b' end;
    st := case
      when v.status in ('lines', 'value', 'pay') then 'cancelled'
      when v.status = 'post' and v.a_posted_at is null and v.b_posted_at is null and v.a_here_at is null and v.b_here_at is null then 'cancelled'
      when v.status = 'problem' and v.problem_side is distinct from s then 'return'      -- it was theirs to choose
      else v.status end;
    still := v.status not in ('done', 'cancelled');
    update public.verified_trades t set status = st,
      a_user = case when s = 'a' then null else t.a_user end, b_user = case when s = 'b' then null else t.b_user end,
      a_name = case when s = 'a' then 'Closed account' else t.a_name end, b_name = case when s = 'b' then 'Closed account' else t.b_name end,
      a_contact = case when s = 'a' and (still or t.updated_at > now() - interval '90 days') then old.email else t.a_contact end,
      b_contact = case when s = 'b' and (still or t.updated_at > now() - interval '90 days') then old.email else t.b_contact end,
      note = case when not still then t.note
        when st = 'cancelled' then 'The other trader closed their account, so this trade is cancelled. If you’ve paid a fee we’ll refund it. If you’ve already posted your cards, email hello@onemate.au.'
        else 'The other trader closed their account. We still have the full record, and we’ll either finish this trade or send your cards back.' end,
      updated_at = case when still then now() else t.updated_at end
      where t.id = v.id;
    if still then perform public._desk_log('vt', v.id, 'account closed', s || case when st <> v.status then ' ' || st else '' end); end if;
  end loop;
  -- photo files the app has already removed (finished trades) don't need their rows
  delete from public.desk_photos p where p.path like old.id::text || '/%'
    and not exists (select 1 from storage.objects f where f.bucket_id = 'deskphotos' and f.name = p.path);
  perform public._desk_log('cs', c.id, 'account closed', c.status) from public.consignments c
    where c.user_id = old.id and c.status not in ('paid', 'declined', 'withdrawn', 'returned');
  update public.consignments c set user_id = null,
    contact = case when c.status not in ('paid', 'declined', 'withdrawn', 'returned') or c.updated_at > now() - interval '90 days' then old.email end,
    updated_at = case when c.status in ('paid', 'declined', 'withdrawn', 'returned') then c.updated_at else now() end,
    status = case when c.status in ('asked', 'accepted') then 'withdrawn' else c.status end
    where c.user_id = old.id;
  return old;
end $$;
revoke all on function public._desk_leave() from public, anon, authenticated;
drop trigger if exists onemate_desk_leave on auth.users;
create trigger onemate_desk_leave before delete on auth.users for each row execute function public._desk_leave();

-- 90 days after a deal closed: forget who the deleted account was. p_do = false lists the photo files to delete first
-- (only the storage service can delete those); p_do = true then clears the rest. Service key only.
create or replace function public.desk_forget(p_do boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare paths jsonb; n int := 0; m int := 0;
begin
  select coalesce(jsonb_agg(p.path), '[]'::jsonb) into paths from public.desk_photos p join public.verified_trades v on v.id = p.vid
    where v.status in ('done', 'cancelled') and v.updated_at < now() - interval '90 days'
      and ((p.side = 'a' and v.a_user is null) or (p.side = 'b' and v.b_user is null));
  if p_do then
    delete from public.desk_photos p where p.path in (select jsonb_array_elements_text(paths));
    update public.desk_events e set who = null where e.who is not null and not exists (select 1 from auth.users u where u.id = e.who)
      and (exists (select 1 from public.verified_trades v where v.id = e.ref and v.status in ('done', 'cancelled') and v.updated_at < now() - interval '90 days')
        or exists (select 1 from public.consignments c where c.id = e.ref and c.status in ('paid', 'declined', 'withdrawn', 'returned') and c.updated_at < now() - interval '90 days'));
    update public.verified_trades v set a_contact = null, b_contact = null
      where (v.a_contact is not null or v.b_contact is not null) and v.status in ('done', 'cancelled') and v.updated_at < now() - interval '90 days';
    get diagnostics n = row_count;
    update public.consignments c set contact = null, note = null
      where c.contact is not null and c.status in ('paid', 'declined', 'withdrawn', 'returned') and c.updated_at < now() - interval '90 days';
    get diagnostics m = row_count;
  end if;
  return jsonb_build_object('photos', paths, 'cleared', n + m);
end $$;
revoke all on function public.desk_forget(boolean) from public, anon, authenticated;
grant execute on function public.desk_forget(boolean) to service_role;

-- ---------- the steps that waited on someone who may be gone ----------
-- photos: the other trader keeps seeing the ones that belong to the trade
create or replace function public._desk_photo_ok(fname text, what text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    (what = 'read' and public._me_owner())
    or exists (select 1 from public.verified_trades v
        where v.id = split_part(fname, '/', 2) and auth.uid() in (v.a_user, v.b_user)
          and case what when 'read' then (split_part(fname, '/', 1) in (v.a_user::text, v.b_user::text)
                               or exists (select 1 from public.desk_photos p where p.vid = v.id and p.path = fname))
                        when 'write' then split_part(fname, '/', 1) = auth.uid()::text and v.status = 'lines'
                        when 'delete' then split_part(fname, '/', 1) = auth.uid()::text and v.status in ('lines', 'done', 'cancelled') end))
$$;

-- "My cards arrived": enough on its own when the other account is gone
create or replace function public.vt_got(vid text) returns text
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); v public.verified_trades;
begin
  select * into v from public.verified_trades where id = vid and (a_user = uid or b_user = uid);
  if v.id is null then raise exception 'Trade not found'; end if;
  if v.status <> 'sent' then raise exception 'Your cards haven’t been sent yet'; end if;
  if v.a_user = uid then update public.verified_trades set a_got_at = now(), updated_at = now() where id = vid;
  else update public.verified_trades set b_got_at = now(), updated_at = now() where id = vid; end if;
  update public.verified_trades set status = 'done' where id = vid and (a_got_at is not null or a_user is null) and (b_got_at is not null or b_user is null);
  perform public._desk_log('vt', vid, 'got');
  return (select status from public.verified_trades where id = vid);
end $$;

-- the desk: a closed account's email comes from the record
create or replace function public.owner_desk() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  return jsonb_build_object(
    'config', (select to_jsonb(c) - 'id' from public.desk_config c),
    'trades', coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object(
        'a_email', coalesce((select u.email from auth.users u where u.id = v.a_user), v.a_contact), 'b_email', coalesce((select u.email from auth.users u where u.id = v.b_user), v.b_contact),
        'apart', public._kept_apart(v.a_user, v.b_user),
        'a_banned', exists (select 1 from public.trade_bans b where b.user_id = v.a_user), 'b_banned', exists (select 1 from public.trade_bans b where b.user_id = v.b_user),
        'photos', (select coalesce(jsonb_agg(jsonb_build_object('side', p.side, 'item', p.item, 'face', p.face, 'path', p.path)), '[]'::jsonb) from public.desk_photos p where p.vid = v.id),
        'checks', (select coalesce(jsonb_agg(jsonb_build_object('side', k.side, 'item', k.item, 'name', k.name, 'result', k.result, 'note', k.note, 'at', k.at)), '[]'::jsonb) from public.desk_checks k where k.vid = v.id),
        'log', (select coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'act', e.act, 'detail', e.detail, 'side', case when e.act like 'owner:%' then 'us' when e.act = 'account closed' then left(e.detail, 1) when e.who = v.a_user then 'a' when e.who = v.b_user then 'b'
                    when v.a_user is null then 'a' when v.b_user is null then 'b' else 'us' end) order by e.at desc), '[]'::jsonb)
                  from (select * from public.desk_events e where e.kind = 'vt' and e.ref = v.id order by e.at desc limit 12) e))
        order by (v.status in ('done', 'cancelled')), v.updated_at desc)
      from public.verified_trades v where v.status not in ('done', 'cancelled') or v.updated_at > now() - interval '30 days'), '[]'::jsonb),
    'consignments', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
        'email', coalesce((select u.email from auth.users u where u.id = c.user_id), c.contact), 'member', public._desk_pro(c.user_id))
        order by (c.status in ('paid', 'declined', 'withdrawn', 'returned')), c.updated_at desc)
      from public.consignments c where c.status not in ('paid', 'declined', 'withdrawn', 'returned') or c.updated_at > now() - interval '30 days'), '[]'::jsonb));
end $$;

create or replace function public.owner_vt(vid text, act text, side text default null, val text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v public.verified_trades; n int; ca boolean; cb boolean; stopped boolean; words text; who uuid; t text := nullif(left(btrim(coalesce(val, '')), 600), '');
begin
  if not public._me_owner() then raise exception 'Only the owner can do this'; end if;
  select * into v from public.verified_trades where id = vid for update;
  if v.id is null then raise exception 'Trade not found'; end if;
  if act in ('paid', 'unpaid', 'here', 'out', 'fee', 'value', 'ban', 'unban') and (side is null or side not in ('a', 'b')) then raise exception 'Which side?'; end if;
  if act = 'paid' then
    if v.status <> 'pay' then raise exception 'Not at the paying step'; end if;
    if public._kept_apart(v.a_user, v.b_user) then raise exception 'One of them has blocked the other, or is stopped from trading. Cancel this one and refund the fee.'; end if;
    if side = 'a' then update public.verified_trades set a_paid_at = now() where id = vid; else update public.verified_trades set b_paid_at = now() where id = vid; end if;
    update public.verified_trades set status = 'post', post_by = now() + interval '5 days' where id = vid and a_paid_at is not null and b_paid_at is not null;
  elsif act = 'unpaid' then
    if v.status not in ('pay', 'post') or v.a_posted_at is not null or v.b_posted_at is not null then raise exception 'Too late to undo that'; end if;
    if side = 'a' then update public.verified_trades set a_paid_at = null, status = 'pay', post_by = null where id = vid;
    else update public.verified_trades set b_paid_at = null, status = 'pay', post_by = null where id = vid; end if;
  elsif act = 'here' then
    if v.status <> 'post' then raise exception 'Not at the posting step'; end if;
    if side = 'a' then update public.verified_trades set a_here_at = now() where id = vid; else update public.verified_trades set b_here_at = now() where id = vid; end if;
    update public.verified_trades set status = 'check' where id = vid and a_here_at is not null and b_here_at is not null;
  elsif act = 'value' then
    if v.status <> 'value' then raise exception 'Not waiting for a value'; end if;
    if t is null or t !~ '^[0-9]+(\.[0-9]{1,2})?$' then raise exception 'Enter the value in A$'; end if;
    if t::numeric > 1000 then raise exception 'Over the A$1,000 cap. Cancel the trade and tell them why.'; end if;
    if side = 'a' then update public.verified_trades set a_value = t::numeric, a_unpriced = 0 where id = vid; else update public.verified_trades set b_value = t::numeric, b_unpriced = 0 where id = vid; end if;
    if exists (select 1 from public.verified_trades x where x.id = vid and x.a_unpriced = 0 and x.b_unpriced = 0) then perform public._vt_to_pay(vid); end if;
  elsif act = 'result' then
    if v.status not in ('check', 'problem') then raise exception 'Both parcels have to be here first'; end if;
    select count(*), coalesce(bool_or(k.side = 'a' and k.result <> 'pass'), false), coalesce(bool_or(k.side = 'b' and k.result <> 'pass'), false),
           coalesce(bool_or(k.result in ('fake', 'swapped', 'unsure')), false),
           left(string_agg(k.name || ': ' || case k.result when 'condition' then 'the condition isn’t as listed' when 'fake' then 'didn’t pass our check for a genuine card'
             when 'swapped' then 'isn’t the card that was listed' else 'we couldn’t confirm it’s genuine' end || '. ' || coalesce(k.note, ''), ' ' order by k.side, k.item) filter (where k.result <> 'pass'), 600)
      into n, ca, cb, stopped, words from public.desk_checks k where k.vid = v.id;
    if stopped or (ca and cb) then
      if not stopped and n < jsonb_array_length(v.a_items) + jsonb_array_length(v.b_items) then raise exception 'Check every card first'; end if;
      update public.verified_trades set status = 'return', problem_side = case when ca and cb then 'both' when ca then 'a' else 'b' end, problem = words where id = vid;
    elsif n < jsonb_array_length(v.a_items) + jsonb_array_length(v.b_items) then raise exception 'Check every card first';
    elsif ca or cb then update public.verified_trades set status = case when (ca and v.b_user is null) or (cb and v.a_user is null) then 'return' else 'problem' end,   -- nobody left to choose: everything goes back
      problem_side = case when ca then 'a' else 'b' end, problem = words where id = vid;
    else update public.verified_trades set status = 'ship', problem_side = null, problem = null where id = vid;
    end if;
  elsif act = 'recheck' then
    if v.status not in ('return', 'problem', 'ship') or v.a_here_at is null or v.b_here_at is null or v.a_out is not null or v.b_out is not null then raise exception 'We don’t hold both parcels any more'; end if;
    update public.verified_trades set status = 'check', problem_side = null, problem = null where id = vid;
  elsif act in ('pass', 'problem') then raise exception 'Reload the page: each card’s check is saved on its own now';
  elsif act in ('ban', 'unban') then
    who := case when side = 'a' then v.a_user else v.b_user end;
    if who is null then raise exception 'That account is already closed'; end if;
    if who = auth.uid() then raise exception 'That’s your own account'; end if;
    if act = 'ban' then insert into public.trade_bans (user_id, why) values (who, left(coalesce(t, 'Verified trade ' || vid), 300)) on conflict (user_id) do nothing;
    else delete from public.trade_bans b where b.user_id = who; end if;
  elsif act = 'out' then
    if v.status not in ('ship', 'sent') then raise exception 'Not ready to send'; end if;
    if t is null or length(t) < 6 then raise exception 'Enter the tracking number'; end if;
    if side = 'a' then update public.verified_trades set a_out = left(t, 60) where id = vid; else update public.verified_trades set b_out = left(t, 60) where id = vid; end if;
    update public.verified_trades set status = 'sent' where id = vid and a_out is not null and b_out is not null;
  elsif act = 'noshow' then
    if v.status <> 'post' then raise exception 'Not at the posting step'; end if;
    update public.verified_trades set status = case when v.a_here_at is null and v.b_here_at is null and v.a_posted_at is null and v.b_posted_at is null then 'cancelled' else 'return' end,
      note = coalesce(t, 'One side didn’t post in time, so the trade is cancelled.') where id = vid;
  elsif act = 'returned' then
    if v.status <> 'return' then raise exception 'Nothing to return'; end if;
    update public.verified_trades set status = 'cancelled' where id = vid;
  elsif act = 'fee' then
    if v.status <> 'pay' or t is null or t !~ '^[0-9]+(\.[0-9]{1,2})?$' then raise exception 'Fees can be changed at the paying step, as a number'; end if;
    if side = 'a' then update public.verified_trades set a_fee = t::numeric where id = vid; else update public.verified_trades set b_fee = t::numeric where id = vid; end if;
  elsif act = 'note' then
    update public.verified_trades set note = t where id = vid;
  elsif act = 'done' then
    if v.status <> 'sent' then raise exception 'Not sent yet'; end if;
    update public.verified_trades set status = 'done' where id = vid;
  elsif act = 'cancel' then
    if v.status in ('done', 'cancelled') then raise exception 'Already closed'; end if;
    update public.verified_trades set status = case when v.a_here_at is not null or v.b_here_at is not null or v.a_posted_at is not null or v.b_posted_at is not null then 'return' else 'cancelled' end,
      note = coalesce(t, v.note) where id = vid;
  else raise exception 'Unknown step'; end if;
  update public.verified_trades set updated_at = now() where id = vid;
  perform public._desk_log('vt', vid, 'owner:' || act, concat_ws(' ', side, t));
  return (select status from public.verified_trades where id = vid);
end $$;

do $$ declare f text; begin
  foreach f in array array['vt_got(text)', 'owner_desk()', 'owner_vt(text, text, text, text)', '_desk_photo_ok(text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
