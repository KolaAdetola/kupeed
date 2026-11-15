-- Kupeed · Web push, part 2: subscriptions, settings, who gets what and when.
--
-- (Run after 20261107000000_web_push.sql and 20261127000001_connection_requests.sql. Then redeploy the send-push function.)
--
--   1. push_tokens becomes endpoint / p256dh / auth columns, written only through register_push_subscription and
--      remove_push_subscription. A device that changes hands moves to whoever is signed in now (before, a failed update
--      could leave the old person's notifications arriving on someone else's phone).
--   2. user_settings: connection requests toggle, quiet hours (default 23:00 to 07:00 Lagos) and "show message previews".
--   3. The database decides who may be told and when (toggle, account standing, quiet hours); the function only formats and
--      sends. That keeps the rules in one tested place.
--   4. New triggers: connection request, verification result, report result. Daily picks go out at 07:30 Lagos (06:30 UTC).

-- ---------------------------------------------------------------------
-- 1. Subscriptions
-- ---------------------------------------------------------------------
alter table public.push_tokens
  add column endpoint     text,
  add column p256dh       text,
  add column auth         text,
  add column user_agent   text,
  add column last_used_at timestamptz not null default now();

-- Move what is already saved (a JSON subscription in "token") into the new columns. Anything unreadable is dropped: the
-- app saves it again the next time it opens.
do $$
declare r record; j jsonb;
begin
  for r in select id, token from public.push_tokens where token is not null loop
    begin
      j := r.token::jsonb;
      update public.push_tokens
         set endpoint = j ->> 'endpoint', p256dh = j -> 'keys' ->> 'p256dh', auth = j -> 'keys' ->> 'auth'
       where id = r.id;
    exception when others then
      null;
    end;
  end loop;
end $$;
delete from public.push_tokens where endpoint is null or p256dh is null or auth is null;

alter table public.push_tokens
  alter column endpoint set not null,
  alter column p256dh set not null,
  alter column auth set not null,
  alter column token drop not null;
create unique index push_tokens_endpoint_uq on public.push_tokens (endpoint);

-- Students no longer touch the table. The policies stay as a second lock: insert and delete of your own rows only.
drop policy if exists "own all" on public.push_tokens;
create policy "own insert" on public.push_tokens for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own delete" on public.push_tokens for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_tokens from authenticated;

-- Saves this device for whoever is signed in. If the same device was saved under someone else, it moves to the caller.
create or replace function public.register_push_subscription(
  p_endpoint   text,
  p_p256dh     text,
  p_auth       text,
  p_user_agent text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_endpoint is null or length(p_endpoint) not between 20 and 2000 or p_endpoint !~ '^https://[^[:space:]]+$'
     or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{20,30}$' then
    raise exception 'That isn''t a valid notification subscription' using errcode = 'P0001';
  end if;

  insert into public.push_tokens (user_id, endpoint, p256dh, auth, user_agent, platform)
  values (v_me, p_endpoint, p_p256dh, p_auth, left(nullif(btrim(p_user_agent), ''), 120), 'web')
  on conflict (endpoint) do update
     set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
         user_agent = excluded.user_agent, last_used_at = now();

  -- A person keeps their ten most recent devices.
  delete from public.push_tokens
   where user_id = v_me
     and id not in (select id from public.push_tokens where user_id = v_me order by last_used_at desc limit 10);
end;
$$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  delete from public.push_tokens where endpoint = p_endpoint and user_id = auth.uid();
end;
$$;

grant execute on function public.register_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Settings
-- ---------------------------------------------------------------------
-- notify_announcements is now "Updates and safety" (verification, report results, safety notes).
alter table public.user_settings
  add column notify_connections    boolean not null default true,
  add column quiet_hours_enabled   boolean not null default true,
  add column quiet_start           time    not null default '23:00',
  add column quiet_end             time    not null default '07:00',
  add column show_message_previews boolean not null default false;   -- off: nothing personal on a lock screen

-- ---------------------------------------------------------------------
-- 3. Who may be told, and when
-- ---------------------------------------------------------------------
create or replace function public.push_in_quiet_hours(p_enabled boolean, p_start time, p_end time)
returns boolean language sql stable set search_path = '' as $$
  select case
    when not coalesce(p_enabled, true) then false
    when coalesce(p_start, time '23:00') = coalesce(p_end, time '07:00') then false
    when coalesce(p_start, time '23:00') < coalesce(p_end, time '07:00')
      then (now() at time zone 'Africa/Lagos')::time >= coalesce(p_start, time '23:00')
       and (now() at time zone 'Africa/Lagos')::time <  coalesce(p_end, time '07:00')
    else (now() at time zone 'Africa/Lagos')::time >= coalesce(p_start, time '23:00')
      or (now() at time zone 'Africa/Lagos')::time <  coalesce(p_end, time '07:00')
  end
$$;
revoke execute on function public.push_in_quiet_hours(boolean, time, time) from public, anon, authenticated;

-- The devices that may be sent this kind of notification right now. Applies the person's toggle, quiet hours (match, message,
-- daily and connection pushes are DROPPED during them, not delayed; verification and report results still go) and account
-- standing (suspended and banned people get nothing). One row per device.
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

-- A page of people whose daily picks are ready, with their devices. Keyset paging by user id.
create or replace function public.push_daily_targets(p_date date, p_after uuid default null, p_limit int default 200)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids  uuid[];
begin
  select coalesce(array_agg(x.user_id order by x.user_id), '{}') into v_ids
    from (select distinct ds.user_id from public.daily_suggestions ds
           where ds.for_date = p_date and ds.decided_at is null and (p_after is null or ds.user_id > p_after)
           order by ds.user_id limit greatest(least(p_limit, 500), 1)) x;
  return jsonb_build_object(
    'count', coalesce(array_length(v_ids, 1), 0),
    'last',  case when array_length(v_ids, 1) > 0 then v_ids[array_length(v_ids, 1)] end,
    'rows',  coalesce((select jsonb_agg(to_jsonb(r)) from public.push_recipients('daily', v_ids) r), '[]'::jsonb));
end;
$$;

-- What happened, for a row the triggers pointed at: { kind, to: [user ids], match_id, names: {user id: other person's first name} }.
-- Names are only used when the recipient turned previews on. Message text is never read here.
create or replace function public.push_event(p_table text, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_msg   record;
  v_match record;
  v_req   record;
  v_actor uuid;
  v_to    uuid[];
  v_status text;
begin
  if p_table = 'messages' then
    select id, match_id, sender_id into v_msg from public.messages where id = p_id;
    if not found or v_msg.sender_id is null then return null; end if;
    select user_a, user_b, ended_at into v_match from public.matches where id = v_msg.match_id;
    if not found or v_match.ended_at is not null then return null; end if;
    v_to := array[case when v_match.user_a = v_msg.sender_id then v_match.user_b else v_match.user_a end];
    return jsonb_build_object('kind', 'message', 'to', to_jsonb(v_to), 'match_id', v_msg.match_id,
             'names', jsonb_build_object(v_to[1]::text, (select first_name from public.profiles where id = v_msg.sender_id)));

  elsif p_table = 'matches' then
    select user_a, user_b, ended_at into v_match from public.matches where id = p_id;
    if not found or v_match.ended_at is not null then return null; end if;
    -- The person who just said "Interested" is looking at the confetti already, so tell the other one. If unclear, tell both.
    select d.actor_id into v_actor from public.decisions d
     where d.decision = 'interested' and d.actor_id in (v_match.user_a, v_match.user_b) and d.target_id in (v_match.user_a, v_match.user_b)
     order by d.updated_at desc limit 1;
    v_to := case when v_actor is null then array[v_match.user_a, v_match.user_b]
                 when v_actor = v_match.user_a then array[v_match.user_b] else array[v_match.user_a] end;
    return jsonb_build_object('kind', 'match', 'to', to_jsonb(v_to), 'match_id', p_id,
             'names', jsonb_build_object(
               v_match.user_a::text, (select first_name from public.profiles where id = v_match.user_b),
               v_match.user_b::text, (select first_name from public.profiles where id = v_match.user_a)));

  elsif p_table = 'connection_requests' then
    select to_user, status into v_req from public.connection_requests where id = p_id;
    if not found or v_req.status <> 'pending' then return null; end if;
    return jsonb_build_object('kind', 'connection', 'to', jsonb_build_array(v_req.to_user));

  elsif p_table = 'verification_requests' then
    select user_id, status::text as status into v_req from public.verification_requests where id = p_id;
    if not found or v_req.status = 'pending' then return null; end if;
    return jsonb_build_object('kind', 'verification', 'to', jsonb_build_array(v_req.user_id),
             'outcome', case when v_req.status = 'approved' then 'approved' else 'attention' end);

  elsif p_table = 'reports' then
    select reporter_id, status::text as status into v_req from public.reports where id = p_id;
    if not found or v_req.reporter_id is null or v_req.status not in ('resolved', 'dismissed') then return null; end if;
    return jsonb_build_object('kind', 'report', 'to', jsonb_build_array(v_req.reporter_id));
  end if;
  return null;
end;
$$;

-- Bookkeeping after a send.
create or replace function public.push_forget(p_endpoints text[])
returns int language sql security definer set search_path = '' as $$
  with d as (delete from public.push_tokens where endpoint = any (p_endpoints) returning 1) select count(*)::int from d
$$;
create or replace function public.push_touch(p_endpoints text[])
returns void language sql security definer set search_path = '' as $$
  update public.push_tokens set last_used_at = now() where endpoint = any (p_endpoints)
$$;

-- "Send me a test notification": five an hour per person.
create table public.push_test_log (
  user_id uuid not null references public.profiles (id) on delete cascade,
  at      timestamptz not null default now()
);
create index push_test_log_idx on public.push_test_log (user_id, at desc);
alter table public.push_test_log enable row level security;
revoke all on public.push_test_log from public, anon, authenticated;

create or replace function public.push_test_gate(p_user uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_test_log where at < now() - interval '1 day';
  if (select count(*) from public.push_test_log where user_id = p_user and at > now() - interval '1 hour') >= 5 then
    return false;
  end if;
  insert into public.push_test_log (user_id) values (p_user);
  return true;
end;
$$;

-- Only the Edge Function (service role) runs these.
revoke execute on function public.push_recipients(text, uuid[])          from public, anon, authenticated;
revoke execute on function public.push_daily_targets(date, uuid, int)    from public, anon, authenticated;
revoke execute on function public.push_event(text, uuid)                 from public, anon, authenticated;
revoke execute on function public.push_forget(text[])                    from public, anon, authenticated;
revoke execute on function public.push_touch(text[])                     from public, anon, authenticated;
revoke execute on function public.push_test_gate(uuid)                   from public, anon, authenticated;
grant execute on function public.push_recipients(text, uuid[])           to service_role;
grant execute on function public.push_daily_targets(date, uuid, int)     to service_role;
grant execute on function public.push_event(text, uuid)                  to service_role;
grant execute on function public.push_forget(text[])                     to service_role;
grant execute on function public.push_touch(text[])                      to service_role;
grant execute on function public.push_test_gate(uuid)                    to service_role;

-- ---------------------------------------------------------------------
-- 4. Triggers and the daily time
-- ---------------------------------------------------------------------
create trigger connection_requests_push after insert on public.connection_requests
  for each row execute function public.push_on_insert();

create or replace function public.push_on_status_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status then
    perform public.push_call(jsonb_build_object('table', tg_table_name, 'type', tg_op, 'id', new.id));
  end if;
  return null;
exception when others then
  return null;
end;
$$;
revoke execute on function public.push_on_status_change() from public, anon, authenticated;

create trigger verification_requests_push after update of status on public.verification_requests
  for each row execute function public.push_on_status_change();
create trigger reports_push after update of status on public.reports
  for each row execute function public.push_on_status_change();

-- Daily picks: 07:30 Lagos = 06:30 UTC (the picks are built at 06:00 Lagos, and the default quiet hours end at 07:00).
do $$
begin
  perform cron.schedule('push-daily-drop', '30 6 * * *', $cmd$select public.push_call('{"job": "daily_drop"}'::jsonb)$cmd$);
exception when others then
  raise notice 'pg_cron unavailable here (%). Schedule push-daily-drop at 30 6 * * * once it is enabled.', sqlerrm;
end
$$;
