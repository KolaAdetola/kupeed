-- =====================================================================
-- Activity: the people YOU said Interested to, and the connection requests YOU sent, with Withdraw.
--
-- Only the student's own actions, ever. Nothing here says who said Interested to you, whether anyone has seen you, or what
-- they chose: an Interested waits until it matches or you withdraw it, and a declined request looks exactly like a waiting one
-- (rule 26: a decline is silent). Someone who blocked or hid you, was banned, paused or otherwise isn't discoverable simply
-- drops off, the same for every reason, like find_by_handle's null.
--
--   get_my_activity()                       { interested: [...], requests: [...] }, newest first, minimal cards
--   withdraw_interest(target)               deletes your Interested (only while it hasn't matched); silent, nobody is told
--   withdraw_connection_request(request)    takes back a request you sent; silent, nobody is told
--
-- A withdrawn PENDING request becomes status 'withdrawn' (it leaves their inbox). A withdrawn DECLINED one keeps 'declined' and
-- only gets withdrawn_at, so asking again can't get round the decline. Asking again after withdrawing restores either one as it
-- was (pending again, or "sent" and still declined), and never sends a second notification.
-- =====================================================================

alter table public.connection_requests add column if not exists withdrawn_at timestamptz;
alter table public.connection_requests drop constraint if exists connection_requests_status_check;
alter table public.connection_requests add constraint connection_requests_status_check
  check (status in ('pending', 'accepted', 'declined', 'withdrawn'));

-- The minimal card: first name, the first APPROVED photo (none = default avatar), course, year only if they show it.
create or replace function public.activity_card(p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'user_id',    p.id,
           'first_name', p.first_name,
           'course',     c.name,
           'year_level', case when p.show_year then p.year_level end,
           'photo', (select jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path)
                       from public.profile_photos ph
                      where ph.user_id = p.id and ph.status = 'approved'
                      order by ph.position limit 1))
    from public.profiles p
    left join public.courses c on c.id = p.course_id
   where p.id = p_user
$$;
revoke execute on function public.activity_card(uuid) from public, anon, authenticated;

-- Can this person still appear in my Activity? The same answer for every reason they can't.
create or replace function public.activity_visible(p_me uuid, p_other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_discoverable(p_other)
     and not public.is_blocked_or_hidden(p_me, p_other)
     and public.is_opposite_gender(p_me, p_other)
     and public.campus_of(p_me) is not distinct from public.campus_of(p_other)
$$;
revoke execute on function public.activity_visible(uuid, uuid) from public, anon, authenticated;

create or replace function public.get_my_activity()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me  uuid := auth.uid();
  v_int jsonb;
  v_req jsonb;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  -- Interested, not matched (and never matched: a pair that matched and ended is a past chat, not "waiting").
  select coalesce(jsonb_agg(x.card || jsonb_build_object('at', x.at) order by x.at desc), '[]'::jsonb) into v_int
    from (select public.activity_card(d.target_id) card, d.updated_at at
            from public.decisions d
           where d.actor_id = v_me and d.decision = 'interested'
             and not exists (select 1 from public.matches m
                              where m.user_a = least(v_me, d.target_id) and m.user_b = greatest(v_me, d.target_id))
             and public.activity_visible(v_me, d.target_id)
           order by d.updated_at desc
           limit 100) x;

  -- Requests I sent in the current round that haven't become a match: pending and declined look the same.
  select coalesce(jsonb_agg(x.card || jsonb_build_object('at', x.at, 'request_id', x.id, 'handle', x.handle) order by x.at desc), '[]'::jsonb)
    into v_req
    from (select public.activity_card(r.to_user) card, r.created_at at, r.id, p.handle
            from public.connection_requests r
            join public.profiles p on p.id = r.to_user
           where r.from_user = v_me and r.status in ('pending', 'declined') and r.withdrawn_at is null
             and public.active_match_id(v_me, r.to_user) is null
             and (public.round_started_at(v_me, r.to_user) is null or r.created_at > public.round_started_at(v_me, r.to_user))
             and public.activity_visible(v_me, r.to_user)
           order by r.created_at desc
           limit 100) x;

  return jsonb_build_object('interested', v_int, 'requests', v_req);
end;
$$;

create or replace function public.withdraw_interest(p_target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  -- Only an Interested that hasn't matched. Anything else (nothing there, a Pass, a match) is a quiet no-op.
  delete from public.decisions d
   where d.actor_id = v_me and d.target_id = p_target and d.decision = 'interested'
     and not exists (select 1 from public.matches m
                      where m.user_a = least(v_me, p_target) and m.user_b = greatest(v_me, p_target));
end;
$$;

create or replace function public.withdraw_connection_request(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  update public.connection_requests
     set status       = case when status = 'pending' then 'withdrawn' else status end,
         withdrawn_at = now()
   where id = p_request and from_user = v_me and status in ('pending', 'declined') and withdrawn_at is null;
end;
$$;

revoke execute on function public.get_my_activity()                  from public, anon;
revoke execute on function public.withdraw_interest(uuid)            from public, anon;
revoke execute on function public.withdraw_connection_request(uuid)  from public, anon;
grant execute on function public.get_my_activity()                   to authenticated;
grant execute on function public.withdraw_interest(uuid)             to authenticated;
grant execute on function public.withdraw_connection_request(uuid)   to authenticated;

-- ---------------------------------------------------------------------
-- Asking again after withdrawing, and "Request sent" on the find-by-handle card, both know about withdrawn_at.
-- (Copied from 20261201000000_unmatch_and_reconnect.sql; only the withdrawn_at lines are new.)
-- ---------------------------------------------------------------------
create or replace function public.find_by_handle(p_handle text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := auth.uid();
  v_h      text := public.normalize_handle(p_handle);
  v_log    bigint;
  v_target uuid;
  v_round  timestamptz;
  v_out    jsonb;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do that right now' using errcode = '42501';
  end if;
  v_log := public.handle_rate_check(v_me, 'find', 20);

  if v_h !~ '^[a-z0-9_.]{3,20}$' then return null; end if;
  select p.id into v_target from public.profiles p where p.handle = v_h;
  if v_target is null or not public.handle_reachable(v_me, v_target) then return null; end if;

  update public.handle_lookups set target_id = v_target where id = v_log;
  v_round := public.round_started_at(v_me, v_target);

  select jsonb_build_object(
           'user_id',    p.id,
           'handle',     p.handle,
           'first_name', p.first_name,
           'course',     c.name,
           'year_level', case when p.show_year then p.year_level end,
           -- the first APPROVED photo; none means the app shows its default avatar
           'photo', (select jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path)
                       from public.profile_photos ph
                      where ph.user_id = p.id and ph.status = 'approved'
                      order by ph.position limit 1),
           'match_id',   public.active_match_id(v_me, p.id),
           -- Only my own request in the current round counts as "sent". A declined one still reads as sent. Someone who
           -- unmatched me never shows up as anything: Connect simply looks the same.
           'request',    case
                           when exists (select 1 from public.connection_requests r
                                         where r.from_user = v_me and r.to_user = p.id and r.withdrawn_at is null
                                           and (v_round is null or r.created_at > v_round)) then 'sent'
                           when exists (select 1 from public.connection_requests r
                                         where r.from_user = p.id and r.to_user = v_me and r.status = 'pending') then 'incoming'
                         end,
           -- Something about ME that makes Connect fail, so the card can say so instead of letting me tap it.
           'connect_blocked', public.connect_blocker(v_me))
    into v_out
    from public.profiles p
    left join public.courses c on c.id = p.course_id
   where p.id = v_target;
  return v_out;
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
