-- Kupeed · chat messages are encrypted at rest.
--
-- Needs 20261123000000_data_protection.sql first (it provides data_key()) and a third Vault key,
-- "messages_key" (supabase/setup_vault_keys.sql creates it; run that again, it only adds what is missing).
--
-- 1. messages.body becomes messages.body_enc (AES-256 through pgcrypto, key from Vault). Kind, sticker, reply and
--    time stay readable: they are not the words.
-- 2. Students no longer insert into or read from the table directly. They call send_message() and get_messages()
--    / get_message() / get_messages_by_ids(), which check the match, the account and the decryption. The table
--    keeps a column-level SELECT (without body_enc) only so Realtime can tell the two people "something arrived".
-- 3. Reports: submit_report decrypts the last 100 messages and freezes them under the separate moderation_key.
--    Staff still read them only through get_report_evidence(), which logs every opening.
-- No message text is in any other table, view, log line or admin screen.

do $$ begin
  if to_regprocedure('public.data_key(text)') is null then
    raise exception 'Run 20261123000000_data_protection.sql first.' using errcode = 'P0001';
  end if;
  perform public.data_key('messages_key'); -- stops here, before anything changes, if the key is missing
end $$;

-- ---------------------------------------------------------------------
-- 1. Helpers (internal: no client role can call them)
-- ---------------------------------------------------------------------
create or replace function public.messages_encrypt(p_text text)
returns bytea language plpgsql stable security definer set search_path = '' as $$
begin
  if p_text is null then return null; end if;
  return extensions.pgp_sym_encrypt(p_text, public.data_key('messages_key'), 'cipher-algo=aes256');
end;
$$;

create or replace function public.messages_decrypt(p_data bytea)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if p_data is null then return null; end if;
  return extensions.pgp_sym_decrypt(p_data, public.data_key('messages_key'));
end;
$$;
revoke all on function public.messages_encrypt(text), public.messages_decrypt(bytea)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. The column: add, encrypt what exists, rewrite the rule, drop the readable one
-- ---------------------------------------------------------------------
alter table public.messages add column body_enc bytea;
update public.messages set body_enc = public.messages_encrypt(body) where body is not null;

alter table public.messages drop constraint messages_content_check;
alter table public.messages drop column body;

-- The same rule as before, minus the length limits (a ciphertext can't be measured: send_message checks them).
alter table public.messages add constraint messages_content_check check (
     (kind = 'text'    and body_enc is not null and sticker is null)
  or (kind = 'sticker' and body_enc is null and sticker ~ '^[a-z0-9_-]{1,32}$')
  or (kind = 'starter' and body_enc is not null and starter_id is not null and sticker is null)
  or (kind = 'meetup'  and body_enc is null and sticker is null and starter_id is null and plan_id is not null)
  or (kind in ('game_invite', 'game_result') and body_enc is not null
      and sticker is null and starter_id is null and game_session_id is not null)
  or (kind = 'couple_request' and body_enc is not null and sticker is null and starter_id is null and couple_id is not null)
);

-- ---------------------------------------------------------------------
-- 3. Who can touch the table
-- No inserts. Reads only of the non-text columns, and only for rows of your own conversations (the existing
-- "members read" policy), so Realtime can say "a message arrived" without a way to see what it says.
-- ---------------------------------------------------------------------
drop policy if exists "members send" on public.messages;
revoke insert, update, delete, truncate, references, trigger on public.messages from authenticated, anon;
revoke select on public.messages from authenticated, anon;
grant select (id, match_id, sender_id, kind, sticker, starter_id, reply_to, plan_id, game_session_id, couple_id,
              created_at, read_at)
  on public.messages to authenticated;

-- ---------------------------------------------------------------------
-- 4. Sending
-- ---------------------------------------------------------------------
-- What a message looks like to the two people in the chat. Internal.
create or replace function public.message_json(p_m public.messages)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p_m.id, 'match_id', p_m.match_id, 'sender_id', p_m.sender_id, 'kind', p_m.kind,
    'body', public.messages_decrypt(p_m.body_enc), 'sticker', p_m.sticker, 'starter_id', p_m.starter_id,
    'reply_to', p_m.reply_to, 'plan_id', p_m.plan_id, 'game_session_id', p_m.game_session_id,
    'couple_id', p_m.couple_id, 'created_at', p_m.created_at, 'read_at', p_m.read_at)
$$;
revoke all on function public.message_json(public.messages) from public, anon, authenticated, service_role;

-- Text, sticker and starter messages only. The cards (meetup, games, couples) are posted by their own functions.
create or replace function public.send_message(
  p_match      uuid,
  p_kind       public.message_kind,
  p_body       text     default null,
  p_sticker    text     default null,
  p_starter_id smallint default null,
  p_reply_to   uuid     default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_body  text;
  v_msg   public.messages;
begin
  if v_me is null then raise exception 'Please sign in again' using errcode = '28000'; end if;
  if not public.is_match_member(p_match) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do this right now' using errcode = '42501';
  end if;

  case p_kind
    when 'text' then
      v_body := btrim(p_body);
      if v_body is null or char_length(v_body) not between 1 and 1000 then
        raise exception 'A message can be 1 to 1000 characters' using errcode = 'P0001';
      end if;
      if p_sticker is not null or p_starter_id is not null then
        raise exception 'That isn''t a text message' using errcode = 'P0001';
      end if;
    when 'sticker' then
      if p_sticker is null or p_sticker !~ '^[a-z0-9_-]{1,32}$' or p_body is not null or p_starter_id is not null then
        raise exception 'That isn''t a sticker' using errcode = 'P0001';
      end if;
    when 'starter' then
      -- The wording comes from the list, not from the caller.
      select s.text into v_body from public.conversation_starters s where s.id = p_starter_id and s.is_active;
      if v_body is null or p_sticker is not null then
        raise exception 'That starter isn''t available' using errcode = 'P0001';
      end if;
    else
      raise exception 'You can''t send that kind of message' using errcode = '42501';
  end case;

  insert into public.messages (match_id, sender_id, kind, body_enc, sticker, starter_id, reply_to)
  values (p_match, v_me, p_kind, public.messages_encrypt(v_body), p_sticker, p_starter_id, p_reply_to)
  returning * into v_msg;

  return public.message_json(v_msg);
end;
$$;
revoke execute on function public.send_message(uuid, public.message_kind, text, text, smallint, uuid) from public, anon;
grant  execute on function public.send_message(uuid, public.message_kind, text, text, smallint, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Reading (members of the match only)
-- ---------------------------------------------------------------------
-- One page, newest first from the database, returned oldest to newest so it can be shown as it is.
create or replace function public.get_messages(p_match uuid, p_before timestamptz default null, p_limit int default 40)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_match_member(p_match) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  return coalesce((
    select jsonb_agg(public.message_json(m) order by m.created_at, m.id)
    from (
      select * from public.messages
       where match_id = p_match and (p_before is null or created_at < p_before)
       order by created_at desc, id desc
       limit least(greatest(coalesce(p_limit, 40), 1), 100)
    ) m
  ), '[]'::jsonb);
end;
$$;

-- One message: what the chat fetches when Realtime says a new one arrived.
create or replace function public.get_message(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_msg public.messages;
begin
  select * into v_msg from public.messages where id = p_id;
  if not found or not public.is_match_member(v_msg.match_id) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  return public.message_json(v_msg);
end;
$$;

-- Specific messages, for a reply that quotes something older than the loaded page.
create or replace function public.get_messages_by_ids(p_match uuid, p_ids uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_match_member(p_match) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  return coalesce((
    select jsonb_agg(public.message_json(m) order by m.created_at, m.id)
    from public.messages m
    where m.match_id = p_match and m.id = any (p_ids[1:50])
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.get_messages(uuid, timestamptz, int), public.get_message(uuid),
                           public.get_messages_by_ids(uuid, uuid[]) from public, anon;
grant  execute on function public.get_messages(uuid, timestamptz, int), public.get_message(uuid),
                           public.get_messages_by_ids(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Everything else that wrote or read the old column
-- ---------------------------------------------------------------------
-- Games post their invite and result cards.
create or replace function public.game_post(p_match uuid, p_sender uuid, p_kind public.message_kind, p_body text, p_session uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.messages (match_id, sender_id, kind, body_enc, game_session_id)
  values (p_match, p_sender, p_kind, public.messages_encrypt(p_body), p_session)
$$;

-- The chat list: only the last-message preview is decrypted, and only for the caller's own matches.
create or replace function public.get_my_matches()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'match_id',        m.id,
           'created_at',      m.created_at,
           'last_message_at', m.last_message_at,
           'is_new',          m.last_message_at is null,
           'other',           public.profile_card(auth.uid(), o.other_id, false),
           'last_message',    lm.msg,
           'unread',          coalesce(ur.n, 0)
         ) order by coalesce(m.last_message_at, m.created_at) desc), '[]'::jsonb)
  from public.matches m
  cross join lateral (select case when m.user_a = auth.uid() then m.user_b else m.user_a end as other_id) o
  left join lateral (
    select jsonb_build_object('kind', x.kind, 'body', public.messages_decrypt(x.body_enc), 'sticker', x.sticker,
                              'from_me', x.sender_id = auth.uid(), 'created_at', x.created_at) as msg
    from public.messages x
    where x.match_id = m.id
    order by x.created_at desc
    limit 1
  ) lm on true
  left join lateral (
    select count(*)::int as n
    from public.messages x
    where x.match_id = m.id and x.sender_id <> auth.uid() and x.read_at is null
  ) ur on true
  where auth.uid() in (m.user_a, m.user_b)
    and m.ended_at is null
$$;

-- Couples: the "make it official" card, and the first-message milestone on the couple's own home.
create or replace function public.request_couple(p_match uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_m     public.matches;
  v_other uuid;
  v_c     public.couples;
begin
  if v_me is null then raise exception 'Please sign in again' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do this right now' using errcode = '42501';
  end if;
  select * into v_m from public.matches where id = p_match and ended_at is null and v_me in (user_a, user_b);
  if not found then raise exception 'This conversation has ended' using errcode = 'P0002'; end if;
  v_other := case when v_m.user_a = v_me then v_m.user_b else v_m.user_a end;
  if not public.is_in_good_standing(v_other) then
    raise exception 'This isn''t available right now' using errcode = 'P0001', hint = 'couple_unavailable';
  end if;
  if public.is_blocked_or_hidden(v_me, v_other) then
    raise exception 'This isn''t available right now' using errcode = 'P0001', hint = 'couple_unavailable';
  end if;

  begin
    insert into public.couples (user_a, user_b, match_id, requested_by)
    values (least(v_me, v_other), greatest(v_me, v_other), p_match, v_me) returning * into v_c;
  exception when unique_violation then
    raise exception 'One of you is already in a couple' using errcode = 'P0001', hint = 'couple_busy';
  end;

  insert into public.messages (match_id, sender_id, kind, body_enc, couple_id)
  values (p_match, v_me, 'couple_request', public.messages_encrypt('Asked to make it official'), v_c.id);
  return to_jsonb(v_c);
end;
$$;

create or replace function public.get_couple_home(p_couple uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_c     public.couples;
  v_m     public.matches;
  v_other uuid;
  v_next  jsonb;
  v_notes jsonb;
  v_miles jsonb;
  v_current jsonb;
  v_fm    record;
  v_fd    record;
begin
  if p_couple is null then
    select * into v_c from public.couples c where c.status = 'active' and v_me in (c.user_a, c.user_b);
  else
    select * into v_c from public.couples c
     where c.id = p_couple and public.couple_can_read(c.id);
  end if;
  if not found then return null; end if;
  select * into v_m from public.matches where id = v_c.match_id;
  v_other := case when v_c.user_a = v_me then v_c.user_b else v_c.user_a end;

  select jsonb_build_object('id', d.id, 'title', d.title, 'starts_at', d.starts_at,
                            'place', coalesce(sp.name, d.place_text))
    into v_next
    from public.couple_dates d left join public.meetup_spots sp on sp.id = d.spot_id
   where d.couple_id = v_c.id and d.starts_at > now() - interval '2 hours'
   order by d.starts_at limit 1;

  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'mine', n.author_id = v_me, 'body', n.body, 'created_at', n.created_at)
                            order by n.created_at desc), '[]'::jsonb)
    into v_notes
    from (select * from public.couple_notes where couple_id = v_c.id order by created_at desc limit 12) n;

  -- Milestones: only things that really happened.
  select case when x.kind in ('text', 'starter') then public.messages_decrypt(x.body_enc) end as body, x.created_at, x.kind into v_fm
    from public.messages x
   where x.match_id = v_c.match_id and x.kind in ('text', 'starter', 'sticker')
   order by x.created_at limit 1;

  select y.at, y.place into v_fd from (
      select pl.starts_at at, sp.name place
        from public.meetup_plans pl join public.meetup_spots sp on sp.id = pl.spot_id
       where pl.match_id = v_c.match_id and pl.status in ('accepted', 'done') and pl.starts_at <= now()
      union all
      select d.starts_at, coalesce(sp.name, d.place_text)
        from public.couple_dates d left join public.meetup_spots sp on sp.id = d.spot_id
       where d.couple_id = v_c.id and d.starts_at <= now()
    ) y order by y.at limit 1;

  select coalesce(jsonb_agg(m order by (m ->> 'at')::timestamptz), '[]'::jsonb) into v_miles from (
      select jsonb_build_object('kind', 'struck', 'at', v_m.created_at) m
      union all
      select jsonb_build_object('kind', 'first_message', 'at', v_fm.created_at,
               'snippet', case when v_fm.kind in ('text', 'starter') then left(v_fm.body, 60) end)
       where v_fm.created_at is not null
      union all
      select jsonb_build_object('kind', 'first_date', 'at', v_fd.at, 'place', v_fd.place)
       where v_fd.at is not null
      union all
      select jsonb_build_object('kind', 'official', 'at', v_c.started_at)
       where v_c.started_at is not null
      union all
      select jsonb_build_object('kind', 'anniversary', 'months', n, 'at', v_m.created_at + make_interval(months => n))
        from generate_series(1, 120) n
       where v_m.created_at + make_interval(months => n) <= now()
    ) t;

  -- A monthly anniversary is "current" for a week.
  select m into v_current from jsonb_array_elements(v_miles) m
   where m ->> 'kind' = 'anniversary' and (m ->> 'at')::timestamptz > now() - interval '7 days'
   order by (m ->> 'at')::timestamptz desc limit 1;

  return jsonb_build_object(
    'couple', jsonb_build_object('id', v_c.id, 'status', v_c.status, 'match_id', v_c.match_id,
                                 'started_at', v_c.started_at, 'ended_at', v_c.ended_at,
                                 'memories_keep_until', v_c.memories_keep_until, 'matched_at', v_m.created_at),
    'me',    public.profile_card(v_me, v_me, true),
    'other', public.profile_card(v_me, v_other, true),
    'next_date', v_next,
    'notes', v_notes,
    'milestones', v_miles,
    'current_milestone', v_current
  );
end;
$$;

-- Reports: the last 100 messages are decrypted here and frozen under moderation_key (staff read them only through
-- get_report_evidence, which logs each opening).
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

  select id into v_match from public.matches
  where user_a = least(v_me, p_reported) and user_b = greatest(v_me, p_reported);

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
