-- Safe meetup, part 2 of 2 (run 20261117000000_meetup_message_kind.sql first).
--
-- Meetup spots (set by staff), meetup plans between the two people in a match, a share link a student can
-- send to a trusted friend, and check-ins. Students never touch these tables directly: every change goes
-- through a function, and the public share page reads through get_shared_plan(token) only.

-- 1. Meetup spots ------------------------------------------------------------------------------------
create table public.meetup_spots (
  id          uuid primary key default gen_random_uuid(),
  campus_id   uuid not null references public.campuses (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  description text not null default '' check (char_length(description) <= 200),
  tags        text[] not null default '{}' check (cardinality(tags) <= 4),
  icon        text not null default 'map-pin'
              check (icon in ('map-pin', 'coffee', 'book-open', 'utensils', 'trees', 'building', 'sun', 'users')),
  sort        int not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
create index meetup_spots_campus_idx on public.meetup_spots (campus_id, sort);

alter table public.meetup_spots enable row level security;
revoke all on public.meetup_spots from anon, authenticated;
grant select, insert, update on public.meetup_spots to authenticated;

-- Students read the active spots of their own campus. Staff read all of them.
create policy "students read active spots" on public.meetup_spots for select to authenticated
  using (
    is_active
    and campus_id = (select p.campus_id from public.profiles p where p.id = (select auth.uid()))
  );
create policy "staff read spots" on public.meetup_spots for select to authenticated
  using (public.is_staff());
create policy "leads add spots" on public.meetup_spots for insert to authenticated
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "leads edit spots" on public.meetup_spots for update to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));

-- A few starting places for the pilot campus. They are ordinary rows: rename or switch them off in
-- Admin > Settings > Meetup spots. Nothing is added if there are already spots or no campus yet.
insert into public.meetup_spots (campus_id, name, description, tags, icon, sort)
select c.id, s.name, s.description, s.tags, s.icon, s.sort
from (select id from public.campuses order by created_at limit 1) c
cross join (values
  ('Main cafeteria',      'Busy at most hours, with plenty of people around.',  array['Busy', 'Public'],        'utensils', 10),
  ('Library entrance',    'Well lit, with staff and security close by.',        array['Well lit', 'Quiet'],     'book-open', 20),
  ('Student centre',      'A central, open space where people pass all day.',   array['Central', 'Public'],     'building', 30),
  ('Sports field stands', 'Open air and in view of the whole field.',           array['Open air', 'Daylight'],  'trees', 40)
) as s(name, description, tags, icon, sort)
where not exists (select 1 from public.meetup_spots);

-- 2. Plans -------------------------------------------------------------------------------------------
create table public.meetup_plans (
  id           uuid primary key default gen_random_uuid(),
  match_id     uuid not null references public.matches (id) on delete cascade,
  proposed_by  uuid not null references public.profiles (id) on delete cascade,
  spot_id      uuid not null references public.meetup_spots (id) on delete restrict,
  starts_at    timestamptz not null,
  status       text not null default 'proposed'
               check (status in ('proposed', 'accepted', 'declined', 'cancelled', 'done')),
  -- When the app asks "All good?": 90 minutes after the plan starts.
  check_in_at  timestamptz not null,
  responded_at timestamptz,
  created_at   timestamptz not null default now()
);
create index meetup_plans_match_idx on public.meetup_plans (match_id, created_at desc);

-- Who has tapped "All good?". Kept per person (not one column on the plan), so a friend who was sent
-- someone's link only ever sees whether THAT person checked in, never the other one's answer.
create table public.meetup_check_ins (
  plan_id        uuid not null references public.meetup_plans (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  checked_in_at  timestamptz not null default now(),
  primary key (plan_id, user_id)
);

create table public.plan_shares (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.meetup_plans (id) on delete cascade,
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  -- 64 hex characters = 256 random bits (two random UUIDs, which Postgres draws from its secure generator).
  token       text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  expires_at  timestamptz not null,
  created_at  timestamptz not null default now()
);
create index plan_shares_plan_idx on public.plan_shares (plan_id, owner_id);

alter table public.meetup_plans enable row level security;
alter table public.meetup_check_ins enable row level security;
alter table public.plan_shares enable row level security;
revoke all on public.meetup_plans, public.meetup_check_ins, public.plan_shares from anon, authenticated;
grant select on public.meetup_plans to authenticated;

-- Only the two people in the match can read a plan. Nobody can write to it directly.
create policy "members read plans" on public.meetup_plans for select to authenticated
  using (public.is_match_member(match_id));
-- (check-ins and shares have no policy at all: they are reached only through the functions below)

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.meetup_plans;
  end if;
exception when duplicate_object then null;
end $$;

-- 3. Chat: the invite card is a message of kind 'meetup' -----------------------------------------------
alter table public.messages add column plan_id uuid references public.meetup_plans (id) on delete cascade;

-- Replace the content check so it also knows about 'meetup' (the old one is found by what it checks).
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.messages'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%starter_id%'
  loop
    execute format('alter table public.messages drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.messages add constraint messages_content_check check (
     (kind = 'text'    and body is not null and char_length(btrim(body)) between 1 and 1000 and sticker is null)
  or (kind = 'sticker' and body is null and sticker ~ '^[a-z0-9_-]{1,32}$')
  or (kind = 'starter' and body is not null and starter_id is not null and sticker is null)
  or (kind = 'meetup'  and body is null and sticker is null and starter_id is null and plan_id is not null)
);
alter table public.messages add constraint messages_plan_only_meetup check (plan_id is null or kind = 'meetup');

-- A student can't post an invite card by hand: only propose_meetup() does, for a real plan.
drop policy "members send" on public.messages;
create policy "members send" on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and kind <> 'meetup'
    and read_at is null
    and public.is_match_member(match_id)
    and public.is_in_good_standing((select auth.uid()))
  );

-- 4. Functions ---------------------------------------------------------------------------------------

-- Propose a plan: puts an invite card in the chat. One open plan per chat at a time.
create or replace function public.propose_meetup(p_match uuid, p_spot uuid, p_starts_at timestamptz)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_plan uuid;
begin
  if v_me is null then
    raise exception 'Please sign in again' using errcode = '28000';
  end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do this right now' using errcode = '42501';
  end if;
  if not public.is_match_member(p_match) then
    raise exception 'This conversation has ended' using errcode = 'P0002';
  end if;
  if not exists (
       select 1 from public.meetup_spots s
       join public.profiles p on p.campus_id = s.campus_id and p.id = v_me
       where s.id = p_spot and s.is_active) then
    raise exception 'That place isn''t available any more' using errcode = 'P0001', hint = 'spot_unavailable';
  end if;
  if p_starts_at is null or p_starts_at < now() + interval '30 minutes' or p_starts_at > now() + interval '30 days' then
    raise exception 'Pick a time that is still to come, within the next 30 days' using errcode = 'P0001', hint = 'time_invalid';
  end if;
  if exists (
       select 1 from public.meetup_plans x
       where x.match_id = p_match and x.status in ('proposed', 'accepted')
         and x.starts_at > now() - interval '3 hours') then
    raise exception 'There is already a plan in this chat' using errcode = 'P0001', hint = 'plan_exists';
  end if;

  insert into public.meetup_plans (match_id, proposed_by, spot_id, starts_at, check_in_at)
  values (p_match, v_me, p_spot, p_starts_at, p_starts_at + interval '90 minutes')
  returning id into v_plan;

  insert into public.messages (match_id, sender_id, kind, plan_id)
  values (p_match, v_me, 'meetup', v_plan);

  return v_plan;
end;
$$;

-- Accept or decline. Only the person who was invited can answer, and only while it's still to come.
create or replace function public.respond_meetup(p_plan uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_plan public.meetup_plans;
begin
  select * into v_plan from public.meetup_plans where id = p_plan for update;
  if not found or not public.is_match_member(v_plan.match_id) then
    raise exception 'This plan isn''t available' using errcode = 'P0002';
  end if;
  if v_plan.proposed_by = v_me then
    raise exception 'The other person answers this invite' using errcode = 'P0001';
  end if;
  if v_plan.status <> 'proposed' or v_plan.starts_at <= now() then
    raise exception 'This invite is no longer open' using errcode = 'P0001', hint = 'plan_closed';
  end if;
  update public.meetup_plans
     set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
   where id = p_plan;
end;
$$;

-- Either person can cancel a plan that hasn't finished.
create or replace function public.cancel_meetup(p_plan uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.meetup_plans;
begin
  select * into v_plan from public.meetup_plans where id = p_plan for update;
  if not found or not exists (
       select 1 from public.matches m where m.id = v_plan.match_id and auth.uid() in (m.user_a, m.user_b)) then
    raise exception 'This plan isn''t available' using errcode = 'P0002';
  end if;
  if v_plan.status not in ('proposed', 'accepted') then
    raise exception 'This plan is already closed' using errcode = 'P0001', hint = 'plan_closed';
  end if;
  update public.meetup_plans set status = 'cancelled', responded_at = now() where id = p_plan;
end;
$$;

-- "All good": the student says they're safe. Allowed from the start time on, and still allowed if the
-- match has since ended, because that's exactly when a friend might be worrying.
create or replace function public.check_in(p_plan uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_plan public.meetup_plans;
begin
  select * into v_plan from public.meetup_plans where id = p_plan for update;
  if not found or not exists (
       select 1 from public.matches m where m.id = v_plan.match_id and v_me in (m.user_a, m.user_b)) then
    raise exception 'This plan isn''t available' using errcode = 'P0002';
  end if;
  if v_plan.status not in ('accepted', 'done') or v_plan.starts_at > now() then
    raise exception 'There''s nothing to check in to yet' using errcode = 'P0001', hint = 'plan_closed';
  end if;
  insert into public.meetup_check_ins (plan_id, user_id) values (p_plan, v_me) on conflict do nothing;
  if (select count(*) from public.meetup_check_ins where plan_id = p_plan) >= 2 then
    update public.meetup_plans set status = 'done' where id = p_plan and status = 'accepted';
  end if;
end;
$$;

-- A link the student can send to a trusted friend. It stops working 12 hours after the plan starts.
-- Asking again gives the same link back, so it can't pile up.
create or replace function public.create_plan_share(p_plan uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_plan public.meetup_plans;
  v_token text;
begin
  select * into v_plan from public.meetup_plans where id = p_plan;
  if not found or not exists (
       select 1 from public.matches m where m.id = v_plan.match_id and v_me in (m.user_a, m.user_b)) then
    raise exception 'This plan isn''t available' using errcode = 'P0002';
  end if;
  if v_plan.status <> 'accepted' then
    raise exception 'You can share a plan once it''s been accepted' using errcode = 'P0001', hint = 'plan_closed';
  end if;
  if v_plan.starts_at + interval '12 hours' <= now() then
    raise exception 'This plan is over' using errcode = 'P0001', hint = 'plan_closed';
  end if;

  select s.token into v_token from public.plan_shares s
   where s.plan_id = p_plan and s.owner_id = v_me and s.expires_at > now()
   order by s.created_at desc limit 1;
  if v_token is null then
    insert into public.plan_shares (plan_id, owner_id, expires_at)
    values (p_plan, v_me, v_plan.starts_at + interval '12 hours')
    returning token into v_token;
  end if;
  return v_token;
end;
$$;

-- The one thing the public share page can read. Returns exactly these fields and nothing else, and
-- returns null for an unknown, expired or no-longer-relevant link (all look the same).
create or replace function public.get_shared_plan(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'sharer_first_name', me.first_name,
    'match_first_name',  them.first_name,
    'match_verified',    them.verification_status = 'verified',
    'spot_name',         sp.name,
    'starts_at',         pl.starts_at,
    'check_in_at',       pl.check_in_at,
    'checked_in',        exists (select 1 from public.meetup_check_ins c where c.plan_id = pl.id and c.user_id = sh.owner_id)
  )
  from public.plan_shares sh
  join public.meetup_plans pl on pl.id = sh.plan_id and pl.status in ('accepted', 'done')
  join public.matches m on m.id = pl.match_id
  join public.profiles me on me.id = sh.owner_id
  join public.profiles them on them.id = case when m.user_a = sh.owner_id then m.user_b else m.user_a end
  join public.meetup_spots sp on sp.id = pl.spot_id
  where length(p_token) = 64 and sh.token = p_token and sh.expires_at > now()
$$;

-- The plans in one chat, for the invite cards.
create or replace function public.get_match_meetups(p_match uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',          pl.id,
    'mine',        pl.proposed_by = auth.uid(),
    'status',      pl.status,
    'starts_at',   pl.starts_at,
    'check_in_at', pl.check_in_at,
    'spot', jsonb_build_object('id', sp.id, 'name', sp.name, 'description', sp.description, 'tags', sp.tags, 'icon', sp.icon),
    'checked_in',  exists (select 1 from public.meetup_check_ins c where c.plan_id = pl.id and c.user_id = auth.uid())
  ) order by pl.created_at), '[]'::jsonb)
  from public.meetup_plans pl
  join public.meetup_spots sp on sp.id = pl.spot_id
  where pl.match_id = p_match and public.is_match_member(p_match)
$$;

-- The plan, if any, that is waiting for this student's "All good?".
create or replace function public.get_due_check_in()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'plan_id',  pl.id,
    'match_id', pl.match_id,
    'first_name', o.first_name,
    'spot_name', sp.name,
    'starts_at', pl.starts_at
  )
  from public.meetup_plans pl
  join public.matches m on m.id = pl.match_id and auth.uid() in (m.user_a, m.user_b)
  join public.profiles o on o.id = case when m.user_a = auth.uid() then m.user_b else m.user_a end
  join public.meetup_spots sp on sp.id = pl.spot_id
  where pl.status = 'accepted'
    and pl.check_in_at <= now()
    and pl.check_in_at > now() - interval '24 hours'
    and not exists (select 1 from public.meetup_check_ins c where c.plan_id = pl.id and c.user_id = auth.uid())
  order by pl.starts_at
  limit 1
$$;

revoke execute on function
  public.propose_meetup(uuid, uuid, timestamptz), public.respond_meetup(uuid, boolean), public.cancel_meetup(uuid),
  public.check_in(uuid), public.create_plan_share(uuid), public.get_shared_plan(text),
  public.get_match_meetups(uuid), public.get_due_check_in()
from public, anon, authenticated;

grant execute on function
  public.propose_meetup(uuid, uuid, timestamptz), public.respond_meetup(uuid, boolean), public.cancel_meetup(uuid),
  public.check_in(uuid), public.create_plan_share(uuid), public.get_match_meetups(uuid), public.get_due_check_in()
to authenticated;

-- The public share page: anyone holding the link, signed in or not.
grant execute on function public.get_shared_plan(text) to anon, authenticated;
