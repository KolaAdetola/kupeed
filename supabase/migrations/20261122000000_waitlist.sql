-- Waitlist for the Kupeed landing page.
--
-- People who aren't students yet leave an email, their year level and a tick that they're 18 or older. Nothing else
-- is collected. They confirm by email (double opt-in) and can unsubscribe with one click.
--
-- Nobody can read or write these tables directly. The landing page talks to the `waitlist` Edge Function, which checks
-- the Cloudflare Turnstile bot test and then calls the functions below as the service role. Those functions are NOT
-- callable by anonymous or signed-in users: otherwise a bot could skip the bot test and call them with the public key.
-- Run after 20261121000001_fix_id_image_cleanup.sql.

-- 1. Tables ------------------------------------------------------------------------------------------------
create table public.waitlist (
  id                   uuid primary key default gen_random_uuid(),
  email                text not null unique
                       check (email = lower(email) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  year_level           text not null check (year_level in ('100L', '200L', '300L', '400L', '500L', 'PG')),
  is_18_plus           boolean not null check (is_18_plus),
  consent_text_version text not null,
  source               text check (source is null or source ~ '^[a-z0-9._-]{1,40}$'),
  -- random 256-bit tokens (two random UUIDs), used in the confirm and unsubscribe links
  confirm_token        text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  unsubscribe_token    text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  confirm_sent_at      timestamptz,
  confirmed_at         timestamptz,
  unsubscribed_at      timestamptz,
  invited_at           timestamptz,
  created_at           timestamptz not null default now()
);
create index waitlist_created_idx on public.waitlist (created_at);

-- For rate limiting only. Holds a one-way hash of the address or connection, never the thing itself, and is emptied
-- after a day.
create table public.waitlist_attempts (
  id         bigint generated always as identity primary key,
  kind       text not null check (kind in ('ip', 'email')),
  key_hash   text not null,
  created_at timestamptz not null default now()
);
create index waitlist_attempts_idx on public.waitlist_attempts (kind, key_hash, created_at);

alter table public.waitlist enable row level security;
alter table public.waitlist_attempts enable row level security;
revoke all on public.waitlist, public.waitlist_attempts from anon, authenticated;
-- No policies at all: only the functions below (and the service role) can touch the data.

-- 2. Joining -------------------------------------------------------------------------------------------------
-- Returns what the Edge Function needs to send the confirmation email: {send, email, confirm_token, unsubscribe_token}.
-- The function itself always tells the visitor "you're on the list", whatever happened here, so nobody can use the form
-- to find out who is on the list. Only a bad email, a bad year level, a missing 18+ tick or too many tries from one
-- connection are reported back.
create or replace function public.join_waitlist(
  p_email           text,
  p_year_level      text,
  p_is_18_plus      boolean,
  p_source          text default null,
  p_ip_hash         text default null,
  p_consent_version text default '1.0'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_ehash   text;
  v_source  text := nullif(left(regexp_replace(lower(coalesce(p_source, '')), '[^a-z0-9._-]', '', 'g'), 40), '');
  v_row     public.waitlist;
  v_send    boolean := false;
begin
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That doesn''t look like an email address' using errcode = 'P0001', hint = 'invalid_email';
  end if;
  if p_year_level is null or p_year_level not in ('100L', '200L', '300L', '400L', '500L', 'PG') then
    raise exception 'Choose your level' using errcode = 'P0001', hint = 'invalid_year';
  end if;
  if p_is_18_plus is not true then
    raise exception 'Kupeed is for people aged 18 and over' using errcode = 'P0001', hint = 'not_18';
  end if;

  -- Too many tries from one connection: tell them calmly (this says nothing about any email address).
  if p_ip_hash is not null then
    if (select count(*) from public.waitlist_attempts
         where kind = 'ip' and key_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 10 then
      raise exception 'Too many tries. Please wait a little and try again' using errcode = 'P0001', hint = 'rate_limited';
    end if;
    insert into public.waitlist_attempts (kind, key_hash) values ('ip', p_ip_hash);
  end if;

  v_ehash := encode(sha256(convert_to(v_email, 'utf8')), 'hex');
  -- Per address: at most 3 confirmation emails a day. Over that, we quietly do nothing (and still say "you're on the list").
  if (select count(*) from public.waitlist_attempts
       where kind = 'email' and key_hash = v_ehash and created_at > now() - interval '1 day') >= 3 then
    return jsonb_build_object('send', false);
  end if;
  insert into public.waitlist_attempts (kind, key_hash) values ('email', v_ehash);

  select * into v_row from public.waitlist where email = v_email for update;
  if not found then
    insert into public.waitlist (email, year_level, is_18_plus, consent_text_version, source, confirm_sent_at)
    values (v_email, p_year_level, true, coalesce(p_consent_version, '1.0'), v_source, now())
    on conflict (email) do nothing
    returning * into v_row;
    v_send := v_row.id is not null;
  elsif v_row.unsubscribed_at is not null then
    -- They unsubscribed and chose to join again: a fresh opt-in, so they confirm again.
    update public.waitlist
       set unsubscribed_at = null, confirmed_at = null, year_level = p_year_level,
           consent_text_version = coalesce(p_consent_version, '1.0'), confirm_sent_at = now(),
           confirm_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
     where id = v_row.id returning * into v_row;
    v_send := true;
  elsif v_row.confirmed_at is null and (v_row.confirm_sent_at is null or v_row.confirm_sent_at < now() - interval '2 minutes') then
    -- Not confirmed yet: send the confirmation again, but not more than once every couple of minutes.
    update public.waitlist set confirm_sent_at = now() where id = v_row.id returning * into v_row;
    v_send := true;
  end if;

  if not v_send then
    return jsonb_build_object('send', false);
  end if;
  return jsonb_build_object('send', true, 'email', v_row.email, 'confirm_token', v_row.confirm_token,
                            'unsubscribe_token', v_row.unsubscribe_token);
end;
$$;

-- 3. Confirming and unsubscribing --------------------------------------------------------------------------------
-- Both are safe to repeat. They return true when the link was a real one, false when it wasn't.
create or replace function public.confirm_waitlist(p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_token is null or length(p_token) <> 64 then return false; end if;
  update public.waitlist set confirmed_at = coalesce(confirmed_at, now())
   where confirm_token = p_token and unsubscribed_at is null
  returning id into v_id;
  return v_id is not null;
end;
$$;

create or replace function public.unsubscribe_waitlist(p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_token is null or length(p_token) <> 64 then return false; end if;
  update public.waitlist set unsubscribed_at = coalesce(unsubscribed_at, now())
   where unsubscribe_token = p_token
  returning id into v_id;
  return v_id is not null;
end;
$$;

-- 4. The admin dashboard (admins only: it's personal data) ----------------------------------------------------------
create or replace function public.admin_waitlist_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return jsonb_build_object(
    'confirmed',    (select count(*) from public.waitlist where confirmed_at is not null and unsubscribed_at is null),
    'pending',      (select count(*) from public.waitlist where confirmed_at is null and unsubscribed_at is null),
    'unsubscribed', (select count(*) from public.waitlist where unsubscribed_at is not null),
    'by_year', coalesce((
      select jsonb_agg(jsonb_build_object('year', y.year, 'confirmed', coalesce(c.n, 0), 'total', coalesce(t.n, 0)) order by y.ord)
      from (values ('100L', 1), ('200L', 2), ('300L', 3), ('400L', 4), ('500L', 5), ('PG', 6)) as y(year, ord)
      left join (select year_level, count(*) n from public.waitlist where confirmed_at is not null and unsubscribed_at is null group by 1) c on c.year_level = y.year
      left join (select year_level, count(*) n from public.waitlist where unsubscribed_at is null group by 1) t on t.year_level = y.year
    ), '[]'::jsonb),
    'per_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'signups', coalesce(s.n, 0)) order by d.day)
      from (select (current_date - g)::date as day from generate_series(0, 29) g) d
      left join (select created_at::date as day, count(*) n from public.waitlist group by 1) s on s.day = d.day
    ), '[]'::jsonb)
  );
end;
$$;

-- The launch email list: confirmed, not unsubscribed. Every export is written to the audit log.
create or replace function public.admin_waitlist_export()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff;
  v_rows  jsonb;
begin
  v_staff := public.require_staff(array['admin']::public.staff_role[]);
  select coalesce(jsonb_agg(jsonb_build_object('email', w.email, 'year_level', w.year_level, 'confirmed_at', w.confirmed_at)
                            order by w.confirmed_at), '[]'::jsonb)
    into v_rows
    from public.waitlist w
   where w.confirmed_at is not null and w.unsubscribed_at is null;
  insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note',
          'Exported the waitlist (' || jsonb_array_length(v_rows) || ' confirmed emails)',
          jsonb_build_object('setting', 'waitlist_export', 'rows', jsonb_array_length(v_rows)));
  return v_rows;
end;
$$;

-- 5. Tidying up ----------------------------------------------------------------------------------------------------------
-- Sign-ups nobody confirmed within 14 days are deleted, and the rate-limit records are emptied after a day.
-- Unsubscribed addresses stay, so we never email them by mistake, until someone asks us to delete them.
create or replace function public.waitlist_cleanup()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.waitlist where confirmed_at is null and unsubscribed_at is null and created_at < now() - interval '14 days';
  delete from public.waitlist_attempts where created_at < now() - interval '1 day';
end;
$$;

do $outer$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron unavailable here (%). Enable it, then schedule waitlist_cleanup() hourly.', sqlerrm;
    return;
  end;
  perform cron.schedule('waitlist-cleanup', '35 * * * *', 'select public.waitlist_cleanup()');
end
$outer$;

-- 6. Who can call what ---------------------------------------------------------------------------------------------------
revoke execute on function
  public.join_waitlist(text, text, boolean, text, text, text), public.confirm_waitlist(text), public.unsubscribe_waitlist(text),
  public.waitlist_cleanup(), public.admin_waitlist_stats(), public.admin_waitlist_export()
from public, anon, authenticated;

-- Only the Edge Function (the service role) can join, confirm or unsubscribe someone.
grant execute on function public.join_waitlist(text, text, boolean, text, text, text) to service_role;
grant execute on function public.confirm_waitlist(text) to service_role;
grant execute on function public.unsubscribe_waitlist(text) to service_role;
-- Staff open the dashboard through these two, and each checks for an admin inside.
grant execute on function public.admin_waitlist_stats() to authenticated;
grant execute on function public.admin_waitlist_export() to authenticated;
