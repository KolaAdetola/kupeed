-- Kupeed · Unmatching cleans up fully, and Connect says exactly what is wrong.
--
-- (Run after 20261130000000_women_and_men_only.sql.)
--
-- The bug: unmatching someone you were in Couples mode with ended the couple, and an ended couple that had started kept BOTH people
-- out of discovery for 7 days (couple_pause_days). send_connection_request refused them with the same error as a real account
-- problem, so the app said "Your profile needs to be active" for an active profile.
--
--   1. The pause after a couple only applies when a PERSON ended it ("Leave couple"). A couple that ends because the match ended
--      (an unmatch, a block, expiry) or an account was suspended leaves both people discoverable.
--   2. Any match ending (unmatch, block, hide, expiry) cancels pending connection requests between the two, quietly.
--   3. send_connection_request returns a specific code for each thing the SENDER can fix (paused, in a couple, a short break after
--      a couple, rate limit) and for a pair that can never connect (not the other gender / another campus). It never says anything
--      about blocks, hides, "finding off" or the other person's account: those, and "they unmatched you", look like a sent request.
--   4. After an unmatch, the person who did it may send ONE new request. The person who was unmatched can't send one (it quietly
--      looks sent and nothing is stored), so nobody can pester someone who left. An accepted request starts a NEW chat.
--   5. find_by_handle tells the card, in advance, if Connect will be refused (connect_blocked).
--   6. A person's photo on every card is their first APPROVED photo, never a pending or rejected one (none: the app's default avatar).

-- ---------------------------------------------------------------------
-- 1. One ACTIVE match per pair; ended ones stay as history
-- ---------------------------------------------------------------------
-- Before: unique (user_a, user_b) made an unmatched pair unable to ever match again. Now only an active match is unique, so an
-- accepted request after an unmatch makes a new match (a new, empty chat). The old chat and its history stay with the old match.
alter table public.matches drop constraint matches_user_a_user_b_key;
create unique index matches_active_pair_uq on public.matches (user_a, user_b) where ended_at is null;

create or replace function public.connect_match(a uuid, b uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_match uuid;
begin
  if not public.is_opposite_gender(a, b) then return null; end if;
  insert into public.matches (user_a, user_b) values (least(a, b), greatest(a, b))
  on conflict (user_a, user_b) where ended_at is null do nothing
  returning id into v_match;
  return coalesce(v_match, public.active_match_id(a, b));
end;
$$;
revoke execute on function public.connect_match(uuid, uuid) from public, anon, authenticated;

-- Interested / Pass. As before, plus: once two people have been matched and it ended, a decision can't match them again (a re-match
-- only happens through the one new request an unmatching person is allowed to send).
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

-- ---------------------------------------------------------------------
-- 2. The couple pause only follows a couple a person chose to leave
-- ---------------------------------------------------------------------
-- couple_end_internal(couple, by): by is the person who ended it, or null when it ended by itself (the match ended, or an
-- account was suspended or banned). Only a couple someone ended keeps them out of discovery for couple_pause_days.
create or replace function public.couple_blocks_discovery(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.couples c
    where p_user in (c.user_a, c.user_b)
      and (c.status = 'active'
           or (c.status = 'ended' and c.started_at is not null and c.ended_by is not null
               and c.ended_at + make_interval(days => (public.setting('couple_pause_days', '7'::jsonb))::int) > now()))
  )
$$;
revoke execute on function public.couple_blocks_discovery(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Any match ending cancels requests between the pair
-- ---------------------------------------------------------------------
create or replace function public.cancel_requests_on_match_end()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.cancel_requests_between(new.user_a, new.user_b);
  return null;
end;
$$;
revoke execute on function public.cancel_requests_on_match_end() from public, anon, authenticated;
create trigger matches_cancel_requests after update of ended_at on public.matches
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function public.cancel_requests_on_match_end();

-- Who ended the last match between two people, and when: the "unmatched" rules need it.
create or replace function public.last_unmatch(a uuid, b uuid)
returns table (ended_by uuid, ended_at timestamptz) language sql stable security definer set search_path = '' as $$
  select m.ended_by, m.ended_at from public.matches m
   where m.user_a = least(a, b) and m.user_b = greatest(a, b) and m.ended_at is not null and m.end_reason = 'unmatched'
   order by m.ended_at desc limit 1
$$;
revoke execute on function public.last_unmatch(uuid, uuid) from public, anon, authenticated;

-- When the last match between two people ended, for any reason (null if they never matched). A request made before that is from
-- a round that is over.
create or replace function public.round_started_at(a uuid, b uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select max(m.ended_at) from public.matches m
   where m.user_a = least(a, b) and m.user_b = greatest(a, b) and m.ended_at is not null
$$;
revoke execute on function public.round_started_at(uuid, uuid) from public, anon, authenticated;

-- What stops THIS person from connecting, if anything. Only things they can see and fix themselves.
--   not_active    their account can't do that right now (suspended, school closed, ...)
--   in_couple     they are in Couples mode
--   couple_pause  a short break after leaving Couples mode
--   paused        they paused their profile
create or replace function public.connect_blocker(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when not public.is_in_good_standing(p_user) then 'not_active'
    when exists (select 1 from public.couples c where c.status = 'active' and p_user in (c.user_a, c.user_b)) then 'in_couple'
    when public.couple_blocks_discovery(p_user) then 'couple_pause'
    when coalesce((select is_paused from public.profiles where id = p_user), true) then 'paused'
  end
$$;
revoke execute on function public.connect_blocker(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. find_by_handle: the card knows in advance if Connect will work, and shows an approved photo only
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
                                         where r.from_user = v_me and r.to_user = p.id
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

-- ---------------------------------------------------------------------
-- 5. send_connection_request: specific reasons for the sender, silence for everything about the other person
-- ---------------------------------------------------------------------
-- Errors (SQLSTATE P0001, with a hint the app turns into its own message):
--   not_active · in_couple · couple_pause · paused · rate_limited · too_many_pending   (about YOU)
--   not_eligible                                                                      (this pair can never connect)
-- Everything else (they blocked or hid you, turned finding off, are paused, unmatched you, ...) answers {status:'sent'} and stores
-- nothing, so none of it can be learned from here.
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
                where r.from_user = v_me and r.to_user = p_target and r.created_at > v_um.ended_at) then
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
  insert into public.connection_requests (from_user, to_user) values (v_me, p_target)
  on conflict (from_user, to_user) do update
     set status = 'pending', created_at = now(), responded_at = null
   where v_round is not null and public.connection_requests.created_at < v_round;
  return jsonb_build_object('status', 'sent');
end;
$$;

-- Requests waiting for me: the person's first APPROVED photo.
create or replace function public.get_my_connection_requests()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'user_id', p.id, 'handle', p.handle, 'first_name', p.first_name,
           'course', c.name, 'year_level', case when p.show_year then p.year_level end,
           'photo', (select jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path)
                       from public.profile_photos ph where ph.user_id = p.id and ph.status = 'approved'
                      order by ph.position limit 1),
           'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
    from public.connection_requests r
    join public.profiles p on p.id = r.from_user
    left join public.courses c on c.id = p.course_id
   where r.to_user = auth.uid() and r.status = 'pending'
     and public.is_in_good_standing(p.id)
     and not public.is_blocked_or_hidden(auth.uid(), p.id)
$$;

-- ---------------------------------------------------------------------
-- 6. Every profile card: a short card shows the first APPROVED photo (not "position 0", which may be pending or rejected)
-- ---------------------------------------------------------------------
create or replace function public.profile_card(p_viewer uuid, p_target uuid, p_full boolean default true)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id',    p.id,
    'first_name', p.first_name,
    'age',        extract(year from age(current_date, pp.birth_date))::int,
    'course',     c.name,
    'year_level', case when p.show_year then p.year_level end,
    'hall',       case when p.show_hall then h.name end,
    'intent',     p.intent,
    'verified',   p.verification_status = 'verified',
    'banner',     case when p_full then jsonb_build_object('kind', p.banner_kind, 'value', p.banner_value) end,
    'photos', coalesce((
        select jsonb_agg(jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path,
                                            'w', ph.width, 'h', ph.height) order by ph.position)
        from public.profile_photos ph
        where ph.user_id = p.id and ph.status = 'approved'
          and (p_full or ph.position = (select min(x.position) from public.profile_photos x where x.user_id = p.id and x.status = 'approved'))
      ), '[]'::jsonb),
    'interests', case when p_full then coalesce((
        select jsonb_agg(jsonb_build_object('slug', t.slug, 'label', t.label, 'shared', mine.interest_id is not null)
                         order by (mine.interest_id is not null) desc, t.sort)
        from public.profile_interests pi
        join public.interest_tags t on t.id = pi.interest_id
        left join public.profile_interests mine on mine.user_id = p_viewer and mine.interest_id = pi.interest_id
        where pi.user_id = p.id
      ), '[]'::jsonb) end,
    'prompts', case when p_full then coalesce((
        select jsonb_agg(jsonb_build_object('question', q.text, 'answer', pr.answer) order by pr.position)
        from public.profile_prompts pr
        join public.prompt_questions q on q.id = pr.question_id
        where pr.user_id = p.id
      ), '[]'::jsonb) end
  )
  from public.profiles p
  join public.profile_private pp on pp.user_id = p.id
  left join public.courses c on c.id = p.course_id
  left join public.halls h on h.id = p.hall_id
  where p.id = p_target
$$;

-- ---------------------------------------------------------------------
-- 7. Reports: the right chat when a pair has matched more than once
-- ---------------------------------------------------------------------
create or replace function public.submit_report(
  p_reported      uuid,
  p_category_id   smallint,
  p_source        public.report_source,
  p_match_id      uuid    default null,
  p_details       text    default null,
  p_include_chat  boolean default true,
  p_also_block    boolean default true
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me        uuid := auth.uid();
  v_cat       public.report_categories;
  v_match     uuid;
  v_id        uuid;
  v_ref       bigint;
  v_couple    uuid;
  v_evidence  jsonb := '{}'::jsonb;
  v_messages  jsonb := '[]'::jsonb;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_reported is null or p_reported = v_me then
    raise exception 'Choose who you''re reporting' using errcode = 'P0001';
  end if;

  select * into v_cat from public.report_categories where id = p_category_id and is_active;
  if not found then raise exception 'Choose a reason' using errcode = 'P0001'; end if;

  -- A pair can now have several matches over time (an unmatch, then a new one). Report the chat you reported from, or the latest.
  select id into v_match from public.matches
  where user_a = least(v_me, p_reported) and user_b = greatest(v_me, p_reported)
    and (p_match_id is null or id = p_match_id)
  order by created_at desc limit 1;

  if p_match_id is not null and p_match_id is distinct from v_match then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;

  if v_match is null and not exists (
       select 1 from public.daily_suggestions where user_id = v_me and suggested_id = p_reported) then
    raise exception 'You can only report people you''ve been shown or matched with' using errcode = '42501';
  end if;

  if (select count(*) from public.reports
      where reporter_id = v_me and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'You''ve sent a lot of reports today. Contact support if you need help.' using errcode = 'P0001';
  end if;

  insert into public.reports (reporter_id, reported_id, category_id, source, match_id,
                              details_enc, include_chat, also_block, severity)
  values (v_me, p_reported, v_cat.id, p_source, v_match,
          public.moderation_encrypt(nullif(btrim(p_details), '')), p_include_chat, p_also_block, v_cat.default_severity)
  returning id, ref into v_id, v_ref;

  if p_include_chat and v_match is not null then
    select c.id into v_couple from public.couples c
     where c.user_a = least(v_me, p_reported) and c.user_b = greatest(v_me, p_reported)
       and c.started_at is not null and c.purged_at is null
     order by c.started_at desc limit 1;
    if v_couple is not null then
      v_evidence := jsonb_build_object(
        'couple_id', v_couple,
        'notes', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', n.id, 'from', case when n.author_id = v_me then 'reporter' else 'reported' end,
                   'body', n.body, 'at', n.created_at) order by n.created_at)
                 from (select * from public.couple_notes where couple_id = v_couple order by created_at desc limit 100) n),
                 '[]'::jsonb),
        'memories', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', m.id, 'from', case when m.author_id = v_me then 'reporter' else 'reported' end,
                   'kind', m.kind, 'caption', m.caption, 'date', m.memory_date, 'path', m.storage_path,
                   'at', m.created_at) order by m.created_at)
                 from (select * from public.couple_memories where couple_id = v_couple order by created_at desc limit 100) m),
                 '[]'::jsonb),
        'paths', coalesce((select jsonb_agg(m.storage_path)
                 from (select storage_path from public.couple_memories
                        where couple_id = v_couple and kind = 'photo' order by created_at desc limit 100) m),
                 '[]'::jsonb)
      );
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.id, 'from', case when x.sender_id = v_me then 'reporter' else 'reported' end,
             'kind', x.kind, 'body', public.messages_decrypt(x.body_enc), 'sticker', x.sticker, 'reply_to', x.reply_to,
             'at', x.created_at)
           order by x.created_at), '[]'::jsonb)
      into v_messages
      from (select * from public.messages where match_id = v_match order by created_at desc limit 100) x;
  end if;

  insert into public.report_evidence (report_id, messages_enc, reported_profile_enc, couple, couple_enc)
  values (
    v_id,
    public.moderation_encrypt(v_messages::text),
    public.moderation_encrypt(public.profile_card(v_me, p_reported, true)::text),
    case when v_evidence = '{}'::jsonb then '{}'::jsonb
         else jsonb_build_object('couple_id', v_evidence -> 'couple_id', 'paths', v_evidence -> 'paths') end,
    case when v_evidence = '{}'::jsonb then null else public.moderation_encrypt(v_evidence::text) end
  );

  if p_also_block then
    insert into public.blocks (blocker_id, blocked_id) values (v_me, p_reported)
    on conflict do nothing;
  end if;

  return jsonb_build_object('report_id', v_id, 'ref', v_ref, 'blocked', p_also_block);
end;
$$;
revoke execute on function public.submit_report(uuid, smallint, public.report_source, uuid, text, boolean, boolean) from public, anon;
grant  execute on function public.submit_report(uuid, smallint, public.report_source, uuid, text, boolean, boolean) to authenticated;

grant execute on function public.find_by_handle(text)                to authenticated;
grant execute on function public.send_connection_request(uuid)       to authenticated;
grant execute on function public.get_my_connection_requests()        to authenticated;
