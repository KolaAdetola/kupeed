-- =====================================================================
-- Unmatching ends a match, it doesn't take the conversation away.
--
-- Before: get_my_matches() and every chat read checked "the match is active", so the moment a match ended the whole
-- conversation vanished for both people (nothing was deleted, it just could not be read).
--
-- Now:
--   * An ended match is a PAST CHAT: both people can still read it (messages, reactions, game and plan cards), nobody can
--     write to it (sending, reactions, games, plans and couples all still require an ACTIVE match, unchanged).
--   * "Delete for me" (delete_chat_for_me) hides a past chat from your own view only. It's stored as a cut-off time in
--     chat_clears: messages up to then never show for you again, even if you two reconnect later. The other person keeps theirs.
--   * A block removes the blocked person's copy straight away (the same cut-off, written by the block). The blocker keeps theirs.
--   * Reconnecting (connect_match, the only way an accepted connection request becomes a match) re-opens the SAME match, so
--     the old history comes back, minus anything either person deleted for themselves.
--   * Reports from a past chat work as before (submit_report never needed an active match), and the evidence is still
--     frozen at report time. Nothing here reads, decrypts or logs message text: only the existing message functions
--     decrypt, and they now also skip messages before your cut-off.
--
-- Needs: 20261201000000_unmatch_and_reconnect.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Data
-- ---------------------------------------------------------------------
alter table public.matches add column if not exists reopened_at timestamptz;
comment on column public.matches.reopened_at is 'When an ended match was re-opened by a reconnect (the same chat continues).';

-- "Delete for me": one row per person per chat. Messages at or before cleared_at are hidden for that person, and a past chat
-- they cleared after it ended is gone from their list. Only the functions below read or write it.
create table if not exists public.chat_clears (
  match_id    uuid not null references public.matches (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  cleared_at  timestamptz not null default now(),
  primary key (match_id, user_id)
);
alter table public.chat_clears enable row level security;   -- no policies: RPCs only
revoke all on public.chat_clears from anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Who can read a chat
-- ---------------------------------------------------------------------
-- Internal: the caller's cut-off for one chat ('-infinity' if they never deleted it).
create or replace function public.chat_cutoff(p_match uuid, p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce((select c.cleared_at from public.chat_clears c where c.match_id = p_match and c.user_id = p_user),
                  '-infinity'::timestamptz)
$$;
revoke execute on function public.chat_cutoff(uuid, uuid) from public, anon, authenticated;

-- The caller is one of the two, and the chat is either active or a past chat they haven't deleted (and that a block didn't
-- remove for them). Writing still needs is_match_member(), which is true only for an ACTIVE match.
create or replace function public.can_read_match(p_match uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.matches m
     where m.id = p_match
       and (select auth.uid()) in (m.user_a, m.user_b)
       and (m.ended_at is null
            or (-- the newest match for this pair: an older, superseded row stays closed
                not exists (select 1 from public.matches n
                             where n.user_a = m.user_a and n.user_b = m.user_b and n.id <> m.id
                               and (n.ended_at is null or n.created_at > m.created_at))
                and public.chat_cutoff(m.id, (select auth.uid())) < m.ended_at))
  )
$$;
revoke execute on function public.can_read_match(uuid) from public, anon;
grant  execute on function public.can_read_match(uuid) to authenticated;   -- used inside an RLS policy

-- ---------------------------------------------------------------------
-- 3. Reading messages: past chats too, and never before your own cut-off
-- ---------------------------------------------------------------------
create or replace function public.get_messages(p_match uuid, p_before timestamptz default null, p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz;
begin
  if not public.can_read_match(p_match) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  v_from := public.chat_cutoff(p_match, auth.uid());
  return coalesce((
    select jsonb_agg(public.message_json(m) order by m.created_at, m.id)
    from (
      select * from public.messages
       where match_id = p_match and created_at > v_from and (p_before is null or created_at < p_before)
       order by created_at desc, id desc
       limit least(greatest(coalesce(p_limit, 40), 1), 100)
    ) m
  ), '[]'::jsonb);
end;
$$;

create or replace function public.get_message(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_msg public.messages;
begin
  select * into v_msg from public.messages where id = p_id;
  if not found or not public.can_read_match(v_msg.match_id)
     or v_msg.created_at <= public.chat_cutoff(v_msg.match_id, auth.uid()) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  return public.message_json(v_msg);
end;
$$;

create or replace function public.get_messages_by_ids(p_match uuid, p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz;
begin
  if not public.can_read_match(p_match) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  v_from := public.chat_cutoff(p_match, auth.uid());
  return coalesce((
    select jsonb_agg(public.message_json(m) order by m.created_at, m.id)
    from public.messages m
    where m.match_id = p_match and m.id = any (p_ids[1:50]) and m.created_at > v_from
  ), '[]'::jsonb);
end;
$$;

-- Reactions on a past chat stay visible (reacting still needs an active match: the "own react" policy is unchanged).
-- (A helper, not a subquery in the policy: the messages table's own policy only shows ACTIVE chats to students.)
create or replace function public.can_read_message(p_message uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select public.can_read_match(m.match_id) and m.created_at > public.chat_cutoff(m.match_id, (select auth.uid()))
                     from public.messages m where m.id = p_message), false)
$$;
revoke execute on function public.can_read_message(uuid) from public, anon;
grant  execute on function public.can_read_message(uuid) to authenticated;   -- used inside an RLS policy

drop policy if exists "members read" on public.message_reactions;
create policy "members read" on public.message_reactions for select to authenticated
  using (public.can_read_message(message_id));

-- Game and plan cards in a past chat still show what happened (moves, answers and plans still need an active match).
create or replace function public.get_game(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.game_payload(s, auth.uid())
  from public.game_sessions s
  where s.id = p_session and public.can_read_match(s.match_id)
$$;

create or replace function public.get_match_games(p_match uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.game_payload(s, auth.uid()) order by s.created_at), '[]'::jsonb)
  from (select * from public.game_sessions where match_id = p_match and public.can_read_match(p_match)
        order by created_at desc limit 30) s
$$;

create or replace function public.get_match_meetups(p_match uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',          pl.id,
    'mine',        pl.proposed_by = auth.uid(),
    'status',      pl.status,
    'starts_at',   pl.starts_at,
    'check_in_at', pl.check_in_at,
    'spot', jsonb_build_object('id', sp.id, 'name', sp.name, 'description', sp.description, 'tags', sp.tags, 'icon', sp.icon),
    'checked_in',  exists (select 1 from public.meetup_check_ins c where c.plan_id = pl.id and c.user_id = auth.uid())
  ) order by pl.created_at), '[]'::jsonb)
  from public.meetup_plans pl
  join public.meetup_spots sp on sp.id = pl.spot_id
  where pl.match_id = p_match and public.can_read_match(p_match)
$$;

-- ---------------------------------------------------------------------
-- 4. The chat list (active chats): as before, but a re-opened chat sorts by when it came back, counts as new until someone
--    writes again, and the preview and unread count skip anything before your cut-off. Still the only list that decrypts a
--    preview (rule 24).
-- ---------------------------------------------------------------------
create or replace function public.get_my_matches()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'match_id',        m.id,
           'created_at',      m.created_at,
           'last_message_at', m.last_message_at,
           'is_new',          coalesce(m.last_message_at < m.reopened_at, m.last_message_at is null),
           'other',           public.profile_card(auth.uid(), o.other_id, false),
           'last_message',    lm.msg,
           'unread',          coalesce(ur.n, 0)
         ) order by greatest(coalesce(m.last_message_at, '-infinity'::timestamptz), coalesce(m.reopened_at, m.created_at)) desc), '[]'::jsonb)
  from public.matches m
  cross join lateral (select case when m.user_a = auth.uid() then m.user_b else m.user_a end as other_id) o
  cross join lateral (select public.chat_cutoff(m.id, auth.uid()) as cut) cc
  left join lateral (
    select jsonb_build_object('kind', x.kind, 'body', public.messages_decrypt(x.body_enc), 'sticker', x.sticker,
                              'from_me', x.sender_id = auth.uid(), 'created_at', x.created_at) as msg
    from public.messages x
    where x.match_id = m.id and x.created_at > cc.cut
    order by x.created_at desc
    limit 1
  ) lm on true
  left join lateral (
    select count(*)::int as n
    from public.messages x
    where x.match_id = m.id and x.sender_id <> auth.uid() and x.read_at is null and x.created_at > cc.cut
  ) ur on true
  where auth.uid() in (m.user_a, m.user_b)
    and m.ended_at is null
$$;

-- ---------------------------------------------------------------------
-- 5. Past chats and one chat's header
-- ---------------------------------------------------------------------
-- Ended chats you can still read, newest first. No message preview (nothing extra is decrypted): the list only says it ended.
-- Chats where nobody ever wrote (or everything is before your cut-off) aren't listed: there'd be nothing to read.
create or replace function public.get_past_chats()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'match_id',        m.id,
           'ended_at',        m.ended_at,
           'last_message_at', m.last_message_at,
           'other',           public.profile_card(auth.uid(), case when m.user_a = auth.uid() then m.user_b else m.user_a end, false)
         ) order by m.ended_at desc), '[]'::jsonb)
  from public.matches m
  where auth.uid() in (m.user_a, m.user_b)
    and m.ended_at is not null
    and public.can_read_match(m.id)
    and exists (select 1 from public.messages x
                 where x.match_id = m.id and x.created_at > public.chat_cutoff(m.id, auth.uid()))
$$;
revoke execute on function public.get_past_chats() from public, anon;
grant  execute on function public.get_past_chats() to authenticated;

-- What the chat screen needs to open one chat, active or past. Null = not yours, or gone from your view.
create or replace function public.get_chat(p_match uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'match_id', m.id,
           'ended',    m.ended_at is not null,
           'ended_at', m.ended_at,
           'other',    public.profile_card(auth.uid(), case when m.user_a = auth.uid() then m.user_b else m.user_a end, false))
  from public.matches m
  where m.id = p_match and public.can_read_match(m.id)
$$;
revoke execute on function public.get_chat(uuid) from public, anon;
grant  execute on function public.get_chat(uuid) to authenticated;

-- "Delete for me": only for a past chat, only your own view. The other person's copy, reports and their evidence are untouched.
create or replace function public.delete_chat_for_me(p_match uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Please sign in again' using errcode = '28000'; end if;
  if not exists (select 1 from public.matches m where m.id = p_match and v_me in (m.user_a, m.user_b) and m.ended_at is not null)
     or not public.can_read_match(p_match) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  insert into public.chat_clears (match_id, user_id, cleared_at) values (p_match, v_me, now())
  on conflict (match_id, user_id) do update set cleared_at = excluded.cleared_at;
end;
$$;
revoke execute on function public.delete_chat_for_me(uuid) from public, anon;
grant  execute on function public.delete_chat_for_me(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. A block removes the blocked person's copy (the blocker keeps theirs)
-- ---------------------------------------------------------------------
create or replace function public.end_match_on_block()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.matches
     set ended_at = now(), ended_by = new.blocker_id, end_reason = 'blocked'
   where user_a = least(new.blocker_id, new.blocked_id)
     and user_b = greatest(new.blocker_id, new.blocked_id)
     and ended_at is null;
  -- Every chat between them, including one that had already ended: gone from the blocked person's view for good.
  insert into public.chat_clears (match_id, user_id, cleared_at)
  select m.id, new.blocked_id, now()
    from public.matches m
   where m.user_a = least(new.blocker_id, new.blocked_id) and m.user_b = greatest(new.blocker_id, new.blocked_id)
  on conflict (match_id, user_id) do update set cleared_at = excluded.cleared_at;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Reconnecting re-opens the same chat
-- ---------------------------------------------------------------------
-- The one place an accepted connection request becomes a match. Same gender rule as before. If the pair had a match that
-- ended, that match comes back (same id, same history); otherwise a new one is made.
create or replace function public.connect_match(a uuid, b uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_match uuid;
begin
  if not public.is_opposite_gender(a, b) then return null; end if;
  v_match := public.active_match_id(a, b);
  if v_match is not null then return v_match; end if;

  update public.matches
     set ended_at = null, ended_by = null, end_reason = null, reopened_at = now()
   where id = (select id from public.matches
                where user_a = least(a, b) and user_b = greatest(a, b)
                order by created_at desc limit 1)
     and ended_at is not null
  returning id into v_match;

  if v_match is null then
    insert into public.matches (user_a, user_b) values (least(a, b), greatest(a, b))
    on conflict (user_a, user_b) where ended_at is null do nothing
    returning id into v_match;
  end if;
  return coalesce(v_match, public.active_match_id(a, b));
end;
$$;
revoke execute on function public.connect_match(uuid, uuid) from public, anon, authenticated;

-- "Matches fade after 7 quiet days" counts from when a re-opened match came back, not from when it was first made.
create or replace function public.expire_quiet_matches()
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  update public.matches
     set ended_at = now(), end_reason = 'expired'
   where ended_at is null
     and last_message_at is null
     and coalesce(reopened_at, created_at) < now() - make_interval(days => (public.setting('match_expiry_days', '7'::jsonb))::int);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- A re-opened match is a match again: the same "It's a match" push as a new one (who to tell is worked out by push_event).
drop trigger if exists matches_reopen_push on public.matches;
create trigger matches_reopen_push after update of ended_at on public.matches
  for each row when (old.ended_at is not null and new.ended_at is null)
  execute function public.push_on_insert();
