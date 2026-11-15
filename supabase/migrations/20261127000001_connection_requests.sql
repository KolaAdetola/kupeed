-- Kupeed · Find by handle and connection requests (needs 20261127000000_handles.sql first).
--
-- A request is a deliberate "hi, can we connect?" from someone who has your handle. Accepting it makes an ordinary match, so chat,
-- games, meetups and couples work as usual. Declining is silent: the sender only ever sees "Request sent".

create table public.connection_requests (
  id            uuid primary key default gen_random_uuid(),
  from_user     uuid not null references public.profiles (id) on delete cascade,
  to_user       uuid not null references public.profiles (id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at    timestamptz not null default now(),
  responded_at  timestamptz,
  check (from_user <> to_user),
  unique (from_user, to_user)   -- one ask per direction, ever: a decline can't be nagged
);
-- One pending request per pair, whichever way round.
create unique index connection_requests_pending_pair_uq
  on public.connection_requests (least(from_user, to_user), greatest(from_user, to_user)) where status = 'pending';
create index connection_requests_to_idx on public.connection_requests (to_user, created_at desc) where status = 'pending';

alter table public.connection_requests enable row level security;
-- Defence in depth: even if a grant were added later, you'd see requests you got, and ones you sent unless declined.
create policy "own requests" on public.connection_requests for select to authenticated
  using (to_user = (select auth.uid()) or (from_user = (select auth.uid()) and status <> 'declined'));
-- Students never touch the table: reads and writes are RPCs only.
revoke all on public.connection_requests from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Blocking, hiding and ending an account cancel pending requests (they just read as declined; nobody is told)
-- ---------------------------------------------------------------------
create or replace function public.cancel_requests_between(a uuid, b uuid)
returns void language sql security definer set search_path = '' as $$
  update public.connection_requests set status = 'declined', responded_at = now()
   where status = 'pending' and ((from_user = a and to_user = b) or (from_user = b and to_user = a))
$$;
revoke execute on function public.cancel_requests_between(uuid, uuid) from public, anon, authenticated;

create or replace function public.cancel_requests_on_block()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.cancel_requests_between(new.blocker_id, new.blocked_id);
  return new;
end;
$$;
create trigger blocks_cancel_requests after insert on public.blocks
  for each row execute function public.cancel_requests_on_block();

create or replace function public.cancel_requests_on_hide()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.hidden_user_id is not null then perform public.cancel_requests_between(new.owner_id, new.hidden_user_id); end if;
  return new;
end;
$$;
create trigger hidden_profiles_cancel_requests after insert on public.hidden_profiles
  for each row execute function public.cancel_requests_on_hide();

create or replace function public.cancel_requests_on_account_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.connection_requests set status = 'declined', responded_at = now()
   where status = 'pending' and new.id in (from_user, to_user);
  return new;
end;
$$;
create trigger profiles_cancel_requests after update of account_status on public.profiles
  for each row when (new.account_status in ('suspended', 'banned') and old.account_status is distinct from new.account_status)
  execute function public.cancel_requests_on_account_change();

-- ---------------------------------------------------------------------
-- find_by_handle: exact match only. Null for every kind of "no", so the caller can't tell why. 20 lookups an hour.
-- ---------------------------------------------------------------------
create or replace function public.find_by_handle(p_handle text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := auth.uid();
  v_h      text := public.normalize_handle(p_handle);
  v_log    bigint;
  v_target uuid;
  v_out    jsonb;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do that right now' using errcode = '42501';
  end if;
  v_log := public.handle_rate_check(v_me, 'find', 20);

  if v_h !~ '^[a-z0-9_.]{3,20}$' then return null; end if;
  select p.id into v_target from public.profiles p where p.handle = v_h;
  if v_target is null or not public.handle_reachable(v_me, v_target) then return null; end if;

  update public.handle_lookups set target_id = v_target where id = v_log;

  select jsonb_build_object(
           'user_id',    p.id,
           'handle',     p.handle,
           'first_name', p.first_name,
           'course',     c.name,
           'year_level', case when p.show_year then p.year_level end,
           'photo', (select jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path)
                       from public.profile_photos ph
                      where ph.user_id = p.id and ph.status = 'approved' and ph.position = 0),
           'match_id',   public.active_match_id(v_me, p.id),
           -- Only what I did or can answer. A declined request still reads as "sent".
           'request',    case
                           when exists (select 1 from public.connection_requests r where r.from_user = v_me and r.to_user = p.id) then 'sent'
                           when exists (select 1 from public.connection_requests r where r.from_user = p.id and r.to_user = v_me and r.status = 'pending') then 'incoming'
                         end)
    into v_out
    from public.profiles p
    left join public.courses c on c.id = p.course_id
   where p.id = v_target;
  return v_out;
end;
$$;

-- Makes the match for an accepted request (never resurrects an ended one). Returns its id, or null if there is none.
create or replace function public.connect_match(a uuid, b uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_match uuid;
begin
  insert into public.matches (user_a, user_b) values (least(a, b), greatest(a, b))
  on conflict (user_a, user_b) do nothing
  returning id into v_match;
  return coalesce(v_match, public.active_match_id(a, b));
end;
$$;
revoke execute on function public.connect_match(uuid, uuid) from public, anon, authenticated;

-- { status: 'sent' | 'matched', match_id }. Anything that can't be done (blocked, not findable, ...) quietly answers 'sent' and stores nothing.
create or replace function public.send_connection_request(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_rev   public.connection_requests;
  v_match uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_discoverable(v_me) then
    raise exception 'Your account can''t do that right now' using errcode = '42501';
  end if;
  perform public.handle_rate_check(v_me, 'send', 30);

  v_match := public.active_match_id(v_me, p_target);
  if v_match is not null then return jsonb_build_object('status', 'matched', 'match_id', v_match); end if;

  if not public.handle_reachable(v_me, p_target)
     or not exists (select 1 from public.handle_lookups l
                     where l.user_id = v_me and l.target_id = p_target and l.kind = 'find' and l.at > now() - interval '1 day') then
    return jsonb_build_object('status', 'sent');
  end if;
  if (select count(*) from public.connection_requests where from_user = v_me and status = 'pending') >= 20 then
    raise exception 'You have a lot of requests waiting. Give people some time to answer.' using errcode = 'P0001', hint = 'too_many_pending';
  end if;

  -- They already asked me: that's a yes from both sides.
  select * into v_rev from public.connection_requests where from_user = p_target and to_user = v_me and status = 'pending';
  if found then
    v_match := public.connect_match(v_me, p_target);
    if v_match is not null then
      update public.connection_requests set status = 'accepted', responded_at = now() where id = v_rev.id;
      return jsonb_build_object('status', 'matched', 'match_id', v_match);
    end if;
    return jsonb_build_object('status', 'sent');
  end if;

  insert into public.connection_requests (from_user, to_user) values (v_me, p_target)
  on conflict (from_user, to_user) do nothing;
  return jsonb_build_object('status', 'sent');
end;
$$;

create or replace function public.respond_connection_request(p_request uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_req   public.connection_requests;
  v_match uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  select * into v_req from public.connection_requests where id = p_request and to_user = v_me and status = 'pending' for update;
  if not found then raise exception 'Request not available' using errcode = 'P0002'; end if;

  if not p_accept then
    update public.connection_requests set status = 'declined', responded_at = now() where id = v_req.id;
    return jsonb_build_object('matched', false);
  end if;

  if not public.is_discoverable(v_me) or not public.is_in_good_standing(v_req.from_user)
     or public.is_blocked_or_hidden(v_me, v_req.from_user) then
    update public.connection_requests set status = 'declined', responded_at = now() where id = v_req.id;
    raise exception 'Request not available' using errcode = 'P0002';
  end if;
  v_match := public.connect_match(v_me, v_req.from_user);
  if v_match is null then
    update public.connection_requests set status = 'declined', responded_at = now() where id = v_req.id;
    raise exception 'Request not available' using errcode = 'P0002';
  end if;
  update public.connection_requests set status = 'accepted', responded_at = now() where id = v_req.id;
  return jsonb_build_object('matched', true, 'match_id', v_match,
                            'other', public.profile_card(v_me, v_req.from_user, false));
end;
$$;

-- Requests waiting for me. Only first name, photo, course and year: the same minimal card as search.
create or replace function public.get_my_connection_requests()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'user_id', p.id, 'handle', p.handle, 'first_name', p.first_name,
           'course', c.name, 'year_level', case when p.show_year then p.year_level end,
           'photo', (select jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path)
                       from public.profile_photos ph where ph.user_id = p.id and ph.status = 'approved' and ph.position = 0),
           'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
    from public.connection_requests r
    join public.profiles p on p.id = r.from_user
    left join public.courses c on c.id = p.course_id
   where r.to_user = auth.uid() and r.status = 'pending'
     and public.is_in_good_standing(p.id)
     and not public.is_blocked_or_hidden(auth.uid(), p.id)
$$;

-- People who sent me a request may show me their photo while it waits.
create or replace function public.can_view_profile(p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or p_target is null then false
    when p_target = auth.uid() then true
    when public.is_staff() then true
    else public.is_in_good_standing(auth.uid())
     and public.is_in_good_standing(p_target)
     and not public.is_blocked_or_hidden(auth.uid(), p_target)
     and (exists (select 1 from public.daily_suggestions ds
                  where ds.user_id = auth.uid() and ds.suggested_id = p_target
                    and ds.for_date >= current_date - 30)
          or public.active_match_id(auth.uid(), p_target) is not null
          or exists (select 1 from public.handle_lookups l
                      where l.user_id = auth.uid() and l.target_id = p_target and l.at > now() - interval '1 hour')
          or exists (select 1 from public.connection_requests r
                      where r.from_user = p_target and r.to_user = auth.uid() and r.status = 'pending'))
  end
$$;

grant execute on function public.find_by_handle(text)                    to authenticated;
grant execute on function public.send_connection_request(uuid)           to authenticated;
grant execute on function public.respond_connection_request(uuid, boolean) to authenticated;
grant execute on function public.get_my_connection_requests()            to authenticated;

-- ---------------------------------------------------------------------
-- Admin: see the handle, and reset an offensive one. A reset is audited and the student is told, with no blame, to pick a new one.
-- ---------------------------------------------------------------------
create or replace function public.admin_reset_handle(p_user uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
  v_old   text;
begin
  if not public.staff_sees_user(p_user) then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;
  select handle into v_old from public.profiles where id = p_user for update;
  if v_old is null then raise exception 'No handle to reset' using errcode = 'P0002'; end if;

  update public.profiles set handle = null, handle_changed_at = null where id = p_user;
  update public.connection_requests set status = 'declined', responded_at = now() where status = 'pending' and from_user = p_user;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note', p_user, coalesce(nullif(btrim(p_note), ''), 'Handle reset'),
          jsonb_build_object('setting', 'handle_reset', 'old_handle', v_old));

  insert into public.user_notices (user_id, kind, title, body)
  values (p_user, 'info', 'Your handle was reset',
          'Your handle didn''t meet our guidelines, so we removed it. You can choose a new one any time from your profile.');
end;
$$;
revoke execute on function public.admin_reset_handle(uuid, text) from public, anon;
grant  execute on function public.admin_reset_handle(uuid, text) to authenticated;

-- The handle shows in user search (searchable, with or without the @) and on the user page. A campus rep sees it too: it is public by design.
create or replace function public.admin_user_detail(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'verifier', 'campus_rep']::public.staff_role[]);
  v_out   jsonb;
begin
  if not public.staff_sees_user(p_user) then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;

  v_out := (
    select jsonb_build_object(
      'profile', public.profile_card(p.id, p.id, true) || jsonb_build_object(
                   'verification_status', p.verification_status,
                   'verification_method', p.verification_method,
                   'account_status', p.account_status,
                   'suspended_until', p.suspended_until,
                   'is_paused', p.is_paused,
                   'handle', p.handle,
                   'joined_at', p.created_at,
                   'last_active_at', p.last_active_at,
                   'school_email', pp.school_email,
                   'birth_date', pp.birth_date,
                   'hall', (select name from public.halls where id = p.hall_id)),
      'activity_30d', jsonb_build_object(
        'matches',          (select count(*) from public.matches m where p.id in (m.user_a, m.user_b) and m.created_at > now() - interval '30 days'),
        'chats_active',     (select count(distinct x.match_id) from public.messages x where x.sender_id = p.id and x.created_at > now() - interval '30 days'),
        'reports_received', (select count(*) from public.reports r where r.reported_id = p.id and r.created_at > now() - interval '30 days'),
        'reports_filed',    (select count(*) from public.reports r where r.reporter_id = p.id and r.created_at > now() - interval '30 days'),
        'times_blocked',    (select count(*) from public.blocks b where b.blocked_id = p.id and b.created_at > now() - interval '30 days')),
      'moderation_history', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'action', m.action, 'by', m.actor_name, 'note', m.note, 'ends_at', m.ends_at,
                 'report_ref', (select ref from public.reports where id = m.report_id), 'at', m.created_at)
               order by m.created_at desc), '[]'::jsonb)
        from public.moderation_actions m where m.target_user_id = p.id),
      'reports', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'id', r.id, 'ref', r.ref, 'reason', rc.label, 'severity', r.severity,
                 'status', r.status, 'resolution', r.resolution, 'at', r.created_at)
               order by r.created_at desc), '[]'::jsonb)
        from public.reports r join public.report_categories rc on rc.id = r.category_id
        where r.reported_id = p.id),
      'verification_requests', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'id', v.id, 'method', v.method, 'status', v.status, 'reject_reason', v.reject_reason,
                 'submitted_at', v.created_at, 'reviewed_at', v.reviewed_at)
               order by v.created_at desc), '[]'::jsonb)
        from public.verification_requests v where v.user_id = p.id)
    )
    from public.profiles p
    left join public.profile_private pp on pp.user_id = p.id
    where p.id = p_user
  );
  -- A campus representative sees who someone is on the app, not their email or birth date.
  if v_staff.role = 'campus_rep' and v_out is not null and v_out -> 'profile' is not null then
    v_out := jsonb_set(v_out, '{profile}', (v_out -> 'profile') - 'school_email' - 'birth_date' - 'hall');
  end if;
  return v_out;
end;
$$;

create or replace function public.admin_search_users(
  p_query   text default null,
  p_filter  text default 'all',
  p_limit   int  default 50,
  p_offset  int  default 0,
  p_campus  uuid default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'verifier', 'campus_rep']::public.staff_role[]);
  v_cs    uuid[] := public.staff_campus_ids(p_campus);
  v_rep   boolean;
begin
  v_rep := v_staff.role = 'campus_rep';
  return (
    select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.joined_at desc), '[]'::jsonb)
    from (
      select p.id as user_id, p.first_name, p.handle, c.name as course, p.year_level,
             p.verification_status, p.account_status, p.suspended_until,
             (select count(*) from public.reports r where r.reported_id = p.id)::int as reports,
             case when v_rep then null else u.email end as email,
             case when v_rep then null else pp.school_email end as school_email,
             p.created_at as joined_at, p.last_active_at, k.short_name as campus
      from public.profiles p
      join auth.users u on u.id = p.id
      left join public.profile_private pp on pp.user_id = p.id
      left join public.courses c on c.id = p.course_id
      left join public.campuses k on k.id = p.campus_id
      -- An admin also sees people with no campus yet (a new account, a staff login) when looking at everything.
      where (p.campus_id = any (v_cs) or (p.campus_id is null and v_staff.role = 'admin' and p_campus is null))
        and (p_query is null or btrim(p_query) = ''
             or p.first_name ilike '%' || p_query || '%'
             or p.handle ilike '%' || ltrim(btrim(p_query), '@') || '%'
             or p.id::text = p_query
             or (not v_rep and (u.email ilike '%' || p_query || '%' or pp.school_email ilike '%' || p_query || '%')))
        and case p_filter
              when 'has_reports' then exists (select 1 from public.reports r where r.reported_id = p.id)
              when 'suspended'   then p.account_status = 'suspended'
              when 'banned'      then p.account_status = 'banned'
              when 'unverified'  then p.verification_status in ('unverified', 'rejected', 'reupload_requested')
              when 'pending'     then p.verification_status = 'pending'
              else true
            end
      order by p.created_at desc
      limit least(p_limit, 200) offset p_offset
    ) x
  );
end;
$$;
