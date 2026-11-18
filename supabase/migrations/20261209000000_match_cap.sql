-- =====================================================================
-- An optional cap on active matches (off by default).
--
-- app_settings.max_active_matches: null = no limit (the default), or a whole number 1-50, edited in Admin → Settings.
-- When it is set and a student already has that many ACTIVE matches (ended, unmatched and past chats don't count; the
-- Kupeed Team chat isn't a match at all), these refuse with P0001, hint 'match_cap':
--   record_decision (Interested only; Pass always works) · send_connection_request · respond_connection_request (accept)
-- Only the person acting is checked. A match made by the OTHER person's tap can take someone one over the cap: refusing it
-- would tell the tapper something about the other person (that they'd said yes, and that they're full).
-- =====================================================================

insert into public.app_settings (key, value) values ('max_active_matches', 'null')
on conflict (key) do nothing;

create or replace function public.guard_match_cap_setting()
returns trigger language plpgsql set search_path = '' as $$
declare v numeric;
begin
  if new.key = 'max_active_matches' and jsonb_typeof(new.value) <> 'null' then
    if jsonb_typeof(new.value) <> 'number' or (new.value)::text::numeric <> trunc((new.value)::text::numeric) then
      raise exception 'That setting has to be a whole number, or no limit' using errcode = 'P0001';
    end if;
    v := (new.value)::text::numeric;
    if v not between 1 and 50 then
      raise exception 'That number is outside the allowed range' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_match_cap_setting() from public, anon, authenticated;
drop trigger if exists app_settings_match_cap_guard on public.app_settings;
create trigger app_settings_match_cap_guard before insert or update on public.app_settings
  for each row execute function public.guard_match_cap_setting();

-- The cap, or null for no limit.
create or replace function public.match_cap()
returns int language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(value) = 'number' then (value)::text::int end
    from public.app_settings where key = 'max_active_matches'
$$;
revoke execute on function public.match_cap() from public, anon, authenticated;

create or replace function public.active_match_count(p_user uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.matches m
   where m.ended_at is null and p_user in (m.user_a, m.user_b)
$$;
revoke execute on function public.active_match_count(uuid) from public, anon, authenticated;

create or replace function public.check_match_cap(p_user uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare v_cap int := public.match_cap();
begin
  if v_cap is not null and public.active_match_count(p_user) >= v_cap then
    raise exception 'You’ve got lots of chats going. Wrap some up to make room.' using errcode = 'P0001', hint = 'match_cap';
  end if;
end;
$$;
revoke execute on function public.check_match_cap(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- The three places a student's own action makes a match. Copied from their latest versions
-- (record_decision: 20261201000000, respond_connection_request: 20261127000001, send_connection_request: 20261208000000);
-- only the check_match_cap lines are new.
-- ---------------------------------------------------------------------
create or replace function public.record_decision(p_target uuid, p_decision public.decision)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := auth.uid();
  v_match  uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do that right now' using errcode = '42501';
  end if;
  if not public.is_opposite_gender(v_me, p_target) then
    raise exception 'Profile not available' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.matches m
              where m.user_a = least(v_me, p_target) and m.user_b = greatest(v_me, p_target) and m.ended_at is not null) then
    raise exception 'Profile not available' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.daily_suggestions
                 where user_id = v_me and suggested_id = p_target
                   and for_date >= current_date - 7) then
    raise exception 'This person isn''t in your suggestions' using errcode = '42501';
  end if;
  if public.is_blocked_or_hidden(v_me, p_target) then
    raise exception 'Profile not available' using errcode = 'P0002';
  end if;
  if p_decision = 'interested' then perform public.check_match_cap(v_me); end if;

  insert into public.decisions (actor_id, target_id, decision)
  values (v_me, p_target, p_decision)
  on conflict (actor_id, target_id) do update set decision = excluded.decision;

  update public.daily_suggestions
     set decided_at = now()
   where user_id = v_me and suggested_id = p_target and decided_at is null;

  if p_decision = 'interested'
     and public.is_in_good_standing(p_target)
     and exists (select 1 from public.decisions
                 where actor_id = p_target and target_id = v_me and decision = 'interested') then
    insert into public.matches (user_a, user_b)
    values (least(v_me, p_target), greatest(v_me, p_target))
    on conflict (user_a, user_b) where ended_at is null do nothing
    returning id into v_match;
  end if;

  return jsonb_build_object(
    'matched',  v_match is not null,
    'match_id', v_match,
    'other',    case when v_match is not null then public.profile_card(v_me, p_target, false) end);
end;
$$;

create or replace function public.respond_connection_request(p_request uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_req   public.connection_requests;
  v_match uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into v_req from public.connection_requests where id = p_request and to_user = v_me and status = 'pending' for update;
  if not found then raise exception 'Request not available' using errcode = 'P0002'; end if;

  if not p_accept then
    update public.connection_requests set status = 'declined', responded_at = now() where id = v_req.id;
    return jsonb_build_object('matched', false);
  end if;

  -- At the cap: the request simply waits (it isn't declined), so they can accept once they've wrapped some chats up.
  perform public.check_match_cap(v_me);

  if not public.is_discoverable(v_me) or not public.is_in_good_standing(v_req.from_user)
     or public.is_blocked_or_hidden(v_me, v_req.from_user) then
    update public.connection_requests set status = 'declined', responded_at = now() where id = v_req.id;
    raise exception 'Request not available' using errcode = 'P0002';
  end if;
  v_match := public.connect_match(v_me, v_req.from_user);
  if v_match is null then
    update public.connection_requests set status = 'declined', responded_at = now() where id = v_req.id;
    raise exception 'Request not available' using errcode = 'P0002';
  end if;
  update public.connection_requests set status = 'accepted', responded_at = now() where id = v_req.id;
  return jsonb_build_object('matched', true, 'match_id', v_match,
                            'other', public.profile_card(v_me, v_req.from_user, false));
end;
$$;

create or replace function public.send_connection_request(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me      uuid := auth.uid();
  v_rev     public.connection_requests;
  v_match   uuid;
  v_block   text;
  v_um      record;
  v_round   timestamptz;
  v_id      uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  v_block := public.connect_blocker(v_me);
  if v_block is not null then
    raise exception 'You can''t send a request right now' using errcode = 'P0001', hint = v_block;
  end if;
  perform public.check_match_cap(v_me);
  perform public.handle_rate_check(v_me, 'send', 30);

  -- A pair that can never connect: same gender, or different campuses. Nothing private is in that.
  if p_target is null or p_target = v_me or not public.is_opposite_gender(v_me, p_target)
     or public.campus_of(v_me) is distinct from public.campus_of(p_target) then
    raise exception 'You can''t connect with this person' using errcode = 'P0001', hint = 'not_eligible';
  end if;

  v_match := public.active_match_id(v_me, p_target);
  if v_match is not null then return jsonb_build_object('status', 'matched', 'match_id', v_match); end if;

  -- After an unmatch: the person who left may send one new request; the person who was left can't send any (quietly).
  select * into v_um from public.last_unmatch(v_me, p_target);
  if found then
    if v_um.ended_by is distinct from v_me then
      return jsonb_build_object('status', 'sent');
    end if;
    if exists (select 1 from public.connection_requests r
                where r.from_user = v_me and r.to_user = p_target and r.created_at > v_um.ended_at
                  and r.withdrawn_at is null) then
      return jsonb_build_object('status', 'sent');   -- the one new request was already used
    end if;
  end if;
  v_round := public.round_started_at(v_me, p_target);

  if not public.handle_reachable(v_me, p_target)
     or not exists (select 1 from public.handle_lookups l
                     where l.user_id = v_me and l.target_id = p_target and l.kind = 'find' and l.at > now() - interval '1 day') then
    return jsonb_build_object('status', 'sent');
  end if;
  if (select count(*) from public.connection_requests where from_user = v_me and status = 'pending') >= 20 then
    raise exception 'You have a lot of requests waiting. Give people some time to answer.' using errcode = 'P0001', hint = 'too_many_pending';
  end if;

  -- They already asked me: that's a yes from both sides.
  select * into v_rev from public.connection_requests where from_user = p_target and to_user = v_me and status = 'pending';
  if found then
    v_match := public.connect_match(v_me, p_target);
    if v_match is not null then
      update public.connection_requests set status = 'accepted', responded_at = now() where id = v_rev.id;
      return jsonb_build_object('status', 'matched', 'match_id', v_match);
    end if;
    return jsonb_build_object('status', 'sent');
  end if;

  -- One row per direction. A row from a round that has ended (an earlier match) starts again, once; otherwise it stays as it was
  -- (a declined request can't be nagged).
  -- A request I withdrew comes back as it was: a pending one is pending again (no new notification: only an insert sends one),
  -- and one that had been declined shows as "sent" again but stays declined, so withdrawing can never get round a decline.
  insert into public.connection_requests (from_user, to_user) values (v_me, p_target)
  on conflict (from_user, to_user) do update
     set status       = case when v_round is not null and public.connection_requests.created_at < v_round then 'pending'
                             when public.connection_requests.status = 'withdrawn' then 'pending'
                             else public.connection_requests.status end,
         created_at   = case when v_round is not null and public.connection_requests.created_at < v_round then now()
                             else public.connection_requests.created_at end,
         responded_at = case when public.connection_requests.status = 'declined'
                                  and not (v_round is not null and public.connection_requests.created_at < v_round)
                             then public.connection_requests.responded_at end,
         withdrawn_at = null
   where (v_round is not null and public.connection_requests.created_at < v_round)
      or public.connection_requests.withdrawn_at is not null;
  return jsonb_build_object('status', 'sent');
end;
$$;
