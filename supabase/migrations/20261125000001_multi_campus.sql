-- Kupeed · multi-campus, step 2 of 4: campuses, per-campus settings, staff scoping, status rules.
--
-- 1. campuses get a short name, city, status (requested, setting_up, prelaunch, live, paused), per-campus settings
--    and a stored (not applied) theme. Nile becomes 'live'.
-- 2. setting(campus, key, default): the campus override first, then the app-wide setting. Only three settings
--    (plus the invite quota) can be overridden, and never the age limits.
-- 3. Only 'live' campuses are discoverable or get daily suggestions. Paused hides everyone there. A campus that
--    is requested or being set up can't sign people up. Prelaunch lets invite-code students in, hidden until live.
-- 4. Staff scoping: staff_campuses says which campuses a moderator, safety lead, verifier or campus rep can see.
--    Admins see all. It is enforced with RESTRICTIVE policies on top of the existing ones (so none of the old
--    policies change) and inside the staff functions. A campus representative is NOT covered by is_staff() or
--    require_staff() unless a function names the role, so nothing that used to be staff-only opens up to reps.
-- 5. Every change to a campus, hall, course, meetup spot, event, poll or daily question, or to a staff member's
--    campuses, made by a signed-in person is written to the audit log.
-- Next: 20261125000002_campus_admin.sql (admin functions, invite codes, applications).

-- ---------------------------------------------------------------------
-- 1. Campuses
-- ---------------------------------------------------------------------
alter table public.campuses
  add column short_name text,
  add column city       text,
  add column status     text  not null default 'setting_up'
    check (status in ('requested', 'setting_up', 'prelaunch', 'live', 'paused')),
  add column settings   jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  add column theme      jsonb not null default '{}'::jsonb check (jsonb_typeof(theme) = 'object');

update public.campuses set status = case when is_active then 'live' else 'setting_up' end;
update public.campuses set short_name = name where short_name is null;
update public.campuses set short_name = 'Nile', city = 'Abuja', status = 'live' where slug = 'nile';

alter table public.campuses alter column short_name set not null;
alter table public.campuses add constraint campuses_short_name_len check (char_length(btrim(short_name)) between 1 and 30);
create unique index campuses_short_name_uq on public.campuses (lower(short_name));

-- is_active is kept in step with status (nothing reads it any more; it is only here so an old reader can't disagree).
create or replace function public.campus_sync_active()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.is_active := (new.status = 'live');
  return new;
end;
$$;
create trigger campuses_sync_active before insert or update of status on public.campuses
  for each row execute function public.campus_sync_active();

-- What may be stored on a campus. Per-campus settings are a short list; the age limits are never one of them.
create or replace function public.guard_campus()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_levels constant text[] := array['100L', '200L', '300L', '400L', '500L', 'PG'];
  k text;
  v jsonb;
  d text;
begin
  new.short_name := coalesce(nullif(btrim(new.short_name), ''), btrim(new.name));
  new.city := nullif(btrim(new.city), '');
  new.email_domains := coalesce((select array_agg(distinct lower(btrim(x))) from unnest(new.email_domains) x where btrim(x) <> ''), '{}');
  foreach d in array new.email_domains loop
    if d !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
      raise exception '"%" isn''t a valid email domain', d using errcode = 'P0001', hint = 'bad_domain';
    end if;
  end loop;
  if exists (select 1 from public.campuses o where o.id <> new.id and o.email_domains && new.email_domains) then
    raise exception 'Another school already uses one of those email domains' using errcode = 'P0001', hint = 'domain_taken';
  end if;

  for k, v in select key, value from jsonb_each(new.settings) loop
    if k = 'allowed_year_levels' then
      if jsonb_typeof(v) <> 'array' or exists (
           select 1 from jsonb_array_elements(v) e
            where jsonb_typeof(e) <> 'string' or not ((e #>> '{}') = any (v_levels))) then
        raise exception 'Year levels must be a list of 100L, 200L, 300L, 400L, 500L or PG' using errcode = 'P0001';
      end if;
    elsif k = 'verification_sla_hours' then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::int not between 1 and 720 then
        raise exception 'Review time must be 1 to 720 hours' using errcode = 'P0001';
      end if;
    elsif k = 'daily_suggestions' then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::int not between 1 and 10 then
        raise exception 'Daily suggestions must be 1 to 10' using errcode = 'P0001';
      end if;
    elsif k = 'invite_quota' then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]+$' or (v #>> '{}')::int not between 1 and 500 then
        raise exception 'Invite quota must be 1 to 500' using errcode = 'P0001';
      end if;
    else
      raise exception 'That setting can''t be set per campus' using errcode = 'P0001';
    end if;
  end loop;

  -- The theme is stored for later; it is not applied in the app.
  for k, v in select key, value from jsonb_each(new.theme) loop
    if k in ('primary', 'accent') then
      if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^#[0-9a-fA-F]{6}$' then
        raise exception 'Colors must look like #1a2b3c' using errcode = 'P0001';
      end if;
    elsif k = 'logo_url' then
      if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^https://[^\s]{4,250}$' then
        raise exception 'The logo must be a link starting with https://' using errcode = 'P0001';
      end if;
    else
      raise exception 'Unknown theme field' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end;
$$;
create trigger campuses_guard before insert or update on public.campuses
  for each row execute function public.guard_campus();

-- ---------------------------------------------------------------------
-- 2. Settings: the campus first, then the app-wide value
-- ---------------------------------------------------------------------
create or replace function public.setting(p_campus uuid, p_key text, p_default jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select c.settings -> p_key from public.campuses c where c.id = p_campus),
                  (select value from public.app_settings where key = p_key),
                  p_default)
$$;
revoke all on function public.setting(uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.campus_live(p_campus uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campuses where id = p_campus and status = 'live')
$$;
revoke all on function public.campus_live(uuid) from public, anon, authenticated;

create or replace function public.campus_of(p_user uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select campus_id from public.profiles where id = p_user
$$;
revoke all on function public.campus_of(uuid) from public, anon, authenticated;

create or replace function public.year_level_allowed(p_level public.year_level, p_campus uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_level is not null and exists (
    select 1
    from jsonb_array_elements_text(public.setting(p_campus, 'allowed_year_levels', '["300L","400L","500L","PG"]'::jsonb)) l
    where l = p_level::text)
$$;
revoke all on function public.year_level_allowed(public.year_level, uuid) from public, anon, authenticated;

-- App-wide switches for this phase (an admin can flip them in Settings later).
insert into public.app_settings (key, value) values
  ('school_email_verifies',   'false'),   -- a typed school email no longer verifies anyone: invite codes do
  ('id_verification_enabled', 'false')    -- the student-ID upload is switched off for now
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 3. Which campus an email belongs to, and which campus counts as the default
-- ---------------------------------------------------------------------
-- A school email finds its campus once the school is open, about to open, or paused. A school that is only
-- requested or being set up is not matched (those people use the waitlist).
create or replace function public.campus_for_email(p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id
  from public.campuses c, unnest(c.email_domains) as d(domain)
  where c.status in ('live', 'prelaunch', 'paused')
    and p_email is not null
    and (lower(split_part(p_email, '@', 2)) = lower(d.domain)
         or lower(split_part(p_email, '@', 2)) like '%.' || lower(d.domain))
  limit 1
$$;

create or replace function public.default_campus_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.campuses where status = 'live' order by created_at limit 1
$$;

-- Reports and the audit log know their campus (added here because the scoping functions below read them).
alter table public.reports            add column campus_id uuid references public.campuses (id) on delete set null,
                                      add column escalated_at timestamptz,
                                      add column escalated_by uuid references public.staff (user_id) on delete set null;
alter table public.moderation_actions add column campus_id uuid references public.campuses (id) on delete set null;

-- ---------------------------------------------------------------------
-- 4. Staff scoping
-- ---------------------------------------------------------------------
create table public.staff_campuses (
  staff_id   uuid not null references public.staff (user_id) on delete cascade,
  campus_id  uuid not null references public.campuses (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (staff_id, campus_id)
);
create index staff_campuses_campus_idx on public.staff_campuses (campus_id);
alter table public.staff_campuses enable row level security;
revoke all on public.staff_campuses from anon, authenticated;
grant select, insert, delete on public.staff_campuses to authenticated;
create policy "own campuses"  on public.staff_campuses for select to authenticated
  using (staff_id = (select auth.uid()) or public.is_staff(array['admin']::public.staff_role[]));
create policy "admin manage"  on public.staff_campuses for all to authenticated
  using (public.is_staff(array['admin']::public.staff_role[]))
  with check (public.is_staff(array['admin']::public.staff_role[]));

-- Every staff member can read their own row (a campus rep is not covered by the old "staff read" policy).
create policy "own staff row" on public.staff for select to authenticated using (user_id = (select auth.uid()));

-- "Staff" without a list of roles means the original four roles. A campus rep only counts where a function or a
-- policy names campus_rep, so nothing written before reps existed opens up to them.
create or replace function public.is_staff(p_roles public.staff_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.is_active
      and (case when p_roles is null then s.role <> 'campus_rep' else s.role = any (p_roles) end)
  )
$$;

create or replace function public.require_staff(p_roles public.staff_role[] default null)
returns public.staff language plpgsql stable security definer set search_path = '' as $$
declare v_staff public.staff;
begin
  select * into v_staff from public.staff
  where user_id = auth.uid() and is_active
    and (case when p_roles is null then role <> 'campus_rep' else role = any (p_roles) end);
  if not found then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  return v_staff;
end;
$$;

-- Any active staff member, reps included. The scoping policies use this.
create or replace function public.is_staff_any()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff s where s.user_id = auth.uid() and s.is_active)
$$;

-- Can the signed-in staff member see this campus? Admins see all. Everyone else needs it in staff_campuses.
-- No campus (null) means "not at any campus": only admins.
create or replace function public.staff_sees_campus(p_campus uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.is_active
      and (s.role = 'admin'
           or (p_campus is not null
               and exists (select 1 from public.staff_campuses sc where sc.staff_id = s.user_id and sc.campus_id = p_campus)))
  )
$$;

create or replace function public.staff_sees_user(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.staff_sees_campus(public.campus_of(p_user))
$$;

create or replace function public.staff_sees_report(p_report uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.staff_sees_campus((select campus_id from public.reports where id = p_report))
$$;

-- Can that staff member (not necessarily me) see this campus? For assigning a report to someone.
create or replace function public.staff_user_sees_campus(p_staff uuid, p_campus uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = p_staff and s.is_active
      and (s.role = 'admin'
           or (p_campus is not null
               and exists (select 1 from public.staff_campuses sc where sc.staff_id = s.user_id and sc.campus_id = p_campus)))
  )
$$;

-- The campuses I may look at: one I ask for (refused if it isn't mine), else all of them for an admin, else mine.
create or replace function public.staff_campus_ids(p_campus uuid default null)
returns uuid[] language plpgsql stable security definer set search_path = '' as $$
declare v_role public.staff_role;
begin
  select role into v_role from public.staff where user_id = auth.uid() and is_active;
  if v_role is null then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;
  if p_campus is not null then
    if not public.staff_sees_campus(p_campus) then
      raise exception 'You don''t have permission to do that' using errcode = '42501';
    end if;
    return array[p_campus];
  end if;
  if v_role = 'admin' then
    return coalesce(array(select id from public.campuses), '{}');
  end if;
  return coalesce(array(select campus_id from public.staff_campuses where staff_id = auth.uid()), '{}');
end;
$$;

-- require_staff, plus: the role must be allowed and the campus must be one I can see.
create or replace function public.require_staff_for(p_campus uuid, p_roles public.staff_role[] default null)
returns public.staff language plpgsql stable security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(p_roles);
begin
  if not public.staff_sees_campus(p_campus) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  return v_staff;
end;
$$;

revoke all on function public.is_staff_any(), public.staff_sees_campus(uuid), public.staff_sees_user(uuid),
  public.staff_sees_report(uuid), public.staff_user_sees_campus(uuid, uuid), public.staff_campus_ids(uuid),
  public.require_staff_for(uuid, public.staff_role[]) from public, anon, authenticated;
-- Row-level security policies call these as the signed-in user, so those need execute. They only ever answer
-- "am I staff who may see this?", nothing about anyone else.
grant execute on function public.is_staff_any(), public.staff_sees_campus(uuid), public.staff_sees_user(uuid),
  public.staff_sees_report(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Reports and the audit log know their campus
-- ---------------------------------------------------------------------
update public.reports r set campus_id = coalesce(public.campus_of(r.reported_id), public.campus_of(r.reporter_id));
update public.moderation_actions m
   set campus_id = coalesce(public.campus_of(m.target_user_id), (select r.campus_id from public.reports r where r.id = m.report_id));
create index reports_campus_idx on public.reports (campus_id, status);
create index moderation_actions_campus_idx on public.moderation_actions (campus_id, created_at desc);

create or replace function public.reports_set_campus()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.campus_id := coalesce(new.campus_id, public.campus_of(new.reported_id), public.campus_of(new.reporter_id));
  return new;
end;
$$;
create trigger reports_set_campus before insert on public.reports
  for each row execute function public.reports_set_campus();

create or replace function public.actions_set_campus()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.campus_id := coalesce(new.campus_id, public.campus_of(new.target_user_id),
                            (select r.campus_id from public.reports r where r.id = new.report_id));
  return new;
end;
$$;
create trigger moderation_actions_set_campus before insert on public.moderation_actions
  for each row execute function public.actions_set_campus();

-- ---------------------------------------------------------------------
-- 6. Restrictive policies: staff only see their campuses
-- A RESTRICTIVE policy is ANDed with the existing ones, so nothing that already allows access changes: it can
-- only narrow it. Students pass every one of these (they are not staff).
-- ---------------------------------------------------------------------
create policy "campus scope" on public.profiles as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or id = (select auth.uid()) or public.staff_sees_campus(campus_id));
create policy "campus scope" on public.profile_private as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or user_id = (select auth.uid()) or public.staff_sees_user(user_id));
create policy "campus scope" on public.profile_photos as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or user_id = (select auth.uid()) or public.staff_sees_user(user_id));
create policy "campus scope" on public.profile_interests as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or user_id = (select auth.uid()) or public.staff_sees_user(user_id));
create policy "campus scope" on public.profile_prompts as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or user_id = (select auth.uid()) or public.staff_sees_user(user_id));
create policy "campus scope" on public.verification_requests as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or user_id = (select auth.uid()) or public.staff_sees_user(user_id));
create policy "campus scope" on public.matches as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or (select auth.uid()) in (user_a, user_b) or public.staff_sees_user(user_a));
create policy "campus scope" on public.blocks as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or blocker_id = (select auth.uid()) or public.staff_sees_user(blocker_id));
create policy "campus scope" on public.reports as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));
create policy "campus scope" on public.report_evidence as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_report(report_id));
create policy "campus scope" on public.report_attachments as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_report(report_id));
create policy "campus scope" on public.moderation_actions as restrictive for select to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));

-- Files: a staff member opens ID photos and report screenshots only for people at their campuses.
create policy "campus scope (staff)" on storage.objects as restrictive for select to authenticated
  using (bucket_id not in ('student-ids', 'report-evidence')
         or not (select public.is_staff_any())
         or public.storage_owner(name) = (select auth.uid())
         or public.staff_sees_user(public.storage_owner(name)));

-- Campus content: a staff member changes it only at their campuses (the same rule for reps, below).
create policy "campus scope" on public.halls          as restrictive for all to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id))
  with check (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));
create policy "campus scope" on public.courses        as restrictive for all to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id))
  with check (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));
create policy "campus scope" on public.meetup_spots   as restrictive for all to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id))
  with check (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));
create policy "campus scope" on public.campus_events  as restrictive for all to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id))
  with check (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));
create policy "campus scope" on public.social_polls   as restrictive for all to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id))
  with check (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));
create policy "campus scope" on public.daily_questions as restrictive for all to authenticated
  using (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id))
  with check (not (select public.is_staff_any()) or public.staff_sees_campus(campus_id));

-- Campus representatives: the content of their own campus, and nothing else directly. (Their reports, users,
-- invite codes and campus profile go through the functions in the next migration.)
create policy "reps manage halls" on public.halls for all to authenticated
  using (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id))
  with check (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id));
create policy "reps manage courses" on public.courses for all to authenticated
  using (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id))
  with check (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id));
create policy "reps manage spots" on public.meetup_spots for all to authenticated
  using (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id))
  with check (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id));
create policy "reps manage events" on public.campus_events for all to authenticated
  using (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id))
  with check (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id));
create policy "reps manage polls" on public.social_polls for all to authenticated
  using (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id))
  with check (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id));
create policy "reps manage questions" on public.daily_questions for all to authenticated
  using (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id))
  with check (public.is_staff(array['campus_rep']::public.staff_role[]) and public.staff_sees_campus(campus_id));
-- Screenshots a student attached to a report at the rep's campus.
create policy "report evidence: reps read" on storage.objects for select to authenticated
  using (bucket_id = 'report-evidence' and public.is_staff(array['campus_rep']::public.staff_role[])
         and public.staff_sees_user(public.storage_owner(name)));

-- ---------------------------------------------------------------------
-- 7. The audit log: every change a signed-in person makes to campus data
-- (Changes made straight in the SQL editor have no signed-in person and are not logged here.)
-- ---------------------------------------------------------------------
create or replace function public.audit_campus_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff;
  v_old   jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_new   jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_row   jsonb := coalesce(v_new, v_old);
  v_campus uuid;
  v_name  text;
begin
  if auth.uid() is null then return null; end if;
  if tg_op = 'UPDATE' and v_old = v_new then return null; end if;
  select * into v_staff from public.staff where user_id = auth.uid();

  v_campus := case when tg_table_name = 'campuses' then (v_row ->> 'id')::uuid
                   when tg_table_name = 'staff_campuses' then (v_row ->> 'campus_id')::uuid
                   else (v_row ->> 'campus_id')::uuid end;
  v_name := coalesce(v_row ->> 'name', v_row ->> 'title', v_row ->> 'question', v_row ->> 'slug', v_row ->> 'staff_id', '');

  insert into public.moderation_actions (actor_id, actor_name, action, note, campus_id, metadata)
  values (v_staff.user_id, coalesce(v_staff.display_name, 'System'), 'note',
          case tg_op when 'INSERT' then 'Added ' when 'UPDATE' then 'Changed ' else 'Removed ' end || tg_argv[0] || case when v_name <> '' then ': ' || left(v_name, 80) else '' end,
          v_campus,
          jsonb_build_object('table', tg_table_name, 'op', tg_op, 'before', v_old, 'after', v_new));
  return null;
end;
$$;
revoke all on function public.audit_campus_change() from public, anon, authenticated;

create trigger audit_campuses       after insert or update or delete on public.campuses       for each row execute function public.audit_campus_change('campus');
create trigger audit_halls          after insert or update or delete on public.halls          for each row execute function public.audit_campus_change('hall');
create trigger audit_courses        after insert or update or delete on public.courses        for each row execute function public.audit_campus_change('course');
create trigger audit_meetup_spots   after insert or update or delete on public.meetup_spots   for each row execute function public.audit_campus_change('meetup spot');
create trigger audit_campus_events  after insert or update or delete on public.campus_events  for each row execute function public.audit_campus_change('event');
create trigger audit_social_polls   after insert or update or delete on public.social_polls   for each row execute function public.audit_campus_change('poll');
create trigger audit_daily_questions after insert or update or delete on public.daily_questions for each row execute function public.audit_campus_change('daily question');
create trigger audit_staff_campuses after insert or delete on public.staff_campuses for each row execute function public.audit_campus_change('staff campus');

-- ---------------------------------------------------------------------
-- 8. Rules that depend on the campus
-- ---------------------------------------------------------------------
-- In good standing now also means: your campus is live, and your year level is open AT YOUR CAMPUS. Everything that
-- builds on it (discoverable, the feed, matching, chat, events) follows. A paused campus therefore goes quiet.
create or replace function public.is_in_good_standing(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.profile_private pp on pp.user_id = p.id
    where p.id = p_user
      and p.verification_status = 'verified'
      and p.onboarding_completed_at is not null
      and (p.account_status = 'active'
           or (p.account_status = 'suspended' and p.suspended_until <= now()))
      and pp.birth_date <= (current_date - interval '18 years')
      and public.campus_live(p.campus_id)
      and public.year_level_allowed(p.year_level, p.campus_id)
  )
$$;

-- Onboarding needs a campus, and the year level is checked against that campus.
create or replace function public.complete_onboarding()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me       uuid := auth.uid();
  v_p        public.profiles;
  v_birth    date;
  v_missing  text[] := '{}';
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  select * into v_p from public.profiles where id = v_me;
  select birth_date into v_birth from public.profile_private where user_id = v_me;

  if v_p.first_name is null              then v_missing := array_append(v_missing, 'first_name'); end if;
  if v_p.campus_id is null               then v_missing := array_append(v_missing, 'campus'); end if;
  if v_birth is null                     then v_missing := array_append(v_missing, 'birth_date'); end if;
  if v_p.gender is null                  then v_missing := array_append(v_missing, 'gender'); end if;
  if cardinality(v_p.show_me) = 0        then v_missing := array_append(v_missing, 'show_me'); end if;
  if v_p.intent is null                  then v_missing := array_append(v_missing, 'intent'); end if;
  if v_p.course_id is null               then v_missing := array_append(v_missing, 'course'); end if;
  if v_p.year_level is null              then v_missing := array_append(v_missing, 'year_level'); end if;
  if v_p.year_level is not null and not public.year_level_allowed(v_p.year_level, v_p.campus_id) then
    v_missing := array_append(v_missing, 'year_level_closed');
  end if;
  if (select count(*) from public.profile_photos where user_id = v_me and status = 'approved') < 2 then
    v_missing := array_append(v_missing, 'photos');
  end if;
  if (select count(*) from public.profile_prompts where user_id = v_me) < 2 then
    v_missing := array_append(v_missing, 'prompts');
  end if;
  if (select count(*) from public.profile_interests where user_id = v_me) < 1 then
    v_missing := array_append(v_missing, 'interests');
  end if;

  if cardinality(v_missing) > 0 then
    return jsonb_build_object('ok', false, 'missing', to_jsonb(v_missing));
  end if;

  update public.profiles
     set onboarding_completed_at = coalesce(onboarding_completed_at, now())
   where id = v_me;

  return jsonb_build_object('ok', true, 'verification_status', v_p.verification_status);
end;
$$;

create or replace function public.set_my_year_level(p_level public.year_level)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if exists (select 1 from public.profiles where id = v_me and onboarding_completed_at is not null) then
    raise exception 'Your year can''t be changed after setup. Contact support.' using errcode = 'P0001', hint = 'year_locked';
  end if;
  if not public.year_level_allowed(p_level, public.campus_of(v_me)) then
    raise exception 'Kupeed isn''t open to that year yet.' using errcode = 'P0001', hint = 'year_level_closed';
  end if;
  update public.profiles set year_level = p_level where id = v_me;
end;
$$;

-- What the app asks about the campus gate: the year rule at my campus, plus whether my campus is open.
create or replace function public.get_year_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_p  public.profiles;
  v_c  public.campuses;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into v_p from public.profiles where id = v_me;
  select * into v_c from public.campuses where id = v_p.campus_id;
  return jsonb_build_object(
    'allowed',    public.setting(v_p.campus_id, 'allowed_year_levels', '["300L","400L","500L","PG"]'::jsonb),
    'year_level', v_p.year_level,
    'closed',     v_p.onboarding_completed_at is not null and v_p.year_level is not null
                  and not public.year_level_allowed(v_p.year_level, v_p.campus_id),
    'waitlisted', exists (select 1 from public.year_level_waitlist w where w.user_id = v_me),
    'campus',     case when v_c.id is null then null
                       else jsonb_build_object('name', v_c.name, 'short_name', v_c.short_name, 'status', v_c.status) end,
    -- live | prelaunch | paused | setting_up | requested | none (no campus yet)
    'campus_state', coalesce(v_c.status, 'none')
  );
end;
$$;

-- Who I am, campus-wise: for the app's name for my school, its status and its security number.
create or replace function public.get_my_campus()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'short_name', c.short_name, 'city', c.city,
                            'status', c.status, 'security_phone', c.security_phone, 'timezone', c.timezone)
  from public.profiles p join public.campuses c on c.id = p.campus_id
  where p.id = auth.uid()
$$;
revoke execute on function public.get_my_campus() from public, anon;
grant  execute on function public.get_my_campus() to authenticated;

-- Before an account exists: is this school's email open? (No account details, only the school's state.)
create or replace function public.check_signup_email(p_email text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((
    select jsonb_build_object('status', case when c.status in ('requested', 'setting_up') then 'waitlist' else 'open' end,
                              'short_name', c.short_name)
    from public.campuses c, unnest(c.email_domains) as d(domain)
    where p_email is not null
      and (lower(split_part(p_email, '@', 2)) = lower(d.domain)
           or lower(split_part(p_email, '@', 2)) like '%.' || lower(d.domain))
    limit 1), jsonb_build_object('status', 'open'))
$$;
revoke execute on function public.check_signup_email(text) from public;
grant  execute on function public.check_signup_email(text) to anon, authenticated;

-- A new account no longer lands on a default campus: its campus comes from an invite code.
create or replace function public.handle_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.profiles (id, campus_id)
    values (new.id, public.campus_for_email(new.email))
    on conflict (id) do nothing;
    insert into public.profile_private (user_id) values (new.id) on conflict do nothing;
    insert into public.user_settings (user_id)   values (new.id) on conflict do nothing;

    if new.email is not null then
      if exists (select 1 from public.banned_identities
                 where identity_hash = public.email_hash(new.email)) then
        update public.profiles set account_status = 'banned' where id = new.id;
      end if;

      update public.hidden_profiles h
         set hidden_user_id = new.id
       where h.email_hash = public.email_hash(new.email)
         and h.hidden_user_id is null
         and h.owner_id <> new.id;
    end if;
  end if;

  if new.email is not null and new.email_confirmed_at is not null
     and (tg_op = 'INSERT' or old.email_confirmed_at is null or old.email is distinct from new.email) then
    perform public.apply_school_email_verification(new.id, new.email);
  end if;

  return new;
end;
$$;

-- A school email stops verifying anyone while invite codes are the way in (school_email_verifies = false).
create or replace function public.apply_school_email_verification(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_campus  uuid := public.campus_for_email(p_email);
  v_require boolean := coalesce((public.setting('require_id_verification', 'false'::jsonb)) #>> '{}', 'false')::boolean
                       or not coalesce((public.setting('school_email_verifies', 'true'::jsonb)) #>> '{}', 'true')::boolean;
begin
  if v_campus is null then
    return;
  end if;

  update public.profile_private set school_email = lower(p_email) where user_id = p_user;

  if v_require then
    update public.profiles set campus_id = v_campus where id = p_user and campus_id is null;
  else
    update public.profiles
       set campus_id = v_campus,
           verification_status = 'verified',
           verification_method = 'school_email',
           verified_at = now()
     where id = p_user
       and verification_status <> 'verified'
       and account_status <> 'banned';

    if found then
      update public.verification_requests
         set status = 'approved', reviewed_at = now(),
             reviewer_note_enc = public.moderation_encrypt('Superseded by school email verification')
       where user_id = p_user and status = 'pending';

      insert into public.verification_requests (user_id, method, school_email, status, reviewed_at)
      values (p_user, 'school_email', lower(p_email), 'approved', now());
    end if;
  end if;

  update public.hidden_profiles h
     set hidden_user_id = p_user
   where h.email_hash = public.email_hash(p_email)
     and h.hidden_user_id is null
     and h.owner_id <> p_user
     and not exists (select 1 from public.hidden_profiles x
                     where x.owner_id = h.owner_id and x.hidden_user_id = p_user);
end;
$$;

-- Daily suggestions: only live campuses, and each campus's own count.
create or replace function public.generate_daily_suggestions(
  p_per_user      int  default null,   -- null → app_settings.daily_suggestions (3)
  p_max_exposure  int  default 8,
  p_campus        uuid default null
)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_campus  record;
  v_user    record;
  v_under   record;
  v_slot    record;
  v_today   date;
  v_n       int;
  v_total   int := 0;
  v_per         int     := coalesce(p_per_user, (public.setting('daily_suggestions', '3'::jsonb))::int);
  v_min         int     := (public.setting('min_daily_exposure',  '3'::jsonb))::int;
  v_pass_days   int     := (public.setting('pass_resurface_days', '60'::jsonb))::int;
  v_boost       numeric := (public.setting('under_seen_boost',    '12'::jsonb))::numeric;
  v_target_7d   numeric := greatest(1, (public.setting('min_daily_exposure', '3'::jsonb))::int * 7);
  v_before      int;
begin
  create temp table if not exists _exposure (user_id uuid primary key, n int not null) on commit drop;
  create temp table if not exists _seen7    (user_id uuid primary key, n int not null) on commit drop;

  for v_campus in
    select id, timezone from public.campuses where status = 'live' and (p_campus is null or id = p_campus)
  loop
    v_today := (now() at time zone v_campus.timezone)::date;
    v_per := coalesce(p_per_user, (public.setting(v_campus.id, 'daily_suggestions', '3'::jsonb))::int);
    v_before := v_total;

    -- How often each student is being shown: today, and over the last 7 days.
    truncate pg_temp._exposure;
    insert into pg_temp._exposure (user_id, n)
    select suggested_id, count(*) from public.daily_suggestions
    where for_date = v_today group by suggested_id;

    truncate pg_temp._seen7;
    insert into pg_temp._seen7 (user_id, n)
    select suggested_id, count(*) from public.daily_suggestions
    where for_date > v_today - 7 and for_date <= v_today group by suggested_id;

    -- Pass 1: build each student's batch, in random order. Candidates are ranked by fit PLUS the
    -- under-seen boost: nobody-has-seen-them gets +v_boost, falling to 0 once they've been shown
    -- v_target_7d times this week. The boost is stored in score only, never in reasons.
    for v_user in
      select p.id
      from public.profiles p
      where p.campus_id = v_campus.id
        and public.is_discoverable(p.id)
        and not exists (select 1 from public.daily_suggestions d where d.user_id = p.id and d.for_date = v_today)
      order by random()
    loop
      insert into public.daily_suggestions (user_id, suggested_id, for_date, rank, score, reasons)
      select v_user.id, s.id, v_today,
             row_number() over (order by s.total desc, s.tiebreak),
             s.total, s.reasons
      from (
        select c.id, sc.score + bst.boost as total, sc.reasons, random() as tiebreak
        from public.profiles c
        cross join lateral public.suggestion_score(v_user.id, c.id) sc
        cross join lateral (
          select v_boost * greatest(0, 1 - coalesce((select s7.n from pg_temp._seen7 s7 where s7.user_id = c.id), 0) / v_target_7d) as boost
        ) bst
        where c.campus_id = v_campus.id
          and c.id <> v_user.id
          and public.suggestion_eligible(v_user.id, c.id, v_today, v_pass_days)
          and coalesce((select e.n from pg_temp._exposure e where e.user_id = c.id), 0) < p_max_exposure
        order by total desc, tiebreak
        limit v_per
      ) s;

      get diagnostics v_n = row_count;
      v_total := v_total + v_n;

      insert into pg_temp._exposure (user_id, n)
      select suggested_id, 1 from public.daily_suggestions
      where user_id = v_user.id and for_date = v_today
      on conflict (user_id) do update set n = pg_temp._exposure.n + 1;

      insert into pg_temp._seen7 (user_id, n)
      select suggested_id, 1 from public.daily_suggestions
      where user_id = v_user.id and for_date = v_today
      on conflict (user_id) do update set n = pg_temp._seen7.n + 1;
    end loop;

    -- Only when this run actually built someone's batch. A re-run that finds everyone already has theirs
    -- changes nothing, so it can never move a card out from under a student who is looking at their feed.
    if v_total > v_before then

    -- Pass 2: top up. Anyone still below the daily minimum is swapped into other students' feeds,
    -- replacing that feed's weakest card among those that can be spared: still unseen and
    -- undecided, and belonging to someone shown MORE than the minimum, so one under-seen student is
    -- never robbed to feed another. Feeds stay the same size. Where nobody eligible exists (for
    -- example a lopsided gender ratio), it simply isn't possible, and we leave it.
    for v_under in
      select p.id, coalesce(e.n, 0) as n
      from public.profiles p
      left join pg_temp._exposure e on e.user_id = p.id
      where p.campus_id = v_campus.id
        and public.is_discoverable(p.id)
        and coalesce(e.n, 0) < v_min
      order by coalesce(e.n, 0), random()
    loop
      for v_slot in
        select w.ds_id, w.viewer_id, w.old_id
        from (
          -- one candidate swap per feed: that student's weakest replaceable card
          select distinct on (ds.user_id)
                 ds.id as ds_id, ds.user_id as viewer_id, ds.suggested_id as old_id, old_e.n as old_n
          from public.daily_suggestions ds
          join pg_temp._exposure old_e on old_e.user_id = ds.suggested_id and old_e.n > v_min
          where ds.for_date = v_today
            and ds.decided_at is null
            and ds.seen_at is null
            and public.suggestion_eligible(ds.user_id, v_under.id, v_today, v_pass_days)
          order by ds.user_id, ds.score
        ) w
        order by w.old_n desc, random()
        -- how many more they need. (Someone shown zero times has NO row in _exposure, so the coalesce must
        -- wrap the subquery: inside it, "no row" stays NULL and the limit silently becomes 0.)
        limit greatest(0, v_min - coalesce((select e2.n from pg_temp._exposure e2 where e2.user_id = v_under.id), 0))
      loop
        update public.daily_suggestions ds
           set suggested_id = v_under.id,
               score   = sc.score,
               reasons = sc.reasons
          from public.suggestion_score(v_slot.viewer_id, v_under.id) sc
         where ds.id = v_slot.ds_id;

        update pg_temp._exposure set n = n - 1 where user_id = v_slot.old_id;
        update pg_temp._seen7    set n = n - 1 where user_id = v_slot.old_id;
        insert into pg_temp._exposure (user_id, n) values (v_under.id, 1)
          on conflict (user_id) do update set n = pg_temp._exposure.n + 1;
        insert into pg_temp._seen7 (user_id, n) values (v_under.id, 1)
          on conflict (user_id) do update set n = pg_temp._seen7.n + 1;
      end loop;
    end loop;

    -- A swapped-in card may fit better or worse than the others in that feed: put each feed back in order.
    update public.daily_suggestions ds
       set rank = r.rn
      from (select id, row_number() over (partition by user_id order by score desc, id) as rn
            from public.daily_suggestions where for_date = v_today) r
     where r.id = ds.id and ds.rank is distinct from r.rn;

    end if;
  end loop;

  return v_total;
end;
$$;

-- The verification screen's data: this campus's review time, whether ID upload is on, and the campus.
create or replace function public.get_my_verification()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status',      p.verification_status,
    'method',      p.verification_method,
    'verified_at', p.verified_at,
    'latest_request', (
      select jsonb_build_object('status', v.status, 'reject_reason', v.reject_reason,
                                'submitted_at', v.created_at, 'reviewed_at', v.reviewed_at)
      from public.verification_requests v
      where v.user_id = p.id
      order by v.created_at desc limit 1),
    'review_target_hours', public.setting(p.campus_id, 'verification_sla_hours', '24'::jsonb),
    'id_upload_enabled', coalesce((public.setting('id_verification_enabled', 'false'::jsonb)) #>> '{}', 'false')::boolean,
    'campus', (select jsonb_build_object('short_name', c.short_name, 'name', c.name, 'status', c.status)
                 from public.campuses c where c.id = p.campus_id)
  )
  from public.profiles p
  where p.id = auth.uid()
$$;

create or replace function public.submit_id_verification(p_id_image_path text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me  uuid := auth.uid();
  v_st  public.verification_status;
  v_id  uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not coalesce((public.setting('id_verification_enabled', 'false'::jsonb)) #>> '{}', 'false')::boolean then
    raise exception 'ID checks are paused for now. Ask your campus representative for an invite code.' using errcode = 'P0001', hint = 'id_paused';
  end if;
  if public.storage_owner(p_id_image_path) is distinct from v_me then
    raise exception 'Upload the ID to your own folder' using errcode = '42501';
  end if;

  select verification_status into v_st from public.profiles where id = v_me;
  if v_st = 'verified' then raise exception 'You''re already verified' using errcode = 'P0001'; end if;
  if v_st = 'pending'  then raise exception 'We''re already reviewing your ID' using errcode = 'P0001'; end if;
  if (select account_status from public.profiles where id = v_me) = 'banned' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  insert into public.verification_requests (user_id, method, id_image_path)
  values (v_me, 'student_id', p_id_image_path)
  returning id into v_id;

  update public.profiles
     set verification_status = 'pending', verification_method = 'student_id'
   where id = v_me;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Everyone who is staff today keeps working: they are assigned to the campus they have been working on
-- ---------------------------------------------------------------------
insert into public.staff_campuses (staff_id, campus_id)
select s.user_id, public.default_campus_id()
from public.staff s
where s.role <> 'admin' and public.default_campus_id() is not null
on conflict do nothing;
