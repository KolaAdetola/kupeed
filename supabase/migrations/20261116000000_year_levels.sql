-- =====================================================================
-- Which year levels can use Kupeed.
--
--   allowed_year_levels                  ["300L","400L","500L","PG"]  who may use the app right now
--   year_advance_date                    "2027-09-01"                 when everyone moves up a level
--   require_id_for_restricted_levels     false                        flag IDs whose admission year matches a closed level
--
-- The database enforces it: a closed level is not "in good standing", so it's out of every feed, can't make
-- new matches and can't chat. Nobody is deleted. Only admins and safety leads can change the allowed levels,
-- and every change is written to the audit log. A student's year is locked after setup. The 18+ rule and its
-- trigger are not touched by this file.
--
-- NOTE: the default leaves out 100L and 200L, so anyone already at those levels is hidden as soon as this runs.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Settings, and who may change them
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('allowed_year_levels',              '["300L","400L","500L","PG"]'),
  ('year_advance_date',                '"2027-09-01"'),
  ('require_id_for_restricted_levels', 'false')
on conflict (key) do nothing;

-- Safety leads may change the allowed levels (admins already can change every setting).
create policy "leads manage year levels" on public.app_settings for all to authenticated
  using      (key = 'allowed_year_levels' and public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (key = 'allowed_year_levels' and public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));

-- Same guard as before (see 20261115000000_age_rules.sql) plus the new keys.
create or replace function public.guard_app_settings()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_levels constant text[] := array['100L', '200L', '300L', '400L', '500L', 'PG'];
  v_got    text[];
begin
  if tg_op = 'DELETE' then
    if old.key in ('min_age', 'max_age', 'allowed_year_levels') then
      raise exception 'That setting can''t be removed' using errcode = 'P0001';
    end if;
    return old;
  end if;

  if new.key = 'min_age' and new.value <> to_jsonb(18) then
    raise exception 'The minimum age is 18 and can''t be changed' using errcode = 'P0001';
  end if;
  if new.key = 'max_age' and not (jsonb_typeof(new.value) = 'number' and (new.value)::text::numeric between 19 and 99
                                  and (new.value)::text::numeric = trunc((new.value)::text::numeric)) then
    raise exception 'The maximum age has to be a whole number from 19 to 99' using errcode = 'P0001';
  end if;
  if new.key in ('require_id_verification', 'require_id_for_restricted_levels') and jsonb_typeof(new.value) <> 'boolean' then
    raise exception 'That setting is on or off' using errcode = 'P0001';
  end if;

  if new.key = 'allowed_year_levels' then
    -- people at the dashboard / SQL editor have no session; anyone signed in has to be an admin or safety lead
    if auth.uid() is not null and not public.is_staff(array['admin', 'safety_lead']::public.staff_role[]) then
      raise exception 'Only admins and safety leads can change who can join' using errcode = '42501';
    end if;
    if jsonb_typeof(new.value) <> 'array' then
      raise exception 'Allowed year levels must be a list' using errcode = 'P0001';
    end if;
    select coalesce(array_agg(x), '{}') into v_got from jsonb_array_elements_text(new.value) x;
    if cardinality(v_got) = 0 then
      raise exception 'At least one year level has to stay open' using errcode = 'P0001';
    end if;
    if exists (select 1 from unnest(v_got) x where x <> all (v_levels))
       or cardinality(v_got) <> (select count(distinct x) from unnest(v_got) x) then
      raise exception 'Year levels must be from 100L, 200L, 300L, 400L, 500L and PG, each once' using errcode = 'P0001';
    end if;
  end if;

  if new.key = 'year_advance_date' then
    begin
      if jsonb_typeof(new.value) <> 'string' or (new.value #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'x'; end if;
      perform (new.value #>> '{}')::date;
    exception when others then
      raise exception 'The year-advance date has to be a real date, like 2027-09-01' using errcode = 'P0001';
    end;
  end if;
  return new;
end;
$$;

-- Every change to who can join leaves a line in the audit log, whoever made it.
create or replace function public.audit_year_levels()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_before text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(case when tg_op = 'UPDATE' then old.value else '[]'::jsonb end) x), '{}');
  v_after  text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(new.value) x), '{}');
  v_closed text[] := array(select x from unnest(v_before) x where x <> all (v_after));
  v_hidden int    := (select count(*) from public.profiles p
                       where p.year_level::text = any (v_closed) and p.onboarding_completed_at is not null and p.account_status <> 'banned');
  v_staff  public.staff;
begin
  if tg_op = 'UPDATE' and old.value = new.value then
    return new;
  end if;
  select * into v_staff from public.staff where user_id = auth.uid();
  insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
  values (v_staff.user_id, coalesce(v_staff.display_name, 'Database'), 'note',
          'Changed who can join. Open year levels are now: ' || array_to_string(v_after, ', '),
          jsonb_build_object('setting', 'allowed_year_levels', 'before', to_jsonb(v_before), 'after', to_jsonb(v_after),
                             'users_hidden', v_hidden));
  return new;
end;
$$;

create trigger app_settings_year_levels_audit
  after insert or update on public.app_settings
  for each row when (new.key = 'allowed_year_levels')
  execute function public.audit_year_levels();


-- ---------------------------------------------------------------------
-- 2. The rule itself, in the database
-- ---------------------------------------------------------------------
create or replace function public.year_level_allowed(p_level public.year_level)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_level is not null and exists (
    select 1
    from jsonb_array_elements_text(public.setting('allowed_year_levels', '["300L","400L","500L","PG"]'::jsonb)) l
    where l = p_level::text)
$$;
revoke execute on function public.year_level_allowed(public.year_level) from public, anon, authenticated;

-- Same as before, plus: the student's year level has to be open. (The 18+ line is unchanged.)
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
      and public.year_level_allowed(p.year_level)
  )
$$;
-- is_discoverable() is "in good standing and not paused", so it picks the rule up from here.

-- Onboarding: a closed year level is reported like any other missing piece.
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
  if v_birth is null                     then v_missing := array_append(v_missing, 'birth_date'); end if;
  if v_p.gender is null                  then v_missing := array_append(v_missing, 'gender'); end if;
  if cardinality(v_p.show_me) = 0        then v_missing := array_append(v_missing, 'show_me'); end if;
  if v_p.intent is null                  then v_missing := array_append(v_missing, 'intent'); end if;
  if v_p.course_id is null               then v_missing := array_append(v_missing, 'course'); end if;
  if v_p.year_level is null              then v_missing := array_append(v_missing, 'year_level'); end if;
  if v_p.year_level is not null and not public.year_level_allowed(v_p.year_level) then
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


-- ---------------------------------------------------------------------
-- 3. Year level is locked after setup
-- Students can no longer write the column. Setting it during onboarding goes through this function, which
-- refuses once setup is done and refuses a closed level.
-- ---------------------------------------------------------------------
revoke update (year_level) on public.profiles from authenticated;

create or replace function public.set_my_year_level(p_level public.year_level)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if exists (select 1 from public.profiles where id = v_me and onboarding_completed_at is not null) then
    raise exception 'Your year can''t be changed after setup. Contact support.' using errcode = 'P0001', hint = 'year_locked';
  end if;
  if not public.year_level_allowed(p_level) then
    raise exception 'Kupeed isn''t open to that year yet.' using errcode = 'P0001', hint = 'year_level_closed';
  end if;
  update public.profiles set year_level = p_level where id = v_me;
end;
$$;
revoke execute on function public.set_my_year_level(public.year_level) from public, anon;
grant  execute on function public.set_my_year_level(public.year_level) to authenticated;


-- ---------------------------------------------------------------------
-- 4. What the student app needs to know, and "notify me when it opens"
-- ---------------------------------------------------------------------
create table public.year_level_waitlist (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.year_level_waitlist enable row level security;
create policy "own waitlist" on public.year_level_waitlist for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.year_level_waitlist from anon, authenticated;
grant select, insert, delete on public.year_level_waitlist to authenticated;

create or replace function public.get_year_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_p  public.profiles;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into v_p from public.profiles where id = v_me;
  return jsonb_build_object(
    'allowed',    public.setting('allowed_year_levels', '["300L","400L","500L","PG"]'::jsonb),
    'year_level', v_p.year_level,
    -- "closed" only for people who finished setup: someone still choosing their year just can't pick a closed one
    'closed',     v_p.onboarding_completed_at is not null and v_p.year_level is not null and not public.year_level_allowed(v_p.year_level),
    'waitlisted', exists (select 1 from public.year_level_waitlist w where w.user_id = v_me)
  );
end;
$$;
revoke execute on function public.get_year_status() from public, anon;
grant  execute on function public.get_year_status() to authenticated;


-- ---------------------------------------------------------------------
-- 5. Admin: how many people are at each level (for the "Turning off 200L hides N users" confirmation)
-- ---------------------------------------------------------------------
create or replace function public.admin_year_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin', 'safety_lead']::public.staff_role[]);
  return jsonb_build_object(
    'allowed', public.setting('allowed_year_levels', '["300L","400L","500L","PG"]'::jsonb),
    'counts', coalesce((
      select jsonb_object_agg(lvl, n) from (
        select year_level::text as lvl, count(*) as n from public.profiles
         where onboarding_completed_at is not null and account_status <> 'banned' and year_level is not null
         group by year_level) x), '{}'::jsonb),
    'waitlist', (select count(*) from public.year_level_waitlist)
  );
end;
$$;
revoke execute on function public.admin_year_overview() from public, anon;
grant  execute on function public.admin_year_overview() to authenticated;


-- ---------------------------------------------------------------------
-- 6. Everyone moves up a level at the start of each session
-- Runs daily (cron, below) and does something only on or after year_advance_date; it then moves that date on a
-- year. 100L..400L go up by one. 500L and PG stay where they are: the app doesn't know a course's length, so
-- graduating is left to the team. Moving up can bring someone into an open level.
-- ---------------------------------------------------------------------
create or replace function public.advance_year_levels()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_date  date := (public.setting('year_advance_date', '"2027-09-01"'::jsonb) #>> '{}')::date;
  v_today date := public.campus_today(public.default_campus_id());
  v_next  date;
  v_n     int;
begin
  if v_today < v_date then
    return 0;
  end if;

  update public.profiles
     set year_level = case year_level
                        when '100L' then '200L'::public.year_level
                        when '200L' then '300L'::public.year_level
                        when '300L' then '400L'::public.year_level
                        when '400L' then '500L'::public.year_level
                      end
   where year_level in ('100L', '200L', '300L', '400L');
  get diagnostics v_n = row_count;

  v_next := v_date;
  while v_next <= v_today loop
    v_next := (v_next + interval '1 year')::date;
  end loop;
  update public.app_settings set value = to_jsonb(to_char(v_next, 'YYYY-MM-DD')), updated_at = now()
   where key = 'year_advance_date';

  insert into public.moderation_actions (actor_name, action, note, metadata)
  values ('System', 'note', 'New session: moved ' || v_n || ' students up a year level',
          jsonb_build_object('setting', 'year_advance_date', 'advanced', v_n, 'next_date', v_next));
  return v_n;
end;
$$;
revoke execute on function public.advance_year_levels() from public, anon, authenticated;
grant  execute on function public.advance_year_levels() to service_role;

do $outer$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron unavailable here (%). Enable it, then run: select cron.schedule(''advance-year-levels'', ''30 4 * * *'', ''select public.advance_year_levels()'');', sqlerrm;
    return;
  end;
  -- 04:30 UTC = 05:30 in Lagos, before the day's suggestions are built at 06:00.
  perform cron.schedule('advance-year-levels', '30 4 * * *', 'select public.advance_year_levels()');
end
$outer$;
