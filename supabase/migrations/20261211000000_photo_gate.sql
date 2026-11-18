-- =====================================================================
-- "Show yourself to see others": no approved photo, nobody sees you; no photo at all, you see nobody.
--
-- app_settings.require_photo_to_browse (default true, admins switch it in Admin → Settings). While it is on:
--   photo_visible(u)     u has at least one APPROVED photo. Without one, u never appears in anyone's picks (including the
--                        fairness slots), on a card already in today's batch, in find_by_handle, in connection requests'
--                        reach, or in Activity.
--   photo_can_browse(u)  u has at least one uploaded photo (pending or approved). Without one, get_my_feed returns
--                        {state: 'locked', locked: true, reason: 'no_photo'} and builds nothing; find_by_handle answers null.
--   photo_pending(u)     u has a photo waiting but none approved: picks yes, shown to others no.
-- Uploads are approved straight away (post-moderation, rule 7), so today "no approved photo" means a staff member removed them
-- or the student deleted them; the pending rules are ready for a review-first flow if one is ever added.
-- Matches and chats are untouched: nothing here is read by get_my_matches, get_chat or the message functions.
-- Off: every check is true, which is the old behaviour.
--
-- Also: one "Add a photo" push 24 hours after sign-up (photo_nudges, once ever, under "My new picks" and quiet hours; job
-- photo_nudge every 30 minutes; redeploy send-push), get_my_photo_gate() for the app's locked state and Me dot, and
-- admin_photo_stuck() for the admin overview.
-- =====================================================================

insert into public.app_settings (key, value) values ('require_photo_to_browse', 'true')
on conflict (key) do nothing;

create or replace function public.guard_photo_gate_setting()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.key = 'require_photo_to_browse' and jsonb_typeof(new.value) <> 'boolean' then
    raise exception 'That setting is on or off' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_photo_gate_setting() from public, anon, authenticated;
drop trigger if exists app_settings_photo_gate_guard on public.app_settings;
create trigger app_settings_photo_gate_guard before insert or update on public.app_settings
  for each row execute function public.guard_photo_gate_setting();

create or replace function public.photo_gate_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select value = 'true'::jsonb from public.app_settings where key = 'require_photo_to_browse'), true)
$$;

create or replace function public.photo_visible(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.photo_gate_on()
      or exists (select 1 from public.profile_photos ph where ph.user_id = p_user and ph.status = 'approved')
$$;

create or replace function public.photo_can_browse(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select not public.photo_gate_on()
      or exists (select 1 from public.profile_photos ph where ph.user_id = p_user and ph.status in ('pending', 'approved'))
$$;

create or replace function public.photo_pending(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.photo_gate_on()
     and exists (select 1 from public.profile_photos ph where ph.user_id = p_user and ph.status = 'pending')
     and not exists (select 1 from public.profile_photos ph where ph.user_id = p_user and ph.status = 'approved')
$$;

revoke execute on function public.photo_gate_on()          from public, anon, authenticated;
revoke execute on function public.photo_visible(uuid)      from public, anon, authenticated;
revoke execute on function public.photo_can_browse(uuid)   from public, anon, authenticated;
revoke execute on function public.photo_pending(uuid)      from public, anon, authenticated;

-- The app's view of the student's own state: the locked Today card and the red dot on Me. Only about yourself.
create or replace function public.get_my_photo_gate()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  return jsonb_build_object(
    'locked',  not public.photo_can_browse(v_me),
    'pending', public.photo_pending(v_me),
    'hidden',  not public.photo_visible(v_me));
end;
$$;
revoke execute on function public.get_my_photo_gate() from public, anon;
grant execute on function public.get_my_photo_gate() to authenticated;

-- Admin overview: verified students with no approved photo (so nobody can see them), and how many of those finished setup.
create or replace function public.admin_photo_stuck(p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cs uuid[];
begin
  perform public.require_staff(array['admin', 'safety_lead', 'moderator', 'verifier', 'campus_rep']::public.staff_role[]);
  v_cs := public.staff_campus_ids(p_campus);
  return (
    select jsonb_build_object(
             'no_photo',        count(*),
             'finished_setup',  count(*) filter (where p.onboarding_completed_at is not null),
             'gate_on',         public.photo_gate_on())
      from public.profiles p
     where p.campus_id = any (v_cs)
       and p.verification_status = 'verified'
       and p.account_status <> 'banned'
       and not exists (select 1 from public.profile_photos ph where ph.user_id = p.id and ph.status = 'approved'));
end;
$$;
revoke execute on function public.admin_photo_stuck(uuid) from public, anon;
grant execute on function public.admin_photo_stuck(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- The one "Add a photo" push
-- ---------------------------------------------------------------------
create table if not exists public.photo_nudges (
  user_id  uuid primary key references public.profiles (id) on delete cascade,
  sent_at  timestamptz not null default now()
);
alter table public.photo_nudges enable row level security;  -- no policies: the push job only
revoke all on public.photo_nudges from anon, authenticated;

-- Students who signed up 24 to 72 hours ago and still have no photo at all, who haven't had the nudge. Only people who will
-- actually get it right now (a device, the "My new picks" toggle on, not in quiet hours) are recorded, so someone in quiet hours
-- is tried again on a later run while still in the window; each person gets it once, ever.
create or replace function public.push_photo_nudge_targets(p_limit int default 200)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ids  uuid[];
  v_rows jsonb;
begin
  if not public.photo_gate_on() then
    return jsonb_build_object('count', 0, 'rows', '[]'::jsonb);
  end if;
  select array_agg(p.id) into v_ids
    from (select p.id from public.profiles p
           where p.created_at <= now() - interval '24 hours'
             and p.created_at >  now() - interval '72 hours'
             and p.account_status = 'active'
             and not exists (select 1 from public.profile_photos ph where ph.user_id = p.id and ph.status in ('pending', 'approved'))
             and not exists (select 1 from public.photo_nudges n where n.user_id = p.id)
           order by p.created_at
           limit greatest(least(p_limit, 500), 1)) p;

  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into v_rows
    from public.push_recipients('photo_nudge', coalesce(v_ids, '{}')) r;

  insert into public.photo_nudges (user_id)
  select distinct (x ->> 'user_id')::uuid from jsonb_array_elements(v_rows) x
  on conflict do nothing;

  return jsonb_build_object('count', jsonb_array_length(v_rows), 'rows', v_rows);
end;
$$;
revoke execute on function public.push_photo_nudge_targets(int) from public, anon, authenticated;
grant  execute on function public.push_photo_nudge_targets(int) to service_role;

-- ---------------------------------------------------------------------
-- Functions recreated from their latest versions
-- ---------------------------------------------------------------------
-- suggestion_eligible (20261130000000): only the photo lines are new.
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
      and public.photo_can_browse(v.id)
      and public.photo_visible(c.id)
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

-- feed_cards (20261206000000): only the photo lines are new.
create or replace function public.feed_cards(p_user uuid, p_today date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'suggestion_id', ds.id,
           'rank',          ds.rank,
           'reasons',       case when sv.answer is null then coalesce(ds.reasons, '{}'::jsonb)
                                 else coalesce(ds.reasons, '{}'::jsonb) || jsonb_build_object('shared_answer', sv.answer) end,
           'profile',       public.profile_card(p_user, ds.suggested_id, true)
         ) order by ds.rank), '[]'::jsonb)
    from public.daily_suggestions ds
    cross join lateral (select public.shared_vibe_answer(p_user, ds.suggested_id) as answer) sv
   where ds.user_id = p_user
     and ds.for_date = p_today
     and ds.decided_at is null
     and public.is_opposite_gender(p_user, ds.suggested_id)
     and public.is_discoverable(ds.suggested_id)
     and public.photo_visible(ds.suggested_id)
     and not public.is_blocked_or_hidden(p_user, ds.suggested_id)
$$;

-- handle_reachable (20261130000000): only the photo lines are new.
create or replace function public.handle_reachable(p_me uuid, p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_me is not null and p_target is not null and p_me <> p_target
     and public.is_opposite_gender(p_me, p_target)
     and public.is_in_good_standing(p_me)
     and public.is_discoverable(p_target)
     and public.photo_visible(p_target)
     and public.photo_can_browse(p_me)
     and coalesce((select s.findable_by_handle from public.user_settings s where s.user_id = p_target), true)
     and not public.is_blocked_or_hidden(p_me, p_target)
     and public.campus_of(p_me) is not distinct from public.campus_of(p_target)
$$;

-- activity_visible (20261208000000): only the photo lines are new.
create or replace function public.activity_visible(p_me uuid, p_other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_discoverable(p_other)
     and public.photo_visible(p_other)
     and not public.is_blocked_or_hidden(p_me, p_other)
     and public.is_opposite_gender(p_me, p_other)
     and public.campus_of(p_me) is not distinct from public.campus_of(p_other)
$$;

-- get_my_feed (20261129000000): only the photo lines are new.
create or replace function public.get_my_feed()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me      uuid := auth.uid();
  v_campus  uuid;
  v_tz      text;
  v_today   date;
  v_per     int;
  v_refill  int;
  v_max     int;
  v_cards   jsonb;
  v_used    int;
  v_last    timestamptz;
  v_empty   timestamptz;
  v_reason  text;
  v_next    timestamptz;
  v_built   boolean := false;
  v_batch   smallint;
  v_total   int;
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
  -- "Show yourself to see others": no photo at all, no picks, and no batch is built.
  if not public.photo_can_browse(v_me) then
    return jsonb_build_object('state', 'locked', 'locked', true, 'reason', 'no_photo', 'cards', '[]'::jsonb);
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_me::text, 42));

  select campus_id into v_campus from public.profiles where id = v_me;
  select coalesce(timezone, 'Africa/Lagos') into v_tz from public.campuses where id = v_campus;
  v_tz     := coalesce(v_tz, 'Africa/Lagos');
  v_today  := public.campus_today(v_campus);
  v_per    := greatest((public.setting('suggestions_per_batch', '5'::jsonb))::int, 1);
  v_refill := greatest((public.setting('batch_refill_hours',    '4'::jsonb))::int, 1);
  v_max    := greatest((public.setting('max_batches_per_day',   '4'::jsonb))::int, 1);

  v_cards := public.feed_cards(v_me, v_today);

  if jsonb_array_length(v_cards) = 0 then
    select count(*) filter (where picks > 0), max(created_at) filter (where picks > 0), max(created_at) filter (where picks = 0)
      into v_used, v_last, v_empty
      from public.suggestion_batches where user_id = v_me and for_date = v_today;

    if v_used >= v_max then
      v_reason := 'daily_max';
      v_next   := ((v_today + 1)::timestamp at time zone v_tz);
    elsif v_last is not null and now() < v_last + make_interval(hours => v_refill) then
      v_reason := 'refill_wait';
      v_next   := v_last + make_interval(hours => v_refill);
    elsif v_empty is not null and (v_last is null or v_empty > v_last) and now() < v_empty + interval '1 hour' then
      v_reason := 'pool_empty';
      v_next   := v_empty + interval '1 hour';
    elsif public.build_suggestions_for_user(v_me, v_per) > 0 then
      v_built := true;
      v_cards := public.feed_cards(v_me, v_today);
    else
      v_reason := 'pool_empty';
      v_next   := now() + interval '1 hour';
    end if;
  end if;

  -- counts only: how feeds are opened and how often they come back empty, and why
  insert into public.feed_stats (day, campus_id, opens, built, empty_wait, empty_max, empty_pool)
  values (v_today, v_campus, 1, case when v_built then 1 else 0 end,
          case when v_reason = 'refill_wait' then 1 else 0 end,
          case when v_reason = 'daily_max'   then 1 else 0 end,
          case when v_reason = 'pool_empty'  then 1 else 0 end)
  on conflict (day, campus_id) do update
     set opens = public.feed_stats.opens + 1, built = public.feed_stats.built + excluded.built,
         empty_wait = public.feed_stats.empty_wait + excluded.empty_wait,
         empty_max  = public.feed_stats.empty_max  + excluded.empty_max,
         empty_pool = public.feed_stats.empty_pool + excluded.empty_pool;

  if jsonb_array_length(v_cards) = 0 then
    return jsonb_build_object(
      'state', 'caught_up', 'for_date', v_today, 'total', 0, 'remaining', 0, 'cards', '[]'::jsonb,
      'reason', v_reason, 'next_batch_at', v_next, 'come_back_tomorrow', v_reason = 'daily_max',
      'photo_pending', public.photo_pending(v_me));
  end if;

  update public.daily_suggestions set seen_at = now()
   where user_id = v_me and for_date = v_today and seen_at is null;

  -- the progress bar is for the current batch
  select max(coalesce(batch_no, 0)) into v_batch from public.daily_suggestions where user_id = v_me and for_date = v_today;
  select count(*) into v_total from public.daily_suggestions
   where user_id = v_me and for_date = v_today and coalesce(batch_no, 0) = v_batch;

  return jsonb_build_object(
    'state', 'ready', 'for_date', v_today, 'total', greatest(v_total, jsonb_array_length(v_cards)),
    'remaining', jsonb_array_length(v_cards), 'cards', v_cards,
    'batch_no', v_batch, 'reason', null, 'next_batch_at', null, 'come_back_tomorrow', false,
    'photo_pending', public.photo_pending(v_me));
end;
$$;

-- generate_daily_suggestions (20261129000000): only the photo lines are new.
create or replace function public.generate_daily_suggestions(
  p_per_user      int  default null,
  p_max_exposure  int  default 8,       -- kept for the old signature; the cap is 8 inside build_suggestions_for_user
  p_campus        uuid default null
)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_user  record;
  v_total int := 0;
  v_per   int := coalesce(p_per_user, (public.setting('suggestions_per_batch', '5'::jsonb))::int);
begin
  for v_user in
    select p.id from public.profiles p
     where p.campus_id is not null and (p_campus is null or p.campus_id = p_campus)
       and public.is_discoverable(p.id)
       and public.photo_can_browse(p.id)
       and not exists (select 1 from public.suggestion_batches b
                        where b.user_id = p.id and b.for_date = public.campus_today(p.campus_id))
     order by random()
  loop
    v_total := v_total + public.build_suggestions_for_user(v_user.id, v_per);
  end loop;
  return v_total;
end;
$$;

-- push_picks_targets (20261129000000): only the photo lines are new.
create or replace function public.push_picks_targets(p_mode text, p_limit int default 200)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_ids    uuid[];
  v_refill int := greatest((public.setting('batch_refill_hours',  '4'::jsonb))::int, 1);
  v_max    int := greatest((public.setting('max_batches_per_day', '4'::jsonb))::int, 1);
begin
  if p_mode = 'morning' then
    with pick as (
      select p.id, public.campus_today(p.campus_id) as d
        from public.profiles p
       where p.campus_id is not null and public.is_discoverable(p.id) and public.photo_can_browse(p.id)
         and not exists (select 1 from public.suggestion_batches b
                          where b.user_id = p.id and b.for_date = public.campus_today(p.campus_id))
         and not exists (select 1 from public.suggestion_pushes sp
                          where sp.user_id = p.id and sp.kind = 'morning' and sp.for_date = public.campus_today(p.campus_id))
       order by p.id
       limit greatest(least(p_limit, 500), 1)
    ), ins as (
      insert into public.suggestion_pushes (user_id, for_date, kind)
      select id, d, 'morning' from pick on conflict do nothing returning user_id
    )
    select array_agg(user_id) into v_ids from ins;

  elsif p_mode = 'unlock' then
    with latest as (
      select distinct on (b.user_id) b.id as batch_id, b.user_id, b.for_date, b.created_at
        from public.suggestion_batches b
       where b.picks > 0 and b.for_date = public.campus_today(b.campus_id)
       order by b.user_id, b.created_at desc
    ), due as (
      select l.*
        from latest l
       where l.created_at + make_interval(hours => v_refill) <= now()
         and l.created_at + make_interval(hours => v_refill) >  now() - interval '1 hour'
         and (select count(*) from public.suggestion_batches x
               where x.user_id = l.user_id and x.for_date = l.for_date and x.picks > 0) < v_max
         and (select count(*) from public.suggestion_pushes sp
               where sp.user_id = l.user_id and sp.for_date = l.for_date and sp.kind = 'unlock') < 2
         and not exists (select 1 from public.suggestion_pushes sp where sp.batch_id = l.batch_id)
         and not exists (select 1 from public.daily_suggestions ds
                          where ds.user_id = l.user_id and ds.for_date = l.for_date and ds.decided_at is null)
         and public.is_discoverable(l.user_id)
         and public.photo_can_browse(l.user_id)
       order by l.user_id
       limit greatest(least(p_limit, 500), 1)
    ), ins as (
      insert into public.suggestion_pushes (user_id, for_date, kind, batch_id)
      select user_id, for_date, 'unlock', batch_id from due on conflict do nothing returning user_id
    )
    select array_agg(user_id) into v_ids from ins;
  else
    raise exception 'Unknown mode %', p_mode using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'count', coalesce(array_length(v_ids, 1), 0),
    'rows',  coalesce((select jsonb_agg(to_jsonb(r)) from public.push_recipients('daily', coalesce(v_ids, '{}')) r), '[]'::jsonb));
end;
$$;

-- push_recipients (20261128000000): only the photo lines are new.
create or replace function public.push_recipients(p_kind text, p_users uuid[])
returns table (user_id uuid, endpoint text, p256dh text, auth text, previews boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_flag    text;
  v_respect boolean;
begin
  case p_kind
    when 'match'        then v_flag := 'notify_new_match';     v_respect := true;
    when 'message'      then v_flag := 'notify_messages';      v_respect := true;
    when 'daily'        then v_flag := 'notify_daily_drop';    v_respect := true;
    when 'photo_nudge'  then v_flag := 'notify_daily_drop';    v_respect := true;
    when 'connection'   then v_flag := 'notify_connections';   v_respect := true;
    when 'announcement' then v_flag := 'notify_announcements'; v_respect := true;
    when 'verification' then v_flag := 'notify_announcements'; v_respect := false;
    when 'report'       then v_flag := 'notify_announcements'; v_respect := false;
    when 'test'         then v_flag := null;                   v_respect := false;
    else raise exception 'Unknown push kind %', p_kind using errcode = 'P0001';
  end case;

  return query
  select t.user_id, t.endpoint, t.p256dh, t.auth, coalesce(s.show_message_previews, false)
    from public.push_tokens t
    join public.profiles p on p.id = t.user_id
    left join public.user_settings s on s.user_id = t.user_id
   where t.user_id = any (p_users)
     and (p.account_status = 'active' or (p.account_status = 'suspended' and p.suspended_until <= now()))
     and (v_flag is null or coalesce(to_jsonb(s) ->> v_flag, 'true') = 'true')
     and (not v_respect or not public.push_in_quiet_hours(s.quiet_hours_enabled, s.quiet_start, s.quiet_end));
end;
$$;


do $$
begin
  perform cron.schedule('push-photo-nudge', '*/30 * * * *', $c$select public.push_call('{"job": "photo_nudge"}'::jsonb)$c$);
exception when others then
  raise notice 'pg_cron unavailable here (%). Once it is enabled, schedule push-photo-nudge (*/30 * * * *): select public.push_call(''{"job": "photo_nudge"}''::jsonb)', sqlerrm;
end
$$;
