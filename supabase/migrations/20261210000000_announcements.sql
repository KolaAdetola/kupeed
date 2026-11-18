-- =====================================================================
-- Announcements in the app: a banner on Today and Matches, and the read-only "Kupeed Team" chat.
--
-- An announcement is PUBLISHED (visible in the app) once scheduled_for has passed. sent_at now only means "the notification
-- part is done": an announcement without a notification gets sent_at straight away, so the push job never picks it up.
--   show_banner     the latest live one shows as a banner at the top of Today and Matches, for 14 days or until banner_until,
--                   until the student dismisses it (announcement_dismissals)
--   to_team_chat    it appears as a message in the pinned, read-only Kupeed Team conversation (team_chat_reads keeps each
--                   student's "read up to"; the Matches tab shows a dot for unread ones)
--   send_push       a notification through send-push, under each student's "Updates and safety" toggle and quiet hours
--   link_url/label  an optional button: an https:// link or a path inside the app
-- The Kupeed Team chat is NOT a match: it is not in matches or messages, can't be replied to, reported or unmatched, has no
-- games, and never counts toward match numbers or the match cap. Students read all of it only through the functions below.
-- Needs the send-push function redeployed (it skips send_push = false and opens the Team chat).
-- =====================================================================

alter table public.announcements
  add column if not exists show_banner   boolean not null default true,
  add column if not exists to_team_chat  boolean not null default true,
  add column if not exists send_push     boolean not null default true,
  add column if not exists link_url      text,
  add column if not exists link_label    text,
  add column if not exists banner_until  timestamptz;

alter table public.announcements
  add constraint announcements_somewhere check (show_banner or to_team_chat),
  add constraint announcements_link_url check (
    link_url is null
    or (char_length(link_url) <= 500 and link_url !~ '\s'
        and (link_url like 'https://%' or (link_url like '/%' and link_url not like '//%')))),
  add constraint announcements_link_label check (
    (link_label is null or char_length(btrim(link_label)) between 1 and 30)
    and (link_label is null or link_url is not null));

create index if not exists announcements_live_idx on public.announcements (campus_id, scheduled_for desc);

-- No notification wanted: the push part is done from the start, so no version of the push job ever sends it.
create or replace function public.announcement_push_done()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not new.send_push and new.sent_at is null then
    new.sent_at := new.scheduled_for;
  end if;
  return new;
end;
$$;
revoke execute on function public.announcement_push_done() from public, anon, authenticated;
drop trigger if exists announcements_push_done on public.announcements;
create trigger announcements_push_done before insert or update on public.announcements
  for each row execute function public.announcement_push_done();
update public.announcements set sent_at = scheduled_for where not send_push and sent_at is null;

-- The cron only wakes the push function when there's a notification to send.
create or replace function public.push_announcements_if_due()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.announcements where send_push and sent_at is null and scheduled_for <= now()) then
    perform public.push_call(jsonb_build_object('job', 'announcements'));
  end if;
end;
$$;
revoke execute on function public.push_announcements_if_due() from public, anon, authenticated;

-- Students no longer read the table directly (it was "sent rows of my campus"); the functions below are the way in.
drop policy if exists "campus read sent" on public.announcements;
-- Staff only reach the campuses they cover (rule 25), on top of the role policies.
drop policy if exists "campus scope" on public.announcements;
create policy "campus scope" on public.announcements as restrictive for all to authenticated
  using (public.staff_sees_campus(campus_id)) with check (public.staff_sees_campus(campus_id));

create table if not exists public.announcement_dismissals (
  user_id          uuid not null references public.profiles (id) on delete cascade,
  announcement_id  uuid not null references public.announcements (id) on delete cascade,
  dismissed_at     timestamptz not null default now(),
  primary key (user_id, announcement_id)
);
alter table public.announcement_dismissals enable row level security;  -- no policies: functions only
revoke all on public.announcement_dismissals from anon, authenticated;

create table if not exists public.team_chat_reads (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  read_at  timestamptz not null default now()
);
alter table public.team_chat_reads enable row level security;  -- no policies: functions only
revoke all on public.team_chat_reads from anon, authenticated;

-- When it went live: its time, or when it was saved if that was later (a time picked in the past still counts as new).
create or replace function public.announcement_at(a public.announcements)
returns timestamptz language sql immutable set search_path = '' as $$
  select greatest(a.scheduled_for, a.created_at)
$$;
revoke execute on function public.announcement_at(public.announcements) from public, anon, authenticated;

-- What a student sees of one announcement. Nothing about who wrote it.
create or replace function public.announcement_json(a public.announcements)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'title', a.title, 'body', a.body,
                            'link_url', a.link_url, 'link_label', a.link_label, 'at', public.announcement_at(a))
$$;
revoke execute on function public.announcement_json(public.announcements) from public, anon, authenticated;

-- From when a student's Team chat counts as unread: what they last read, or when they joined (older ones aren't "new").
create or replace function public.team_read_from(p_user uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce((select read_at from public.team_chat_reads where user_id = p_user),
                  (select created_at from public.profiles where id = p_user))
$$;
revoke execute on function public.team_read_from(uuid) from public, anon, authenticated;

create or replace function public.get_announcement_banner()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.announcement_json(a)
    from public.announcements a
   where auth.uid() is not null
     and a.campus_id = public.campus_of(auth.uid())
     and a.show_banner
     and a.scheduled_for <= now()
     and coalesce(a.banner_until, a.scheduled_for + interval '14 days') > now()
     and not exists (select 1 from public.announcement_dismissals d where d.user_id = auth.uid() and d.announcement_id = a.id)
   order by public.announcement_at(a) desc
   limit 1
$$;

create or replace function public.dismiss_announcement(p_announcement uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  insert into public.announcement_dismissals (user_id, announcement_id)
  select v_me, a.id from public.announcements a
   where a.id = p_announcement and a.campus_id = public.campus_of(v_me) and a.scheduled_for <= now()
  on conflict do nothing;
end;
$$;

-- The Kupeed Team conversation: published announcements for my campus, oldest first (the latest 50), and where I'd read to.
create or replace function public.get_team_chat()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'read_from', public.team_read_from(v_me),
    'messages', coalesce((
      select jsonb_agg(x.j order by x.at)
        from (select public.announcement_json(a) j, public.announcement_at(a) at
                from public.announcements a
               where a.campus_id = public.campus_of(v_me) and a.to_team_chat and a.scheduled_for <= now()
               order by public.announcement_at(a) desc limit 50) x), '[]'::jsonb));
end;
$$;

-- For the chat list row and the Matches tab dot: the latest message and how many are unread. Never more than that.
create or replace function public.get_team_chat_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me   uuid := auth.uid();
  v_from timestamptz;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  v_from := public.team_read_from(v_me);
  return (
    select jsonb_build_object(
             'last', (select jsonb_build_object('title', a.title, 'at', public.announcement_at(a))
                        from public.announcements a
                       where a.campus_id = public.campus_of(v_me) and a.to_team_chat and a.scheduled_for <= now()
                       order by public.announcement_at(a) desc limit 1),
             'unread', (select count(*)::int from public.announcements a
                         where a.campus_id = public.campus_of(v_me) and a.to_team_chat and a.scheduled_for <= now()
                           and public.announcement_at(a) > v_from)));
end;
$$;

create or replace function public.mark_team_chat_read()
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  insert into public.team_chat_reads (user_id, read_at) values (v_me, now())
  on conflict (user_id) do update set read_at = now();
end;
$$;

revoke execute on function public.get_announcement_banner()       from public, anon;
revoke execute on function public.dismiss_announcement(uuid)      from public, anon;
revoke execute on function public.get_team_chat()                 from public, anon;
revoke execute on function public.get_team_chat_summary()         from public, anon;
revoke execute on function public.mark_team_chat_read()           from public, anon;
grant execute on function public.get_announcement_banner()        to authenticated;
grant execute on function public.dismiss_announcement(uuid)       to authenticated;
grant execute on function public.get_team_chat()                  to authenticated;
grant execute on function public.get_team_chat_summary()          to authenticated;
grant execute on function public.mark_team_chat_read()            to authenticated;
