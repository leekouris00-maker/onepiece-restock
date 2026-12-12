-- OneMate 12e, Part 4 of 5: the poster's Haki slot. Run the parts in order.
create or replace function public.set_poster_look(slot text, look text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); s text := lower(trim(slot)); v text := nullif(lower(trim(look)), ''); p record;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if s not in ('paper','pin','stamp','border','ink','fx','haki') then raise exception 'Unknown poster slot'; end if;
  if v is not null and (length(v) > 30 or not public._look_ok(uid, s, v)) then raise exception 'Unlock that look in the points shop first'; end if;
  insert into public.poster_prefs (user_id, style, updated_at) values (uid, case when v is null then '{}'::jsonb else jsonb_build_object(s, v) end, now())
  on conflict (user_id) do update
    set style = case when v is null then public.poster_prefs.style - s else public.poster_prefs.style || jsonb_build_object(s, v) end, updated_at = now()
  returning * into p;
  return jsonb_build_object('item', p.item, 'frame', p.frame, 'style', p.style);
end $$;
revoke all on function public.set_poster_look(text, text) from public, anon;
grant execute on function public.set_poster_look(text, text) to authenticated;
