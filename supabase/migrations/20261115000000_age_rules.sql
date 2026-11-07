-- =====================================================================
-- Age rules.
--
--   min_age   18   Fixed. The database refuses to change or remove it, and the trigger below checks 18 directly.
--   max_age   35   Editable by admins (Settings → Verification rules), between 19 and 99.
--   require_id_verification   false   When true, a school email no longer verifies anyone: every new student
--                                     has to upload a student ID. A switch to flip if we see under-18 sign-ups.
--
-- The trigger on profile_private is the real enforcement (the app only mirrors it to give friendlier
-- messages). It now checks the top of the range too.
-- =====================================================================

insert into public.app_settings (key, value) values
  ('min_age', '18'),
  ('max_age', '35'),
  ('require_id_verification', 'false')
on conflict (key) do nothing;


-- ---------------------------------------------------------------------
-- 1. Guard the settings themselves
-- ---------------------------------------------------------------------
create or replace function public.guard_app_settings()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.key in ('min_age', 'max_age') then
      raise exception 'The age limits can''t be removed' using errcode = 'P0001';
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
  if new.key = 'require_id_verification' and jsonb_typeof(new.value) <> 'boolean' then
    raise exception 'That setting is on or off' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger app_settings_guard
  before insert or update or delete on public.app_settings
  for each row execute function public.guard_app_settings();


-- ---------------------------------------------------------------------
-- 2. The age check on birth dates (the real enforcement)
-- ---------------------------------------------------------------------
create or replace function public.guard_profile_private()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_max int := (public.setting('max_age', '35'::jsonb))::int;
begin
  if new.birth_date is not null and new.birth_date > (current_date - interval '18 years') then
    raise exception 'Kupeed is only for students aged 18 and over.' using errcode = 'P0001', hint = 'age_gate';
  end if;

  if new.birth_date is not null and extract(year from age(current_date, new.birth_date))::int > v_max then
    raise exception 'That doesn''t look right. Check your birthday, or contact support if it''s correct.'
      using errcode = 'P0001', hint = 'age_max';
  end if;

  if tg_op = 'UPDATE'
     and new.birth_date is distinct from old.birth_date
     and old.birth_date is not null
     and auth.uid() = new.user_id
     and exists (select 1 from public.profiles where id = new.user_id and onboarding_completed_at is not null) then
    raise exception 'Birth date can''t be changed after setup. Contact support.' using errcode = 'P0001';
  end if;

  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. The limits, for the app's date picker (students can't read app_settings)
-- ---------------------------------------------------------------------
create or replace function public.get_age_rules()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('min_age', 18, 'max_age', (public.setting('max_age', '35'::jsonb))::int)
$$;

revoke execute on function public.get_age_rules() from public, anon;
grant  execute on function public.get_age_rules() to authenticated;


-- ---------------------------------------------------------------------
-- 4. "Require student ID for everyone"
-- A school email still gets stored (and puts the student on their campus), but it no longer verifies them
-- while the switch is on: they have to upload a student ID like everyone else.
-- ---------------------------------------------------------------------
create or replace function public.apply_school_email_verification(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_campus  uuid := public.campus_for_email(p_email);
  v_require boolean := coalesce((public.setting('require_id_verification', 'false'::jsonb)) #>> '{}', 'false')::boolean;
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
      -- close any pending ID upload; it's no longer needed
      update public.verification_requests
         set status = 'approved', reviewed_at = now(),
             reviewer_note = 'Superseded by school email verification'
       where user_id = p_user and status = 'pending';

      insert into public.verification_requests (user_id, method, school_email, status, reviewed_at)
      values (p_user, 'school_email', lower(p_email), 'approved', now());
    end if;
  end if;

  -- resolve "hide me from <school email>" entries made before this person joined
  update public.hidden_profiles h
     set hidden_user_id = p_user
   where h.email_hash = public.email_hash(p_email)
     and h.hidden_user_id is null
     and h.owner_id <> p_user
     and not exists (select 1 from public.hidden_profiles x
                     where x.owner_id = h.owner_id and x.hidden_user_id = p_user);
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Verification queue: close an under-18 account in one step
-- Any staff member reviewing the request may do this (it comes from looking at the ID). It bans the
-- account the same way a moderator's ban does (ends matches, blocks the email from coming back), marks the
-- request rejected as "Under 18", and writes the audit log. The ID image is then deleted by the usual
-- cleanup after the retention period.
-- ---------------------------------------------------------------------
create or replace function public.close_underage_account(p_request uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff  public.staff := public.require_staff();
  v_req    public.verification_requests;
  v_hashes text[];
  v_note   text := 'Under 18' || coalesce(': ' || nullif(btrim(p_note), ''), '');
begin
  select * into v_req from public.verification_requests where id = p_request for update;
  if not found or v_req.status <> 'pending' then
    raise exception 'This request is no longer pending' using errcode = 'P0001';
  end if;

  select array_remove(array[
           public.email_hash((select email from auth.users where id = v_req.user_id)),
           public.email_hash((select school_email from public.profile_private where user_id = v_req.user_id))
         ], null)
    into v_hashes;

  update public.profiles
     set account_status = 'banned', suspended_until = null,
         verification_status = 'rejected'
   where id = v_req.user_id;

  update public.matches set ended_at = now(), end_reason = 'moderation'
   where v_req.user_id in (user_a, user_b) and ended_at is null;

  insert into public.banned_identities (identity_hash, kind, reason)
  select h, 'email', 'Under 18' from unnest(v_hashes) h
  on conflict do nothing;

  update public.verification_requests
     set status = 'rejected', reject_reason = 'Under 18',
         reviewer_id = v_staff.user_id, reviewer_note = v_note, reviewed_at = now()
   where id = v_req.id;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, verification_request_id, note)
  values (v_staff.user_id, v_staff.display_name, 'ban', v_req.user_id, v_req.id, v_note);

  insert into public.user_notices (user_id, kind, title, body)
  values (v_req.user_id, 'suspension', 'Your account is closed', 'Kupeed is only for students aged 18 and over.');

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.close_underage_account(uuid, text) from public, anon;
grant  execute on function public.close_underage_account(uuid, text) to authenticated;
