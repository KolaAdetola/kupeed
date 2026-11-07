-- Campus tab: events with RSVPs, the "first Kupeed Social" vote, sponsored date spots, a campus security
-- number for the Safety centre, and the answered count on the question of the day.
--
-- Privacy: nobody sees who else RSVP'd or voted. Students reach all of this through functions only, and
-- the tables that hold RSVPs and votes have no read policy at all (staff see headcounts, never names).
-- Run after 20261117000001_safe_meetup.sql.

-- 1. Security number for the Safety centre -------------------------------------------------------------
alter table public.campuses
  add column security_phone text check (security_phone is null or security_phone ~ '^[+0-9 ()-]{5,20}$');

-- 2. Date spots can be sponsored (the same places students pick for a meetup) ----------------------------
alter table public.meetup_spots
  add column is_sponsored boolean not null default false,
  add column deal text check (deal is null or char_length(deal) <= 60);

-- 3. Events ----------------------------------------------------------------------------------------------
create table public.campus_events (
  id           uuid primary key default gen_random_uuid(),
  campus_id    uuid not null references public.campuses (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 3 and 80),
  description  text not null default '' check (char_length(description) <= 600),
  venue        text not null check (char_length(btrim(venue)) between 2 and 80),
  starts_at    timestamptz not null,
  ends_at      timestamptz check (ends_at is null or ends_at > starts_at),
  price_naira  int not null default 0 check (price_naira >= 0),
  capacity     int check (capacity is null or capacity > 0),
  -- the little words on the sticker-style cover, e.g. "Small chops"
  stickers     text[] not null default '{}' check (cardinality(stickers) <= 4),
  status       text not null default 'published' check (status in ('draft', 'published', 'cancelled')),
  created_at   timestamptz not null default now()
);
create index campus_events_campus_idx on public.campus_events (campus_id, starts_at);

create table public.event_rsvps (
  event_id    uuid not null references public.campus_events (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- 4. The "first Kupeed Social" vote ---------------------------------------------------------------------
create table public.social_polls (
  id          uuid primary key default gen_random_uuid(),
  campus_id   uuid not null references public.campuses (id) on delete cascade,
  title       text not null default 'Vote on the first Kupeed Social' check (char_length(btrim(title)) between 3 and 80),
  options     text[] not null check (cardinality(options) between 2 and 4),
  closes_at   timestamptz not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

create table public.social_poll_votes (
  poll_id     uuid not null references public.social_polls (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  option      smallint not null check (option >= 0),
  created_at  timestamptz not null default now(),
  primary key (poll_id, user_id)
);

alter table public.campus_events enable row level security;
alter table public.event_rsvps enable row level security;
alter table public.social_polls enable row level security;
alter table public.social_poll_votes enable row level security;
revoke all on public.campus_events, public.event_rsvps, public.social_polls, public.social_poll_votes from anon, authenticated;
grant select, insert, update on public.campus_events, public.social_polls to authenticated; -- RLS: staff only

create policy "staff read events" on public.campus_events for select to authenticated using (public.is_staff());
create policy "leads add events" on public.campus_events for insert to authenticated
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "leads edit events" on public.campus_events for update to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));

create policy "staff read polls" on public.social_polls for select to authenticated using (public.is_staff());
create policy "leads add polls" on public.social_polls for insert to authenticated
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "leads edit polls" on public.social_polls for update to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
-- event_rsvps and social_poll_votes: no policy, so nobody reads them directly.

-- 5. Who can use the Campus tab: verified and in good standing (which includes an open year level) -------
create or replace function public.campus_member(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_user and p.verification_status = 'verified' and public.is_in_good_standing(p.id)
  )
$$;
revoke execute on function public.campus_member(uuid) from public, anon, authenticated;

-- 6. Functions ---------------------------------------------------------------------------------------------

create or replace function public.get_campus_info()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', c.name, 'security_phone', c.security_phone)
  from public.profiles p join public.campuses c on c.id = p.campus_id
  where p.id = auth.uid()
$$;

-- One event as the student sees it. Never includes who else is going, only how many places are left.
create or replace function public.campus_event_payload(p_event public.campus_events, p_user uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id',          p_event.id,
    'title',       p_event.title,
    'description', p_event.description,
    'venue',       p_event.venue,
    'starts_at',   p_event.starts_at,
    'ends_at',     p_event.ends_at,
    'price_naira', p_event.price_naira,
    'stickers',    to_jsonb(p_event.stickers),
    'spots_left',  case when p_event.capacity is null then null
                        else greatest(0, p_event.capacity - (select count(*) from public.event_rsvps r where r.event_id = p_event.id))::int end,
    'going',       exists (select 1 from public.event_rsvps r where r.event_id = p_event.id and r.user_id = p_user)
  )
$$;
revoke execute on function public.campus_event_payload(public.campus_events, uuid) from public, anon, authenticated;

create or replace function public.get_campus_events()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.campus_event_payload(e, auth.uid()) order by e.starts_at), '[]'::jsonb)
  from public.campus_events e
  join public.profiles p on p.id = auth.uid() and p.campus_id = e.campus_id
  where public.campus_member(auth.uid())
    and e.status = 'published'
    and coalesce(e.ends_at, e.starts_at + interval '3 hours') > now()
$$;

create or replace function public.rsvp_event(p_event uuid, p_going boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_e  public.campus_events;
begin
  if v_me is null then
    raise exception 'Please sign in again' using errcode = '28000';
  end if;
  if not public.campus_member(v_me) then
    raise exception 'Events are for verified students' using errcode = '42501';
  end if;
  -- Lock the event so two people can't take the last place at once.
  select e.* into v_e from public.campus_events e
   join public.profiles p on p.id = v_me and p.campus_id = e.campus_id
   where e.id = p_event and e.status = 'published' for update of e;
  if not found or coalesce(v_e.ends_at, v_e.starts_at + interval '3 hours') <= now() then
    raise exception 'This event isn''t open any more' using errcode = 'P0001', hint = 'event_closed';
  end if;

  if p_going then
    if not exists (select 1 from public.event_rsvps where event_id = p_event and user_id = v_me)
       and v_e.capacity is not null
       and (select count(*) from public.event_rsvps where event_id = p_event) >= v_e.capacity then
      raise exception 'This event is full' using errcode = 'P0001', hint = 'event_full';
    end if;
    insert into public.event_rsvps (event_id, user_id) values (p_event, v_me) on conflict do nothing;
  else
    delete from public.event_rsvps where event_id = p_event and user_id = v_me;
  end if;
  return public.campus_event_payload(v_e, v_me);
end;
$$;

-- The social vote: results only after you've voted and enough people have (same rule as the question).
create or replace function public.social_poll_payload(p_poll public.social_polls, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mine    smallint;
  v_total   int;
  v_min     int := (public.setting('question_min_answers', '20'::jsonb))::int;
  v_results jsonb := null;
begin
  select v.option into v_mine from public.social_poll_votes v where v.poll_id = p_poll.id and v.user_id = p_user;
  select count(*) into v_total from public.social_poll_votes where poll_id = p_poll.id;
  if v_mine is not null and v_total >= v_min then
    select jsonb_agg(round(100.0 * coalesce(c.n, 0) / v_total)::int order by o.i)
      into v_results
      from generate_series(0, cardinality(p_poll.options) - 1) as o(i)
      left join (select option, count(*) n from public.social_poll_votes where poll_id = p_poll.id group by option) c
        on c.option = o.i;
  end if;
  return jsonb_build_object(
    'id', p_poll.id, 'title', p_poll.title, 'options', to_jsonb(p_poll.options),
    'closes_at', p_poll.closes_at, 'my_option', v_mine, 'results', v_results
  );
end;
$$;
revoke execute on function public.social_poll_payload(public.social_polls, uuid) from public, anon, authenticated;

create or replace function public.get_social_poll()
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.social_poll_payload(s, auth.uid())
  from public.social_polls s
  join public.profiles p on p.id = auth.uid() and p.campus_id = s.campus_id
  where public.campus_member(auth.uid()) and s.is_active and s.closes_at > now()
  order by s.created_at desc
  limit 1
$$;

create or replace function public.vote_social_poll(p_poll uuid, p_option int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_p  public.social_polls;
begin
  if v_me is null then
    raise exception 'Please sign in again' using errcode = '28000';
  end if;
  if not public.campus_member(v_me) then
    raise exception 'Voting is for verified students' using errcode = '42501';
  end if;
  select s.* into v_p from public.social_polls s
   join public.profiles p on p.id = v_me and p.campus_id = s.campus_id
   where s.id = p_poll and s.is_active and s.closes_at > now();
  if not found then
    raise exception 'Voting has closed' using errcode = 'P0002';
  end if;
  if p_option is null or p_option < 0 or p_option >= cardinality(v_p.options) then
    raise exception 'Pick one of the options' using errcode = 'P0001';
  end if;
  -- A vote is final, like an answer to the question of the day.
  insert into public.social_poll_votes (poll_id, user_id, option) values (p_poll, v_me, p_option) on conflict do nothing;
  return public.social_poll_payload(v_p, v_me);
end;
$$;

-- Headcounts for staff: numbers only, never names.
create or replace function public.admin_campus_counts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'events', coalesce((select jsonb_object_agg(event_id::text, n) from
                         (select event_id, count(*)::int n from public.event_rsvps group by event_id) x), '{}'::jsonb),
    'polls',  coalesce((select jsonb_object_agg(poll_id::text, counts) from
                         (select p.id poll_id,
                                 (select jsonb_agg((select count(*) from public.social_poll_votes v
                                                     where v.poll_id = p.id and v.option = o.i)::int order by o.i)
                                    from generate_series(0, cardinality(p.options) - 1) o(i)) counts
                            from public.social_polls p) y), '{}'::jsonb)
  );
end;
$$;

-- 7. The question of the day now also says how many have answered (only once the results show) --------------
create or replace function public.daily_question_payload(p_user uuid, p_question public.daily_questions)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mine    smallint;
  v_total   int;
  v_min     int := (public.setting('question_min_answers', '20'::jsonb))::int;
  v_results jsonb := null;
begin
  select a.option into v_mine from public.question_answers a
   where a.question_id = p_question.id and a.user_id = p_user;

  select count(*) into v_total from public.question_answers where question_id = p_question.id;

  if v_mine is not null and v_total >= v_min then
    select jsonb_agg(round(100.0 * coalesce(c.n, 0) / v_total)::int order by o.i)
      into v_results
      from generate_series(0, cardinality(p_question.options) - 1) as o(i)
      left join (select option, count(*) n from public.question_answers
                  where question_id = p_question.id group by option) c on c.option = o.i;
  end if;

  return jsonb_build_object(
    'id',        p_question.id,
    'question',  p_question.question,
    'options',   to_jsonb(p_question.options),
    'my_option', v_mine,
    'results',   v_results,   -- null until the viewer has answered AND enough people have
    'answered',  case when v_results is not null then v_total else null end
  );
end;
$$;

revoke execute on function
  public.get_campus_info(), public.get_campus_events(), public.rsvp_event(uuid, boolean),
  public.get_social_poll(), public.vote_social_poll(uuid, int), public.admin_campus_counts()
from public, anon, authenticated;
grant execute on function
  public.get_campus_info(), public.get_campus_events(), public.rsvp_event(uuid, boolean),
  public.get_social_poll(), public.vote_social_poll(uuid, int), public.admin_campus_counts()
to authenticated;
