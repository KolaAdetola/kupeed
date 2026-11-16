-- Kupeed · Suggestions in paced batches, built when a student needs them.
--
-- (Run after 20261128000000_push_subscriptions.sql. Then redeploy the send-push function.)
--
-- Before: pg_cron built everyone's picks at 05:00 UTC. Now: get_my_feed() builds a batch the moment a student opens Today and
-- has nothing left to decide, paced by three admin settings (Admin → Settings):
--   suggestions_per_batch   how many people in a batch (default 5)
--   batch_refill_hours      hours from one batch to the next (default 4)
--   max_batches_per_day     the hard daily cap, counted per Lagos day (default 4)
-- Every rule of the old builder still holds: same campus, 18+ and good standing (is_discoverable), blocks and hides, show-me
-- both ways, the 14-day cooldown, a Pass resurfacing after 60 days, the exposure cap of 8 a day, and the under-seen boost.
-- New: shared interests now score x4 (at most 5 count), and up to 2 slots per batch are reserved for the least-seen students,
-- chosen only from people who already passed every eligibility rule.

-- ---------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('suggestions_per_batch', '5'),
  ('batch_refill_hours',    '4'),
  ('max_batches_per_day',   '4')
on conflict (key) do nothing;

create or replace function public.guard_batch_settings()
returns trigger language plpgsql set search_path = '' as $$
declare v numeric;
begin
  if new.key in ('suggestions_per_batch', 'batch_refill_hours', 'max_batches_per_day') then
    if jsonb_typeof(new.value) <> 'number' or (new.value)::text::numeric <> trunc((new.value)::text::numeric) then
      raise exception 'That setting has to be a whole number' using errcode = 'P0001';
    end if;
    v := (new.value)::text::numeric;
    if (new.key = 'suggestions_per_batch' and v not between 1 and 10)
       or (new.key = 'batch_refill_hours' and v not between 1 and 24)
       or (new.key = 'max_batches_per_day' and v not between 1 and 10) then
      raise exception 'That number is outside the allowed range' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.guard_batch_settings() from public, anon, authenticated;
create trigger app_settings_batch_guard before insert or update on public.app_settings
  for each row execute function public.guard_batch_settings();

-- ---------------------------------------------------------------------
-- 2. Which batch a card belongs to, and a small ledger of batches
-- ---------------------------------------------------------------------
alter table public.daily_suggestions
  add column batch_no         smallint,
  add column batch_created_at timestamptz;
create index daily_suggestions_batch_idx on public.daily_suggestions (user_id, for_date, batch_no);

-- One row per build attempt. picks = 0 is an attempt that found nobody (it doesn't count toward the daily cap, but stops the
-- app rebuilding on every tap: it waits an hour). Only the database reads it.
create table public.suggestion_batches (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  campus_id  uuid not null,
  for_date   date not null,
  batch_no   smallint,
  picks      smallint not null,
  created_at timestamptz not null default now(),
  unique (user_id, for_date, batch_no)
);
create index suggestion_batches_user_idx on public.suggestion_batches (user_id, for_date, created_at desc);
alter table public.suggestion_batches enable row level security;
revoke all on public.suggestion_batches from public, anon, authenticated;

-- Which "picks are ready" pushes were chosen, so a batch never gets two and a student gets at most two unlock pushes a day.
create table public.suggestion_pushes (
  id        uuid primary key default gen_random_uuid(),
  user_id   uuid not null references public.profiles (id) on delete cascade,
  for_date  date not null,
  kind      text not null check (kind in ('morning', 'unlock')),
  batch_id  uuid references public.suggestion_batches (id) on delete cascade,
  at        timestamptz not null default now()
);
create unique index suggestion_pushes_batch_uq on public.suggestion_pushes (batch_id) where batch_id is not null;
create unique index suggestion_pushes_morning_uq on public.suggestion_pushes (user_id, for_date) where kind = 'morning';
create index suggestion_pushes_user_idx on public.suggestion_pushes (user_id, for_date, kind);
alter table public.suggestion_pushes enable row level security;
revoke all on public.suggestion_pushes from public, anon, authenticated;

-- What happened when feeds were opened: counts only, no student in them. Feeds the admin's pacing numbers.
create table public.feed_stats (
  day        date not null,
  campus_id  uuid not null,
  opens      int not null default 0,
  built      int not null default 0,
  empty_wait int not null default 0,   -- came back empty: the next batch isn't due yet
  empty_max  int not null default 0,   -- came back empty: the daily cap was reached
  empty_pool int not null default 0,   -- came back empty: nobody new was available
  primary key (day, campus_id)
);
alter table public.feed_stats enable row level security;
revoke all on public.feed_stats from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Scoring: shared interests x4, at most 5 counted (everything else as before)
-- ---------------------------------------------------------------------
create or replace function public.suggestion_score(p_viewer uuid, p_cand uuid)
returns table (score numeric, reasons jsonb) language sql stable security definer set search_path = '' as $$
  select (least(si.shared, 5) * 4
          + case when c.intent = v.intent then 4 else 0 end
          + case when c.course_id = v.course_id then 1 else 0 end
          + case when c.last_active_at > now() - interval '3 days' then 2 else 0 end
          + case when exists (select 1 from public.decisions d
                              where d.actor_id = c.id and d.target_id = v.id
                                and d.decision = 'interested') then 5 else 0 end
         )::numeric,
         jsonb_build_object('shared_interests', si.shared,
                            'same_intent',      c.intent = v.intent,
                            'same_course',      c.course_id = v.course_id)
  from public.profiles v
  join public.profiles c on c.id = p_cand
  cross join lateral (
    select count(*)::int as shared
    from public.profile_interests a
    join public.profile_interests b on b.interest_id = a.interest_id
    where a.user_id = v.id and b.user_id = c.id
  ) si
  where v.id = p_viewer
$$;
revoke execute on function public.suggestion_score(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Build one student's batch
-- ---------------------------------------------------------------------
-- Returns how many people were added (0 = nobody available right now). Nobody outside the database calls this: students
-- go through get_my_feed(). The per-student lock means two callers (two tabs, a double tap, a batch job) can never build
-- the same student's batch at once.
create or replace function public.build_suggestions_for_user(p_user uuid, p_count int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_campus    uuid;
  v_today     date;
  v_batch     smallint;
  v_rank      int;
  v_n         int;
  v_now       timestamptz := now();
  v_pass_days int     := (public.setting('pass_resurface_days', '60'::jsonb))::int;
  v_boost     numeric := (public.setting('under_seen_boost',    '12'::jsonb))::numeric;
  v_min       int     := (public.setting('min_daily_exposure',  '3'::jsonb))::int;
  v_target7   numeric := greatest(1, (public.setting('min_daily_exposure', '3'::jsonb))::int * 7);
  v_cap       constant int := 8;   -- nobody is shown to more than 8 students a day
  v_reserve   int;
begin
  if p_count is null or p_count < 1 then return 0; end if;
  select campus_id into v_campus from public.profiles where id = p_user;
  if v_campus is null or not public.is_discoverable(p_user) then return 0; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 42));
  v_today   := public.campus_today(v_campus);
  v_reserve := least(2, p_count);
  select coalesce(max(batch_no), 0) + 1 into v_batch
    from public.suggestion_batches where user_id = p_user and for_date = v_today and batch_no is not null;
  select coalesce(max(rank), 0) into v_rank
    from public.daily_suggestions where user_id = p_user and for_date = v_today;

  with cand as (
    -- Everyone who passes EVERY rule (same campus, discoverable both ways, show-me, no block or hide, not matched, the 14-day
    -- cooldown, the Pass rule) and isn't already shown to 8 people today.
    select c.id, sc.score, sc.reasons, ex.n as exposure, s7.n as seen7
      from public.profiles c
      cross join lateral public.suggestion_score(p_user, c.id) sc
      cross join lateral (select count(*)::int as n from public.daily_suggestions d
                           where d.suggested_id = c.id and d.for_date = v_today) ex
      cross join lateral (select count(*)::int as n from public.daily_suggestions d
                           where d.suggested_id = c.id and d.for_date > v_today - 7 and d.for_date <= v_today) s7
     where c.campus_id = v_campus
       and c.id <> p_user
       and public.suggestion_eligible(p_user, c.id, v_today, v_pass_days)
       and ex.n < v_cap
  ), scored as (
    -- Fit plus the under-seen boost (stored in score only, never shown): +v_boost for nobody-has-seen-them, down to 0 once
    -- they've been shown v_target7 times this week.
    select id, score + v_boost * greatest(0, 1 - seen7 / v_target7) as total, exposure, reasons, random() as tb
      from cand
  ), reserved as (
    -- Up to two slots go to the least-seen people still below the daily minimum. They come from `cand`, so they passed
    -- every rule above.
    select id from scored where exposure < v_min order by exposure, tb limit v_reserve
  ), chosen as (
    select s.* from scored s where s.id in (select id from reserved)
    union all
    (select s.* from scored s
      where s.id not in (select id from reserved)
      order by s.total desc, s.tb
      limit greatest(p_count - (select count(*) from reserved), 0))
  )
  insert into public.daily_suggestions (user_id, suggested_id, for_date, rank, score, reasons, batch_no, batch_created_at)
  select p_user, id, v_today, v_rank + row_number() over (order by total desc, tb), total, reasons, v_batch, v_now
    from chosen;
  get diagnostics v_n = row_count;

  insert into public.suggestion_batches (user_id, campus_id, for_date, batch_no, picks, created_at)
  values (p_user, v_campus, v_today, case when v_n > 0 then v_batch end, v_n, v_now);
  return v_n;
end;
$$;
revoke execute on function public.build_suggestions_for_user(uuid, int) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. The feed
-- ---------------------------------------------------------------------
-- The undecided cards for today, in order, that this student may still see.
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
     and public.is_discoverable(ds.suggested_id)
     and not public.is_blocked_or_hidden(p_user, ds.suggested_id)
$$;
revoke execute on function public.feed_cards(uuid, date) from public, anon, authenticated;

-- What Today shows:
--   ready      there are people to decide on (a new batch is built here when the last one is finished and the refill time has
--              passed and the daily cap isn't reached)
--   caught_up  nothing to decide: reason = refill_wait (next_batch_at), daily_max (come_back_tomorrow) or pool_empty
--              (nobody new is available; try again in an hour)
-- A per-student lock makes this safe against double taps and two open tabs: the second caller waits, then sees the first
-- caller's batch instead of building another.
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
      'reason', v_reason, 'next_batch_at', v_next, 'come_back_tomorrow', v_reason = 'daily_max');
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
    'batch_no', v_batch, 'reason', null, 'next_batch_at', null, 'come_back_tomorrow', false);
end;
$$;

-- The old name still works (an older copy of the app keeps working): it is the new feed.
create or replace function public.get_daily_feed()
returns jsonb language sql security definer set search_path = '' as $$
  select public.get_my_feed()
$$;

grant execute on function public.get_my_feed()     to authenticated;
grant execute on function public.get_daily_feed()  to authenticated;

-- The old all-at-once builder, kept for manual use and tests: builds one batch for every discoverable student who has none today.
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
       and not exists (select 1 from public.suggestion_batches b
                        where b.user_id = p.id and b.for_date = public.campus_today(p.campus_id))
     order by random()
  loop
    v_total := v_total + public.build_suggestions_for_user(v_user.id, v_per);
  end loop;
  return v_total;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. "Your picks are ready" pushes
-- ---------------------------------------------------------------------
-- Picks the students to tell and records that we did, so nobody is chosen twice.
--   morning: students with no batch yet today (one a day; the cron runs at 07:30 Lagos)
--   unlock:  students who FINISHED their last batch and whose next one just unlocked (once per batch, at most 2 a day, only
--            while they are under the daily cap). Students still working through a batch are never nudged.
-- The devices are then filtered by push_recipients: their daily-picks toggle, quiet hours (dropped, not delayed) and standing.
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
       where p.campus_id is not null and public.is_discoverable(p.id)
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
revoke execute on function public.push_picks_targets(text, int) from public, anon, authenticated;
grant  execute on function public.push_picks_targets(text, int) to service_role;

-- ---------------------------------------------------------------------
-- 7. Admin: how the pacing is working
-- ---------------------------------------------------------------------
create or replace function public.admin_batch_stats(p_days int default 14, p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_cs   uuid[];
  v_from date := current_date - (greatest(least(coalesce(p_days, 14), 90), 1) - 1);
  v_max  int  := (public.setting('max_batches_per_day', '4'::jsonb))::int;
  v_out  jsonb;
begin
  perform public.require_staff(array['admin', 'safety_lead', 'campus_rep']::public.staff_role[]);
  v_cs := public.staff_campus_ids(p_campus);

  with pairs as (
    select b.user_id, b.for_date, count(*) as n
      from public.suggestion_batches b
     where b.picks > 0 and b.for_date >= v_from and b.campus_id = any (v_cs)
     group by b.user_id, b.for_date
  ), s as (
    select coalesce(sum(opens), 0) as opens, coalesce(sum(built), 0) as built,
           coalesce(sum(empty_wait), 0) as ew, coalesce(sum(empty_max), 0) as em, coalesce(sum(empty_pool), 0) as ep
      from public.feed_stats where day >= v_from and campus_id = any (v_cs)
  )
  select jsonb_build_object(
    'days', greatest(least(coalesce(p_days, 14), 90), 1),
    'max_batches_per_day', v_max,
    'student_days', (select count(*) from pairs),
    'avg_batches_per_active_day', (select round(avg(n)::numeric, 2) from pairs),
    'share_at_daily_max_pct', (select round(100.0 * count(*) filter (where n >= v_max) / nullif(count(*), 0), 1) from pairs),
    'opens', s.opens, 'batches_built', s.built,
    'empty_total', s.ew + s.em + s.ep,
    'empty_pct', round(100.0 * (s.ew + s.em + s.ep) / nullif(s.opens, 0), 1),
    'empty_refill_wait', s.ew, 'empty_daily_max', s.em, 'empty_pool', s.ep,
    'empty_pool_pct', round(100.0 * s.ep / nullif(s.opens, 0), 1),
    'per_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'opens', d.opens, 'built', d.built,
                                          'empty_refill_wait', d.ew, 'empty_daily_max', d.em, 'empty_pool', d.ep) order by d.day)
        from (select day, sum(opens) as opens, sum(built) as built, sum(empty_wait) as ew, sum(empty_max) as em, sum(empty_pool) as ep
                from public.feed_stats where day >= v_from and campus_id = any (v_cs) group by day) d), '[]'::jsonb)
  ) into v_out from s;
  return v_out;
end;
$$;
revoke execute on function public.admin_batch_stats(int, uuid) from public, anon;
grant  execute on function public.admin_batch_stats(int, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Housekeeping and the cron jobs
-- ---------------------------------------------------------------------
-- The ledger and the push log only matter for a few days. (daily_suggestions itself is kept: reports and the cooldown use it.)
create or replace function public.suggestion_housekeeping()
returns void language sql security definer set search_path = '' as $$
  delete from public.suggestion_pushes where for_date < current_date - 14;
  delete from public.suggestion_batches where for_date < current_date - 30
$$;
revoke execute on function public.suggestion_housekeeping() from public, anon, authenticated;

do $$
begin
  -- No more one big build at 05:00 UTC, and no more blanket "picks are here" push.
  begin perform cron.unschedule('daily-suggestions'); exception when others then null; end;
  begin perform cron.unschedule('push-daily-drop');   exception when others then null; end;
  -- 07:30 Lagos: one push for students with no batch yet today. Every 15 minutes: the unlock pushes.
  perform cron.schedule('push-morning-picks', '30 6 * * *',  $c$select public.push_call('{"job": "morning_picks"}'::jsonb)$c$);
  perform cron.schedule('push-new-picks',     '*/15 * * * *', $c$select public.push_call('{"job": "new_picks"}'::jsonb)$c$);
  perform cron.schedule('suggestion-housekeeping', '10 3 * * *', 'select public.suggestion_housekeeping()');
exception when others then
  raise notice 'pg_cron unavailable here (%). Once it is enabled: unschedule daily-suggestions and push-daily-drop, and schedule push-morning-picks (30 6 * * *), push-new-picks (*/15 * * * *) and suggestion-housekeeping (10 3 * * *).', sqlerrm;
end
$$;
