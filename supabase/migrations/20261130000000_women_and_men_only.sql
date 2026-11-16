-- Kupeed · Matches women with men only. The database enforces it; the app never decides.
--
-- (Run after 20261129000000_suggestion_batches.sql.)
--
--   1. A suggestion, a decision, a match from an accepted connection request, and a find by handle all require one woman and
--      one man (is_opposite_gender). Same-gender profiles never appear in a feed, never get a decision recorded, and can never be
--      matched, whatever a client sends.
--   2. "Interested in" is gone. profiles.show_me is DEPRECATED and kept only so old code doesn't break: a trigger always sets it
--      from the person's own gender, and the one-off update below overwrites what is stored, so no preference (and so nothing
--      about anyone's orientation) is kept. Nothing reads it any more. Don't add orientation data anywhere.
--   3. Gender is locked once setup is finished, like the birth date. A change goes through support: admin_change_gender(),
--      written to moderation_actions.

-- ---------------------------------------------------------------------
-- 1. The one rule
-- ---------------------------------------------------------------------
create or replace function public.is_opposite_gender(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select x.gender is not null and y.gender is not null and x.gender <> y.gender
                     from public.profiles x, public.profiles y where x.id = a and y.id = b), false)
$$;
revoke execute on function public.is_opposite_gender(uuid, uuid) from public, anon, authenticated;

-- Suggestions (and so the fairness slots, which are chosen from the same eligible people): same rules as before, with
-- "a woman and a man" in place of the two show-me checks.
create or replace function public.suggestion_eligible(
  p_viewer     uuid,
  p_cand       uuid,
  p_today      date,
  p_pass_days  int
)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select
      v.id <> c.id
      and v.campus_id is not distinct from c.campus_id
      and public.is_discoverable(v.id)
      and public.is_discoverable(c.id)
      and v.gender is not null and c.gender is not null and v.gender <> c.gender
      and not public.is_blocked_or_hidden(v.id, c.id)
      and not exists (select 1 from public.decisions d
                      where d.actor_id = v.id and d.target_id = c.id
                        and (d.decision = 'interested'
                             or d.updated_at > now() - make_interval(days => p_pass_days)))
      and not exists (select 1 from public.matches m
                      where m.user_a = least(v.id, c.id) and m.user_b = greatest(v.id, c.id))
      and not exists (select 1 from public.daily_suggestions ds
                      where ds.user_id = v.id and ds.suggested_id = c.id
                        and ds.for_date > p_today - 14)
    from public.profiles v, public.profiles c
    where v.id = p_viewer and c.id = p_cand
  ), false)
$$;
revoke execute on function public.suggestion_eligible(uuid, uuid, date, int) from public, anon, authenticated;

-- A card suggested before this rule (or any same-gender row that somehow exists) is never shown.
create or replace function public.feed_cards(p_user uuid, p_today date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'suggestion_id', ds.id,
           'rank',          ds.rank,
           'reasons',       ds.reasons,
           'profile',       public.profile_card(p_user, ds.suggested_id, true)
         ) order by ds.rank), '[]'::jsonb)
    from public.daily_suggestions ds
   where ds.user_id = p_user
     and ds.for_date = p_today
     and ds.decided_at is null
     and public.is_opposite_gender(p_user, ds.suggested_id)
     and public.is_discoverable(ds.suggested_id)
     and not public.is_blocked_or_hidden(p_user, ds.suggested_id)
$$;
revoke execute on function public.feed_cards(uuid, date) from public, anon, authenticated;

-- Interested / Pass. Same as before, plus: a decision on someone of the same gender is refused, with the same answer as a
-- profile you can't see.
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
    on conflict (user_a, user_b) do nothing      -- never resurrect an ended match
    returning id into v_match;
  end if;

  return jsonb_build_object(
    'matched',  v_match is not null,
    'match_id', v_match,
    'other',    case when v_match is not null then public.profile_card(v_me, p_target, false) end);
end;
$$;

-- Handles: someone of the same gender can't be found or asked, and can't be matched even if a request row exists.
create or replace function public.handle_reachable(p_me uuid, p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_me is not null and p_target is not null and p_me <> p_target
     and public.is_opposite_gender(p_me, p_target)
     and public.is_in_good_standing(p_me)
     and public.is_discoverable(p_target)
     and coalesce((select s.findable_by_handle from public.user_settings s where s.user_id = p_target), true)
     and not public.is_blocked_or_hidden(p_me, p_target)
     and public.campus_of(p_me) is not distinct from public.campus_of(p_target)
$$;
revoke execute on function public.handle_reachable(uuid, uuid) from public, anon, authenticated;

-- The one place an accepted connection request becomes a match. Same gender: no match (callers treat null as "not available").
create or replace function public.connect_match(a uuid, b uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_match uuid;
begin
  if not public.is_opposite_gender(a, b) then return null; end if;
  insert into public.matches (user_a, user_b) values (least(a, b), greatest(a, b))
  on conflict (user_a, user_b) do nothing
  returning id into v_match;
  return coalesce(v_match, public.active_match_id(a, b));
end;
$$;
revoke execute on function public.connect_match(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. "Interested in" is retired
-- ---------------------------------------------------------------------
create or replace function public.derive_show_me()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.show_me := case new.gender
                   when 'woman' then array['man']::public.gender[]
                   when 'man'   then array['woman']::public.gender[]
                   else '{}'::public.gender[]
                 end;
  return new;
end;
$$;
create trigger profiles_show_me_derived before insert or update on public.profiles
  for each row execute function public.derive_show_me();

-- Overwrite whatever was stored: nothing about anyone's preference is kept.
update public.profiles set gender = gender where gender is not null;
update public.profiles set show_me = '{}' where gender is null and show_me <> '{}';

comment on column public.profiles.show_me is 'DEPRECATED. Always derived from gender (woman -> man, man -> woman) by a trigger. Nothing reads it. Do not store anyone''s preference here.';

-- Setup no longer asks, so it no longer waits for it.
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

-- ---------------------------------------------------------------------
-- 3. Gender is locked after setup; support changes it
-- ---------------------------------------------------------------------
create or replace function public.guard_gender()
returns trigger language plpgsql set search_path = '' as $$
begin
  -- Only the student's own change is refused. Support (admin_change_gender), the dashboard and the service role aren't.
  if new.gender is distinct from old.gender
     and old.gender is not null
     and old.onboarding_completed_at is not null
     and auth.uid() is not null and auth.uid() = new.id then
    raise exception 'Gender can''t be changed after setup. Contact support.' using errcode = 'P0001', hint = 'gender_locked';
  end if;
  return new;
end;
$$;
create trigger profiles_gender_lock before update of gender on public.profiles
  for each row execute function public.guard_gender();

-- Support: change someone's gender after setup. Needs a reason, is written to moderation_actions, cancels their pending connection
-- requests, takes any open suggestions out of their feed and other people's feeds, and resets today's batch timer so the next batch
-- is built under the new gender.
create or replace function public.admin_change_gender(p_user uuid, p_gender public.gender, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead']::public.staff_role[]);
  v_old   public.gender;
begin
  if not public.staff_sees_user(p_user) then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;
  if p_note is null or char_length(btrim(p_note)) < 3 then
    raise exception 'Add a short reason' using errcode = 'P0001';
  end if;
  select gender into v_old from public.profiles where id = p_user for update;
  if not found then raise exception 'No such student' using errcode = 'P0002'; end if;
  if v_old is not distinct from p_gender then return; end if;

  update public.profiles set gender = p_gender where id = p_user;
  update public.connection_requests set status = 'declined', responded_at = now()
   where status = 'pending' and p_user in (from_user, to_user);
  delete from public.daily_suggestions
   where decided_at is null and (user_id = p_user or suggested_id = p_user);
  -- Their batch timer starts over, so they get people under the new gender straight away (not after the refill wait).
  delete from public.suggestion_batches where user_id = p_user and for_date = public.campus_today(public.campus_of(p_user));

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note', p_user, btrim(p_note),
          jsonb_build_object('setting', 'gender_change', 'from', v_old, 'to', p_gender));
end;
$$;
revoke execute on function public.admin_change_gender(uuid, public.gender, text) from public, anon;
grant  execute on function public.admin_change_gender(uuid, public.gender, text) to authenticated;
