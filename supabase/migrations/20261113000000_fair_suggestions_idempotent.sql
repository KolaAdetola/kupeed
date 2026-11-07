-- =====================================================================
-- Fix: re-running generate_daily_suggestions() the same day must change nothing.
--
-- The top-up pass (swapping under-seen students into other feeds) ran even when nobody needed a new
-- batch, so a second run could still move unseen cards around. It now runs only when this run built at
-- least one batch. Everything else in the function is identical to 20261109000000_fair_suggestions.sql.
-- =====================================================================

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
    select id, timezone from public.campuses where is_active and (p_campus is null or id = p_campus)
  loop
    v_today := (now() at time zone v_campus.timezone)::date;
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
