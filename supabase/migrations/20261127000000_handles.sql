-- Kupeed · Handles: a short @name people can share in person, and an exact-match "Find by handle".
--
-- Handles must never become a directory. Lookup is exact only (no prefix, no list), rate limited, and every way a lookup can fail
-- (no such handle, finding turned off, paused, blocked, hidden, another campus, not in good standing) returns the same empty answer.
-- Students read other students only through RPCs; nothing here adds a table students can read.

-- ---------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------
alter table public.profiles
  add column handle            text,
  add column handle_changed_at timestamptz;

alter table public.profiles add constraint profiles_handle_format check (
  handle is null or (
    handle = lower(handle)
    and char_length(handle) between 3 and 20
    and handle ~ '^[a-z0-9_.]+$'
    and handle !~ '^\.' and handle !~ '\.$' and handle !~ '\.\.'
  )
);
create unique index profiles_handle_uq on public.profiles (handle) where handle is not null;

-- Students only ever change it through set_my_handle(); no column grant is added.

alter table public.user_settings add column findable_by_handle boolean not null default true;

-- ---------------------------------------------------------------------
-- 2. Reserved handles (exact, or "contains" for the ones that would be used to impersonate us or to abuse)
-- ---------------------------------------------------------------------
create table public.reserved_handles (
  handle     text primary key check (handle = lower(handle)),
  contains   boolean not null default false
);
alter table public.reserved_handles enable row level security;
revoke all on public.reserved_handles from public, anon, authenticated;

insert into public.reserved_handles (handle, contains) values
  ('kupeed', true), ('admin', true), ('official', true), ('moderator', true),
  ('support', false), ('safety', false), ('help', false), ('nile', false), ('staff', false), ('mod', false),
  ('team', false), ('security', false), ('trust', false), ('verify', false), ('verified', false), ('everyone', false), ('here', false),
  -- slurs and abuse: long, unambiguous ones match anywhere; short ones only exactly (so real names are not caught)
  ('nigger', true), ('nigga', true), ('faggot', true), ('retard', true), ('rapist', true), ('cunt', true), ('pedo', true),
  ('fag', false), ('rape', false), ('whore', false), ('slut', false), ('bitch', false), ('hoe', false)
on conflict do nothing;

-- ---------------------------------------------------------------------
-- 3. Rate limit log: who looked up how often (a small table, kept a day)
-- ---------------------------------------------------------------------
create table public.handle_lookups (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  kind       text not null check (kind in ('find', 'check', 'send')),
  target_id  uuid references public.profiles (id) on delete cascade,   -- set only for a lookup that found someone
  at         timestamptz not null default now()
);
create index handle_lookups_user_idx on public.handle_lookups (user_id, kind, at desc);
create index handle_lookups_seen_idx on public.handle_lookups (user_id, target_id, at desc) where target_id is not null;
alter table public.handle_lookups enable row level security;
revoke all on public.handle_lookups from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Helpers
-- ---------------------------------------------------------------------
create or replace function public.normalize_handle(p_handle text)
returns text language sql immutable set search_path = '' as $$
  select lower(btrim(regexp_replace(coalesce(p_handle, ''), '^\s*@', '')))
$$;
revoke execute on function public.normalize_handle(text) from public, anon, authenticated;

-- null when fine, otherwise a code the screens turn into calm words.
create or replace function public.handle_problem(p_handle text)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if p_handle is null or char_length(p_handle) < 3 then return 'too_short'; end if;
  if char_length(p_handle) > 20 then return 'too_long'; end if;
  if p_handle !~ '^[a-z0-9_.]+$' then return 'characters'; end if;
  if p_handle ~ '^\.' or p_handle ~ '\.$' or p_handle ~ '\.\.' then return 'dots'; end if;
  if exists (select 1 from public.reserved_handles r
              where r.handle = p_handle
                 or (r.contains and position(r.handle in replace(replace(p_handle, '_', ''), '.', '')) > 0)) then
    return 'unavailable';
  end if;
  return null;
end;
$$;
revoke execute on function public.handle_problem(text) from public, anon, authenticated;

-- Counts this person's recent calls of one kind and refuses past the limit; otherwise records the call and returns its id.
create or replace function public.handle_rate_check(p_user uuid, p_kind text, p_limit int)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  delete from public.handle_lookups where user_id = p_user and at < now() - interval '1 day';
  if (select count(*) from public.handle_lookups
       where user_id = p_user and kind = p_kind and at > now() - interval '1 hour') >= p_limit then
    raise exception 'Too many tries. Please wait a while and try again.' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  insert into public.handle_lookups (user_id, kind) values (p_user, p_kind) returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.handle_rate_check(uuid, text, int) from public, anon, authenticated;

-- Can I find / connect with this person by handle right now? One rule, used by search and by the connect step.
create or replace function public.handle_reachable(p_me uuid, p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_me is not null and p_target is not null and p_me <> p_target
     and public.is_in_good_standing(p_me)
     and public.is_discoverable(p_target)
     and coalesce((select s.findable_by_handle from public.user_settings s where s.user_id = p_target), true)
     and not public.is_blocked_or_hidden(p_me, p_target)
     and public.campus_of(p_me) is not distinct from public.campus_of(p_target)
$$;
revoke execute on function public.handle_reachable(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. A person you just found can show their photo to you for an hour (the photo bucket asks can_view_profile)
-- ---------------------------------------------------------------------
create or replace function public.can_view_profile(p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or p_target is null then false
    when p_target = auth.uid() then true
    when public.is_staff() then true
    else public.is_in_good_standing(auth.uid())
     and public.is_in_good_standing(p_target)
     and not public.is_blocked_or_hidden(auth.uid(), p_target)
     and (exists (select 1 from public.daily_suggestions ds
                  where ds.user_id = auth.uid() and ds.suggested_id = p_target
                    and ds.for_date >= current_date - 30)
          or public.active_match_id(auth.uid(), p_target) is not null
          or exists (select 1 from public.handle_lookups l
                      where l.user_id = auth.uid() and l.target_id = p_target and l.at > now() - interval '1 hour'))
  end
$$;

-- ---------------------------------------------------------------------
-- 6. RPCs
-- ---------------------------------------------------------------------
-- { available: bool, reason: null | too_short | too_long | characters | dots | unavailable }.
-- "taken" and "reserved" look the same on purpose. 60 checks an hour.
create or replace function public.check_handle_available(p_handle text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me  uuid := auth.uid();
  v_h   text := public.normalize_handle(p_handle);
  v_why text;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  perform public.handle_rate_check(v_me, 'check', 60);
  v_why := public.handle_problem(v_h);
  if v_why is null and exists (select 1 from public.profiles where handle = v_h and id <> v_me) then
    v_why := 'unavailable';
  end if;
  return jsonb_build_object('available', v_why is null, 'reason', v_why);
end;
$$;

-- Sets (or changes) my handle. Once every 30 days after the first time. Optionally sets "findable by handle" in the same step.
create or replace function public.set_my_handle(p_handle text, p_findable boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me  uuid := auth.uid();
  v_h   text := public.normalize_handle(p_handle);
  v_cur public.profiles;
  v_why text;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into v_cur from public.profiles where id = v_me;
  if not found or v_cur.account_status <> 'active' then
    raise exception 'Your account can''t do that right now' using errcode = '42501';
  end if;
  v_why := public.handle_problem(v_h);
  if v_why is not null then
    raise exception 'That handle can''t be used' using errcode = 'P0001', hint = case when v_why = 'unavailable' then 'unavailable' else 'invalid_handle' end;
  end if;

  if v_cur.handle is distinct from v_h then
    if v_cur.handle is not null and v_cur.handle_changed_at is not null and v_cur.handle_changed_at > now() - interval '30 days' then
      raise exception 'You can change your handle once every 30 days' using errcode = 'P0001', hint = 'too_soon';
    end if;
    begin
      update public.profiles set handle = v_h, handle_changed_at = now() where id = v_me;
    exception when unique_violation then
      raise exception 'That handle can''t be used' using errcode = 'P0001', hint = 'unavailable';
    end;
  end if;
  if p_findable is not null then
    update public.user_settings set findable_by_handle = p_findable, updated_at = now() where user_id = v_me;
  end if;
  return jsonb_build_object(
    'handle', v_h,
    'can_change_after', (select handle_changed_at + interval '30 days' from public.profiles where id = v_me));
end;
$$;

grant execute on function public.check_handle_available(text)   to authenticated;
grant execute on function public.set_my_handle(text, boolean)   to authenticated;
