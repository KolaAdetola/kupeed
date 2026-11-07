-- Couples mode, part 2 of 2 (run 20261120000000_couple_message_kind.sql first, and everything before it).
--
-- Two people in a match can make it official. While a couple is active both are out of discovery, and they
-- get a private space: notes, memories (photos and short notes) and dates. Either person can end it alone,
-- quietly. Memories stay readable (not writable) for 30 days after, then they're deleted.
-- Everything private lives in tables with RLS for the two members only; staff have no read path, except
-- evidence a report froze (see submit_report below).

-- 1. Settings -----------------------------------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('couple_pause_days', '7'::jsonb),   -- days out of discovery after a couple ends
  ('couple_keep_days',  '30'::jsonb)   -- days memories stay readable after a couple ends
on conflict (key) do nothing;

-- 2. Tables -------------------------------------------------------------------------------------------------
create table public.couples (
  id                  uuid primary key default gen_random_uuid(),
  user_a              uuid not null references public.profiles (id) on delete cascade,
  user_b              uuid not null references public.profiles (id) on delete cascade,
  match_id            uuid not null references public.matches (id) on delete cascade,
  status              text not null default 'requested' check (status in ('requested', 'active', 'ended')),
  requested_by        uuid not null references public.profiles (id) on delete cascade,
  started_at          timestamptz,
  ended_at            timestamptz,
  ended_by            uuid references public.profiles (id) on delete set null,  -- null when it ended by itself
  memories_keep_until timestamptz,
  purged_at           timestamptz,
  created_at          timestamptz not null default now(),
  check (user_a < user_b),
  check (requested_by in (user_a, user_b))
);
-- The same pair can be asked again after a couple has ended, but never twice at once.
create unique index couples_one_open_pair on public.couples (user_a, user_b) where status in ('requested', 'active');
create index couples_match_idx on public.couples (match_id);

create table public.couple_notes (
  id         uuid primary key default gen_random_uuid(),
  couple_id  uuid not null references public.couples (id) on delete cascade,
  author_id  uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 280),
  created_at timestamptz not null default now()
);
create index couple_notes_idx on public.couple_notes (couple_id, created_at desc);

create table public.couple_memories (
  id           uuid primary key default gen_random_uuid(),
  couple_id    uuid not null references public.couples (id) on delete cascade,
  author_id    uuid not null references public.profiles (id) on delete cascade,
  kind         text not null check (kind in ('photo', 'note')),
  storage_path text,                                  -- couple-memories/{couple_id}/{uuid}.webp
  caption      text check (caption is null or char_length(caption) <= 80),
  memory_date  date not null default current_date check (memory_date <= current_date + 1),
  created_at   timestamptz not null default now(),
  check (
    (kind = 'photo' and storage_path is not null and storage_path like couple_id::text || '/%')
    or (kind = 'note' and storage_path is null and caption is not null and char_length(btrim(caption)) between 1 and 80)
  )
);
create index couple_memories_idx on public.couple_memories (couple_id, memory_date desc, created_at desc);

create table public.couple_dates (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 2 and 60),
  starts_at   timestamptz not null,
  spot_id     uuid references public.meetup_spots (id) on delete set null,
  place_text  text check (place_text is null or char_length(btrim(place_text)) between 1 and 60),
  created_by  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  check (spot_id is not null or place_text is not null)
);
create index couple_dates_idx on public.couple_dates (couple_id, starts_at);

-- Photo files to remove from storage after their memories were deleted. The send-push Edge Function drains this
-- (SQL can't reliably delete the files themselves). Until it does, nobody can reach them: no policy allows it.
create table public.couple_file_purge (
  path       text primary key,
  queued_at  timestamptz not null default now()
);

-- What a report froze about a couple's notes and memories, next to the frozen chat.
alter table public.report_evidence add column couple jsonb not null default '{}'::jsonb;

-- 3. Rules about who is in a couple -----------------------------------------------------------------------
create or replace function public.couple_open_for(p_user uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id from public.couples c where c.status in ('requested', 'active') and p_user in (c.user_a, c.user_b) limit 1
$$;
revoke execute on function public.couple_open_for(uuid) from public, anon, authenticated;

-- A person can be in only one requested or active couple at a time.
create or replace function public.guard_couple_open()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_u uuid;
begin
  if new.status in ('requested', 'active') then
    foreach v_u in array array[new.user_a, new.user_b] loop
      perform pg_advisory_xact_lock(hashtext('couple:' || v_u::text));
      if exists (select 1 from public.couples c
                  where c.id <> new.id and c.status in ('requested', 'active') and v_u in (c.user_a, c.user_b)) then
        raise exception 'One of you is already in a couple' using errcode = 'P0001', hint = 'couple_busy';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_couple_open() from public, anon, authenticated;
create trigger couples_guard_open before insert or update of status on public.couples
  for each row execute function public.guard_couple_open();

-- Out of discovery while a couple is active, and for a short pause after one that started has ended.
create or replace function public.couple_blocks_discovery(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.couples c
    where p_user in (c.user_a, c.user_b)
      and (c.status = 'active'
           or (c.status = 'ended' and c.started_at is not null
               and c.ended_at + make_interval(days => (public.setting('couple_pause_days', '7'::jsonb))::int) > now()))
  )
$$;
revoke execute on function public.couple_blocks_discovery(uuid) from public, anon, authenticated;

-- Same as before, plus: not in a couple. Everything that picks or shows people already goes through this.
create or replace function public.is_discoverable(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_in_good_standing(p_user)
     and not coalesce((select is_paused from public.profiles where id = p_user), true)
     and not public.couple_blocks_discovery(p_user)
$$;

-- Ending (by one person, or by itself when an account is suspended or the match ends).
create or replace function public.couple_end_internal(p_couple uuid, p_by uuid)
returns void language sql security definer set search_path = '' as $$
  update public.couples
     set status = 'ended', ended_at = now(), ended_by = p_by,
         memories_keep_until = case when started_at is not null
                                    then now() + make_interval(days => (public.setting('couple_keep_days', '30'::jsonb))::int) end
   where id = p_couple and status in ('requested', 'active')
$$;
revoke execute on function public.couple_end_internal(uuid, uuid) from public, anon, authenticated;

create or replace function public.end_couples_on_account_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_c uuid;
begin
  for v_c in select id from public.couples where status in ('requested', 'active') and new.id in (user_a, user_b) loop
    perform public.couple_end_internal(v_c, null);
  end loop;
  return null;
end;
$$;
revoke execute on function public.end_couples_on_account_change() from public, anon, authenticated;
create trigger profiles_end_couples after update of account_status on public.profiles
  for each row when (old.account_status = 'active' and new.account_status <> 'active')
  execute function public.end_couples_on_account_change();

create or replace function public.end_couples_on_match_end()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_c uuid;
begin
  for v_c in select id from public.couples where status in ('requested', 'active') and match_id = new.id loop
    perform public.couple_end_internal(v_c, null);
  end loop;
  return null;
end;
$$;
revoke execute on function public.end_couples_on_match_end() from public, anon, authenticated;
create trigger matches_end_couples after update of ended_at on public.matches
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function public.end_couples_on_match_end();

-- 4. Access to the private space ------------------------------------------------------------------------
create or replace function public.couple_can_write(p_couple uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.couples c
                  where c.id = p_couple and c.status = 'active' and auth.uid() in (c.user_a, c.user_b))
$$;

-- Read: while active, and for the keep window after it ended (not for a couple that never started).
create or replace function public.couple_can_read(p_couple uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.couples c
                  where c.id = p_couple and auth.uid() in (c.user_a, c.user_b)
                    and (c.status = 'active'
                         or (c.status = 'ended' and c.started_at is not null and c.purged_at is null
                             and c.memories_keep_until > now())))
$$;
revoke execute on function public.couple_can_write(uuid), public.couple_can_read(uuid) from public, anon;
grant execute on function public.couple_can_write(uuid), public.couple_can_read(uuid) to authenticated;

alter table public.couples enable row level security;
alter table public.couple_notes enable row level security;
alter table public.couple_memories enable row level security;
alter table public.couple_dates enable row level security;
alter table public.couple_file_purge enable row level security;
revoke all on public.couples, public.couple_notes, public.couple_memories, public.couple_dates, public.couple_file_purge
  from anon, authenticated;
grant select on public.couples to authenticated;
grant select, insert, delete on public.couple_notes to authenticated;
grant select, insert, delete on public.couple_memories to authenticated;
grant update (caption, memory_date) on public.couple_memories to authenticated;
grant select, insert, update, delete on public.couple_dates to authenticated;

-- The two people can see their couple row (the chat card needs it). Nobody writes it directly.
create policy "members read couple" on public.couples for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));

create policy "members read notes" on public.couple_notes for select to authenticated
  using (public.couple_can_read(couple_id));
create policy "members add notes" on public.couple_notes for insert to authenticated
  with check (author_id = (select auth.uid()) and public.couple_can_write(couple_id));
create policy "authors delete notes" on public.couple_notes for delete to authenticated
  using (author_id = (select auth.uid()) and public.couple_can_write(couple_id));

create policy "members read memories" on public.couple_memories for select to authenticated
  using (public.couple_can_read(couple_id));
create policy "members add memories" on public.couple_memories for insert to authenticated
  with check (author_id = (select auth.uid()) and public.couple_can_write(couple_id));
create policy "authors edit memories" on public.couple_memories for update to authenticated
  using (author_id = (select auth.uid()) and public.couple_can_write(couple_id))
  with check (author_id = (select auth.uid()) and public.couple_can_write(couple_id));
create policy "authors delete memories" on public.couple_memories for delete to authenticated
  using (author_id = (select auth.uid()) and public.couple_can_write(couple_id));

create policy "members read dates" on public.couple_dates for select to authenticated
  using (public.couple_can_read(couple_id));
create policy "members add dates" on public.couple_dates for insert to authenticated
  with check (created_by = (select auth.uid()) and public.couple_can_write(couple_id));
create policy "members edit dates" on public.couple_dates for update to authenticated
  using (public.couple_can_write(couple_id)) with check (public.couple_can_write(couple_id));
create policy "members delete dates" on public.couple_dates for delete to authenticated
  using (public.couple_can_write(couple_id));
-- couple_file_purge: no policy at all.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.couples, public.couple_notes;
  end if;
exception when duplicate_object then null;
end $$;

-- 5. Storage: couple-memories/{couple_id}/{uuid}.webp ---------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('couple-memories', 'couple-memories', false, 2097152, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

-- storage_owner() reads the first folder of the path as a uuid: here that folder is the couple.
create policy "couple memories: members read" on storage.objects for select to authenticated
  using (bucket_id = 'couple-memories' and public.couple_can_read(public.storage_owner(name)));
create policy "couple memories: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'couple-memories' and public.couple_can_write(public.storage_owner(name)));
create policy "couple memories: members delete" on storage.objects for delete to authenticated
  using (bucket_id = 'couple-memories' and public.couple_can_write(public.storage_owner(name)));
-- Staff can open a photo only if a report froze it as evidence.
create policy "couple memories: staff read reported" on storage.objects for select to authenticated
  using (bucket_id = 'couple-memories' and public.is_staff()
         and exists (select 1 from public.report_evidence e where (e.couple -> 'paths') ? name));

-- 6. Chat: the "make it official" card --------------------------------------------------------------------
alter table public.messages add column couple_id uuid references public.couples (id) on delete cascade;

alter table public.messages drop constraint messages_content_check;
alter table public.messages add constraint messages_content_check check (
     (kind = 'text'    and body is not null and char_length(btrim(body)) between 1 and 1000 and sticker is null)
  or (kind = 'sticker' and body is null and sticker ~ '^[a-z0-9_-]{1,32}$')
  or (kind = 'starter' and body is not null and starter_id is not null and sticker is null)
  or (kind = 'meetup'  and body is null and sticker is null and starter_id is null and plan_id is not null)
  or (kind in ('game_invite', 'game_result') and body is not null and char_length(btrim(body)) between 1 and 1000
      and sticker is null and starter_id is null and game_session_id is not null)
  or (kind = 'couple_request' and body is not null and sticker is null and starter_id is null and couple_id is not null)
);
alter table public.messages add constraint messages_couple_only check (couple_id is null or kind = 'couple_request');

drop policy "members send" on public.messages;
create policy "members send" on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and kind not in ('meetup', 'game_invite', 'game_result', 'couple_request')
    and read_at is null
    and public.is_match_member(match_id)
    and public.is_in_good_standing((select auth.uid()))
  );

-- 7. Functions ---------------------------------------------------------------------------------------------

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

  insert into public.messages (match_id, sender_id, kind, body, couple_id)
  values (p_match, v_me, 'couple_request', 'Asked to make it official', v_c.id);
  return to_jsonb(v_c);
end;
$$;

create or replace function public.respond_couple(p_couple uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_c  public.couples;
begin
  select * into v_c from public.couples where id = p_couple for update;
  if not found or v_me not in (v_c.user_a, v_c.user_b) then
    raise exception 'This isn''t available' using errcode = 'P0002';
  end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do this right now' using errcode = '42501';
  end if;
  if v_c.requested_by = v_me then
    raise exception 'The other person answers this' using errcode = 'P0001', hint = 'couple_closed';
  end if;
  if v_c.status <> 'requested' then
    raise exception 'This request is no longer open' using errcode = 'P0001', hint = 'couple_closed';
  end if;
  if not public.is_match_member(v_c.match_id) then
    raise exception 'This conversation has ended' using errcode = 'P0002';
  end if;

  if p_accept then
    update public.couples set status = 'active', started_at = now() where id = p_couple returning * into v_c;
  else
    -- Never started, so no pause and nothing to keep.
    update public.couples set status = 'ended', ended_at = now(), ended_by = v_me where id = p_couple returning * into v_c;
  end if;
  return to_jsonb(v_c);
end;
$$;

-- Either person can end it, alone. The requester can also withdraw a request that hasn't been answered.
create or replace function public.end_couple(p_couple uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_c  public.couples;
begin
  select * into v_c from public.couples where id = p_couple for update;
  if not found or v_me not in (v_c.user_a, v_c.user_b) then
    raise exception 'This isn''t available' using errcode = 'P0002';
  end if;
  perform public.couple_end_internal(p_couple, v_me);
  select * into v_c from public.couples where id = p_couple;
  return to_jsonb(v_c);
end;
$$;

-- Just enough for the tab bar and the chat card: is there an open couple, and which chat is it?
create or replace function public.get_couple_status()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('couple_id', c.id, 'status', c.status, 'match_id', c.match_id,
                            'requested_by', c.requested_by, 'started_at', c.started_at)
  from public.couples c
  where c.status in ('requested', 'active') and auth.uid() in (c.user_a, c.user_b)
  limit 1
$$;

-- The Us home. With no argument: the caller's active couple. With an id: that couple, while it can still be read.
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
  select x.body, x.created_at, x.kind into v_fm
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

-- Someone in a couple has an empty feed, and Today sends them to Us.
create or replace function public.get_daily_feed()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := auth.uid();
  v_today  date;
  v_cards  jsonb;
  v_total  int;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  if not public.is_in_good_standing(v_me) then
    return jsonb_build_object(
      'state', 'not_eligible',
      'verification_status', (select verification_status from public.profiles where id = v_me),
      'cards', '[]'::jsonb);
  end if;

  if exists (select 1 from public.couples c where c.status = 'active' and v_me in (c.user_a, c.user_b)) then
    return jsonb_build_object('state', 'in_couple', 'cards', '[]'::jsonb);
  end if;

  v_today := public.campus_today((select campus_id from public.profiles where id = v_me));

  select count(*) into v_total
  from public.daily_suggestions where user_id = v_me and for_date = v_today;

  select coalesce(jsonb_agg(jsonb_build_object(
           'suggestion_id', ds.id,
           'rank',          ds.rank,
           'reasons',       ds.reasons,
           'profile',       public.profile_card(v_me, ds.suggested_id, true)
         ) order by ds.rank), '[]'::jsonb)
    into v_cards
  from public.daily_suggestions ds
  where ds.user_id = v_me
    and ds.for_date = v_today
    and ds.decided_at is null
    and public.is_discoverable(ds.suggested_id)
    and not public.is_blocked_or_hidden(v_me, ds.suggested_id);

  update public.daily_suggestions
     set seen_at = now()
   where user_id = v_me and for_date = v_today and seen_at is null;

  return jsonb_build_object(
    'state',     case when jsonb_array_length(v_cards) = 0 then 'caught_up' else 'ready' end,
    'for_date',  v_today,
    'total',     v_total,
    'remaining', jsonb_array_length(v_cards),
    'cards',     v_cards);
end;
$$;

-- 8. Reports keep a couple's notes and memories ---------------------------------------------------------------
-- Same function as before (see 20261106000000_message_replies.sql), plus: when the chat is included and the two
-- people are, or just were, a couple, their notes and memory captions are frozen with it. Photo paths are
-- listed so staff can open exactly those photos and no others.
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
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_reported is null or p_reported = v_me then
    raise exception 'Choose who you''re reporting' using errcode = 'P0001';
  end if;

  select * into v_cat from public.report_categories where id = p_category_id and is_active;
  if not found then raise exception 'Choose a reason' using errcode = 'P0001'; end if;

  -- the match (active or ended) between the two of you, if any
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
                              details, include_chat, also_block, severity)
  values (v_me, p_reported, v_cat.id, p_source, v_match,
          nullif(btrim(p_details), ''), p_include_chat, p_also_block, v_cat.default_severity)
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
  end if;

  insert into public.report_evidence (report_id, messages, reported_profile, couple)
  values (
    v_id,
    case when p_include_chat and v_match is not null then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'from', case when x.sender_id = v_me then 'reporter' else 'reported' end,
               'kind', x.kind, 'body', x.body, 'sticker', x.sticker, 'reply_to', x.reply_to,
               'at', x.created_at)
             order by x.created_at)
      from (select * from public.messages where match_id = v_match
            order by created_at desc limit 100) x
    ), '[]'::jsonb) else '[]'::jsonb end,
    public.profile_card(v_me, p_reported, true),
    v_evidence
  );

  if p_also_block then
    insert into public.blocks (blocker_id, blocked_id) values (v_me, p_reported)
    on conflict do nothing;
  end if;

  return jsonb_build_object('report_id', v_id, 'ref', v_ref, 'blocked', p_also_block);
end;
$$;

-- 9. Clean-up --------------------------------------------------------------------------------------------------
-- A memory frozen in an open report is kept (row and file) until the report is closed.
create or replace function public.couple_memory_in_open_report(p_path text)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_path is not null and exists (
    select 1 from public.report_evidence e join public.reports r on r.id = e.report_id
     where r.status in ('open', 'in_review') and (e.couple -> 'paths') ? p_path)
$$;
revoke execute on function public.couple_memory_in_open_report(text) from public, anon, authenticated;

create or replace function public.purge_expired_couples()
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int := 0;
begin
  -- 1. queue the photo files of memories that are about to go
  insert into public.couple_file_purge (path)
  select m.storage_path
    from public.couple_memories m join public.couples c on c.id = m.couple_id
   where c.status = 'ended' and c.memories_keep_until < now() and c.purged_at is null
     and m.kind = 'photo' and not public.couple_memory_in_open_report(m.storage_path)
  on conflict do nothing;

  -- 2. delete the content
  delete from public.couple_memories m using public.couples c
   where c.id = m.couple_id and c.status = 'ended' and c.memories_keep_until < now() and c.purged_at is null
     and not public.couple_memory_in_open_report(m.storage_path);
  delete from public.couple_notes n using public.couples c
   where c.id = n.couple_id and c.status = 'ended' and c.memories_keep_until < now() and c.purged_at is null;
  delete from public.couple_dates d using public.couples c
   where c.id = d.couple_id and c.status = 'ended' and c.memories_keep_until < now() and c.purged_at is null;

  -- 3. a couple is finished once nothing of it is left (a frozen report photo keeps it open a little longer)
  update public.couples c set purged_at = now()
   where c.status = 'ended' and c.memories_keep_until < now() and c.purged_at is null
     and not exists (select 1 from public.couple_memories m where m.couple_id = c.id);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Old unanswered requests close by themselves after 7 days, then the keep window clean-up runs.
create or replace function public.couples_maintenance()
returns void language plpgsql security definer set search_path = '' as $$
declare v_c uuid;
begin
  for v_c in select id from public.couples where status = 'requested' and created_at < now() - interval '7 days' loop
    perform public.couple_end_internal(v_c, null);
  end loop;
  perform public.purge_expired_couples();
end;
$$;
revoke execute on function public.purge_expired_couples(), public.couples_maintenance() from public, anon, authenticated;

do $outer$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron unavailable here (%). Enable it, then schedule couples_maintenance() hourly.', sqlerrm;
    return;
  end;
  perform cron.schedule('couples-maintenance', '40 * * * *', 'select public.couples_maintenance()');
  -- Tells the send-push Edge Function to remove the queued photo files (it does nothing until it's set up).
  perform cron.schedule('couples-purge-files', '50 3 * * *', $$select public.push_call('{"job": "purge_couple_files"}'::jsonb)$$);
end
$outer$;

revoke execute on function
  public.request_couple(uuid), public.respond_couple(uuid, boolean), public.end_couple(uuid),
  public.get_couple_status(), public.get_couple_home(uuid), public.get_daily_feed()
from public, anon, authenticated;
grant execute on function
  public.request_couple(uuid), public.respond_couple(uuid, boolean), public.end_couple(uuid),
  public.get_couple_status(), public.get_couple_home(uuid), public.get_daily_feed()
to authenticated;
