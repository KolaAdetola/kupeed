-- =====================================================================
-- Fairer daily suggestions, and the admin numbers to watch it.
--
-- PROPOSAL: review before running. Run AFTER 20261105000000_init.sql, in the
-- SQL editor or with `supabase db push`. Nothing here touches existing rows.
--
-- Why: with the original function, students with few shared interests or who
-- are less active score lower for everyone, so they were shown far less
-- (in a simulated week, 12 shown for a "niche" student against 34 for a
-- "magnet"), and a Pass hid someone forever.
--
--   1. suggestion_eligible()    every hard filter in ONE place, incl. the new
--                               rule: a Pass resurfaces after 60 days
--   2. suggestion_score()       the existing scoring, unchanged, in one place
--   3. generate_daily_suggestions()
--        • tracks each student's impressions over the last 7 days
--        • under-seen boost: the less someone has been shown, the more their
--          score is boosted, so they win slots they'd otherwise lose
--        • top-up pass: anyone still below the daily minimum (3) is swapped
--          into other students' weakest, unseen slots, taking only from people
--          who have exposure to spare. Feeds never grow.
--   4. admin_reach()            staff-only: no-match rate, median impressions,
--                               and a list of stuck students to follow up
--
-- Privacy rules this file keeps (they are product rules, not just style):
--   • Nothing computed from likes or passes is ever returned to anyone. The
--     "under-seen" boost lives only in daily_suggestions.score, which no client
--     can read, and it is NOT put in `reasons` (which the feed returns).
--   • admin_reach() reports how often someone was SHOWN, never who liked or
--     passed them.
--
-- Tunables (public.app_settings; the defaults below apply if a row is missing):
--   min_daily_exposure   3    feeds a student should appear in per day
--   pass_resurface_days  60   a Pass can come back after this many days
--   under_seen_boost     12   largest score bonus for a student nobody has seen
-- =====================================================================

insert into public.app_settings (key, value) values
  ('min_daily_exposure',  '3'),
  ('pass_resurface_days', '60'),
  ('under_seen_boost',    '12')
on conflict (key) do nothing;


-- ---------------------------------------------------------------------
-- 1. Who may be suggested to whom
-- ---------------------------------------------------------------------
-- Same rules as before, plus: an "Interested" is final, but a "Pass" stops
-- counting after p_pass_days, so a Pass is never a permanent exile.
-- Nobody is told anyone passed on them, so resurfacing reveals nothing.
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
      and c.gender = any (v.show_me)
      and v.gender = any (c.show_me)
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


-- ---------------------------------------------------------------------
-- 2. How well two people fit (unchanged weights, now in one place)
-- ---------------------------------------------------------------------
--   +3 per shared interest · +4 same intent · +1 same course · +2 active in the
--   last 3 days · +5 they already said Interested in you (ranking only, never shown)
-- `reasons` is what the feed returns to the student, so it holds only the
-- harmless chips, never the like signal and never the under-seen boost.
create or replace function public.suggestion_score(p_viewer uuid, p_cand uuid)
returns table (score numeric, reasons jsonb) language sql stable security definer set search_path = '' as $$
  select (si.shared * 3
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
-- 3. The daily build
-- ---------------------------------------------------------------------
-- Same signature as before (so the pg_cron job and grants keep working).
-- Safe to re-run: it skips students who already have today's batch.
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
begin
  create temp table if not exists _exposure (user_id uuid primary key, n int not null) on commit drop;
  create temp table if not exists _seen7    (user_id uuid primary key, n int not null) on commit drop;

  for v_campus in
    select id, timezone from public.campuses where is_active and (p_campus is null or id = p_campus)
  loop
    v_today := (now() at time zone v_campus.timezone)::date;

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
  end loop;

  return v_total;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. Admin Overview: reach and fairness (staff only)
-- ---------------------------------------------------------------------
--   no_match_14d_pct      of students who became eligible 14+ days ago (verified AND onboarded),
--                         the % who had no match in their first 14 days
--   median_impressions_7d the middle student's number of times shown in the last 7 days
--                         (students shown zero times count as zero)
--   unseen_7d             students who weren't shown at all in the last 7 days
--   stuck_users           eligible 14+ days, never matched, not paused: longest-waiting first
--
-- Deliberately NOT in here: anything about who liked or passed whom. "Stuck" is judged by
-- matches and by how often someone was SHOWN, and the list gives staff objective things they can
-- actually help with (photos, prompts, stickers).
create or replace function public.admin_reach()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date;
begin
  perform public.require_staff();
  v_today := public.campus_today(public.default_campus_id());

  return (
    with eligible as (
      select p.id, p.first_name, p.course_id, p.year_level, p.is_paused,
             greatest(p.verified_at, p.onboarding_completed_at) as eligible_at
      from public.profiles p
      where p.verification_status = 'verified'
        and p.verified_at is not null
        and p.onboarding_completed_at is not null
        and p.account_status = 'active'
    ),
    cohort as (select * from eligible where eligible_at <= now() - interval '14 days'),
    seen as (
      select suggested_id as id, count(*)::int as n
      from public.daily_suggestions
      where for_date > v_today - 7 and for_date <= v_today
      group by suggested_id
    ),
    shown_pool as (select p.id from public.profiles p where public.is_discoverable(p.id)),
    stuck as (
      select c.*
      from cohort c
      where not c.is_paused
        and not exists (select 1 from public.matches m where c.id in (m.user_a, m.user_b))
    )
    select jsonb_build_object(
      'cohort_size', (select count(*) from cohort),
      'no_match_14d_pct', (
        select round(100.0 * count(*) filter (where not exists (
                 select 1 from public.matches m
                 where c.id in (m.user_a, m.user_b) and m.created_at <= c.eligible_at + interval '14 days'))
               / nullif(count(*), 0), 1)
        from cohort c),
      'median_impressions_7d', (
        select round((percentile_cont(0.5) within group (order by coalesce(s.n, 0)))::numeric, 1)
        from shown_pool sp left join seen s on s.id = sp.id),
      'unseen_7d', (select count(*) from shown_pool sp left join seen s on s.id = sp.id where coalesce(s.n, 0) = 0),
      'stuck_users', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', st.id,
                 'first_name', st.first_name,
                 'course', (select name from public.courses where id = st.course_id),
                 'year_level', st.year_level,
                 'days_waiting', extract(day from now() - st.eligible_at)::int,
                 'impressions_7d', coalesce((select n from seen where seen.id = st.id), 0),
                 'photos',   (select count(*) from public.profile_photos ph where ph.user_id = st.id and ph.status = 'approved'),
                 'prompts',  (select count(*) from public.profile_prompts pr where pr.user_id = st.id),
                 'stickers', (select count(*) from public.profile_interests pi where pi.user_id = st.id))
               order by st.eligible_at)
        from (select * from stuck order by eligible_at limit 50) st), '[]'::jsonb)
    )
  );
end;
$$;

grant execute on function public.admin_reach() to authenticated;
