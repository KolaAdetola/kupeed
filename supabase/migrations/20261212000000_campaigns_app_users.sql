-- =====================================================================
-- Kupeed · Extend campaigns to registered app users (with deduplication & opt-outs)
--
-- 1. App-user email opt-out & unsubscribe token on public.user_settings.
-- 2. Cross-source unsubscribe_waitlist(token): works without login for both
--    waitlist and app-user tokens, and opts the lowercased email out everywhere.
-- 3. Evolve waitlist_campaign_recipients to store source ('waitlist' | 'app'),
--    nullable waitlist_id / user_id, normalized email (unique per campaign),
--    unsubscribe_token, year_level, and school_name snapshot.
-- 4. Server-side audience resolution (campaign_audience_rows):
--      - source: 'waitlist' | 'app' | 'all' (defaults to 'waitlist')
--      - app users: confirmed email, not deleted, not banned/suspended, verified,
--        campus_id set, year_level set and allowed by year_level_allowed()
--      - excludes anyone opted out in either waitlist or user_settings
--      - deduplicates by lower(email), preferring 'app' when in both
-- 5. Updated admin RPCs (returns counts/breakdown only, never emails to browser)
--    and service-role batch RPCs with live skip re-checks before sending.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Email unsubscribe state & token for app users
-- ---------------------------------------------------------------------
alter table public.user_settings
  add column if not exists email_unsubscribed_at timestamptz,
  add column if not exists email_unsubscribe_token text;

-- Ensure every existing profile has a user_settings row and token.
insert into public.user_settings (user_id)
select p.id from public.profiles p
on conflict (user_id) do nothing;

update public.user_settings
   set email_unsubscribe_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 where email_unsubscribe_token is null;

alter table public.user_settings
  alter column email_unsubscribe_token set not null,
  alter column email_unsubscribe_token set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

create unique index if not exists user_settings_email_unsubscribe_token_uq
  on public.user_settings (email_unsubscribe_token);

-- Students must never forge or overwrite their unsubscribe token.
revoke update (email_unsubscribe_token) on public.user_settings from authenticated;


-- ---------------------------------------------------------------------
-- 2. Unified one-click / browser unsubscribe (service_role only)
-- ---------------------------------------------------------------------
create or replace function public.unsubscribe_waitlist(p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_email   text;
  v_user_id uuid;
begin
  if p_token is null or length(p_token) <> 64 then
    return false;
  end if;

  select lower(btrim(w.email)) into v_email
    from public.waitlist w
   where w.unsubscribe_token = p_token;

  if v_email is null then
    select us.user_id, lower(btrim(u.email))
      into v_user_id, v_email
      from public.user_settings us
      join auth.users u on u.id = us.user_id
     where us.email_unsubscribe_token = p_token;
  end if;

  if v_email is null and v_user_id is null then
    return false;
  end if;

  if v_email is not null then
    update public.waitlist
       set unsubscribed_at = coalesce(unsubscribed_at, now())
     where email = v_email;

    update public.user_settings us
       set email_unsubscribed_at = coalesce(us.email_unsubscribed_at, now()),
           updated_at = now()
      from auth.users u
     where u.id = us.user_id
       and u.email is not null
       and lower(btrim(u.email)) = v_email;
  elsif v_user_id is not null then
    update public.user_settings
       set email_unsubscribed_at = coalesce(email_unsubscribed_at, now()),
           updated_at = now()
     where user_id = v_user_id;
  end if;

  return true;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. Evolve campaign tables for waitlist + app recipients
-- ---------------------------------------------------------------------
alter table public.waitlist_campaigns
  add column if not exists app_users_count     integer not null default 0,
  add column if not exists waitlist_only_count integer not null default 0;

update public.waitlist_campaigns
   set waitlist_only_count = recipients_total
 where app_users_count = 0 and waitlist_only_count = 0 and recipients_total > 0;

alter table public.waitlist_campaign_recipients
  add column if not exists id                uuid not null default gen_random_uuid(),
  add column if not exists user_id           uuid references auth.users (id) on delete set null,
  add column if not exists source            text not null default 'waitlist',
  add column if not exists email             text,
  add column if not exists unsubscribe_token text,
  add column if not exists year_level        text,
  add column if not exists school_name       text;

alter table public.waitlist_campaign_recipients
  drop constraint if exists waitlist_campaign_recipients_source_check,
  add constraint waitlist_campaign_recipients_source_check check (source in ('waitlist', 'app'));

update public.waitlist_campaign_recipients r
   set email = lower(btrim(w.email)),
       unsubscribe_token = coalesce(r.unsubscribe_token, w.unsubscribe_token),
       year_level = coalesce(r.year_level, w.year_level),
       school_name = coalesce(r.school_name, (select k.short_name from public.campuses k where k.id = w.campus_id), w.school_other)
  from public.waitlist w
 where w.id = r.waitlist_id
   and r.email is null;

delete from public.waitlist_campaign_recipients where email is null;

alter table public.waitlist_campaign_recipients
  drop constraint if exists waitlist_campaign_recipients_pkey;

alter table public.waitlist_campaign_recipients
  alter column waitlist_id drop not null,
  alter column email set not null;

alter table public.waitlist_campaign_recipients
  drop constraint if exists waitlist_campaign_recipients_email_lower_check,
  add constraint waitlist_campaign_recipients_email_lower_check check (email = lower(email));

alter table public.waitlist_campaign_recipients
  add primary key (id);

create unique index if not exists waitlist_campaign_recipients_campaign_email_uq
  on public.waitlist_campaign_recipients (campaign_id, email);


-- ---------------------------------------------------------------------
-- 4. Server-side audience resolution & deduplication
-- ---------------------------------------------------------------------
create or replace function public.campaign_audience_rows(p_audience jsonb)
returns table (
  email             text,
  source            text,
  user_id           uuid,
  waitlist_id       uuid,
  unsubscribe_token text,
  year_level        text,
  school_name       text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_aud       jsonb := coalesce(p_audience, '{}'::jsonb);
  v_source    text := coalesce(nullif(v_aud ->> 'source', ''), 'waitlist');
  v_campus_id uuid := nullif(v_aud ->> 'campus_id', '')::uuid;
  v_years     text[];
  v_has_years boolean := false;
begin
  if v_source not in ('waitlist', 'app', 'all') then
    raise exception 'Invalid campaign audience source' using errcode = 'P0001', hint = 'invalid_input';
  end if;

  if jsonb_typeof(v_aud -> 'year_levels') = 'array' and jsonb_array_length(v_aud -> 'year_levels') > 0 then
    select coalesce(array_agg(x), '{}') into v_years from jsonb_array_elements_text(v_aud -> 'year_levels') x;
    v_has_years := coalesce(cardinality(v_years), 0) > 0;
  end if;

  return query
  with app_candidates as (
    select
      lower(btrim(u.email)) as email,
      'app'::text as source,
      u.id as user_id,
      null::uuid as waitlist_id,
      us.email_unsubscribe_token as unsubscribe_token,
      p.year_level::text as year_level,
      k.short_name as school_name,
      1 as priority
    from auth.users u
    join public.profiles p on p.id = u.id
    join public.campuses k on k.id = p.campus_id
    left join public.user_settings us on us.user_id = u.id
    where v_source in ('app', 'all')
      and u.email is not null
      and btrim(u.email) <> ''
      and u.email_confirmed_at is not null
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until <= now())
      and p.verification_status = 'verified'
      and p.account_status = 'active'
      and p.campus_id is not null
      and p.year_level is not null
      and public.year_level_allowed(p.year_level, p.campus_id)
      and (v_campus_id is null or p.campus_id = v_campus_id)
      and (not v_has_years or p.year_level::text = any (v_years))
      and coalesce(us.email_unsubscribed_at is null, true)
      and not exists (
        select 1 from public.waitlist w_unsub
         where w_unsub.email = lower(btrim(u.email))
           and w_unsub.unsubscribed_at is not null
      )
  ),
  waitlist_candidates as (
    select
      lower(btrim(w.email)) as email,
      'waitlist'::text as source,
      null::uuid as user_id,
      w.id as waitlist_id,
      w.unsubscribe_token as unsubscribe_token,
      w.year_level as year_level,
      coalesce(k.short_name, w.school_other) as school_name,
      2 as priority
    from public.waitlist w
    left join public.campuses k on k.id = w.campus_id
    where v_source in ('waitlist', 'all')
      and w.confirmed_at is not null
      and w.unsubscribed_at is null
      and (v_campus_id is null or w.campus_id = v_campus_id)
      and (not v_has_years or w.year_level = any (v_years))
      and not exists (
        select 1
          from auth.users u2
          join public.user_settings us2 on us2.user_id = u2.id
         where u2.email is not null
           and lower(btrim(u2.email)) = w.email
           and us2.email_unsubscribed_at is not null
      )
  ),
  combined as (
    select * from app_candidates
    union all
    select * from waitlist_candidates
  )
  select distinct on (c.email)
    c.email,
    c.source,
    c.user_id,
    c.waitlist_id,
    c.unsubscribe_token,
    c.year_level,
    c.school_name
  from combined c
  order by c.email, c.priority asc;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Admin RPCs (breakdown counts, create, list) + Batch RPCs
-- ---------------------------------------------------------------------
drop function if exists public.admin_waitlist_audience_count(jsonb);
create or replace function public.admin_waitlist_audience_count(p_audience jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_total         integer;
  v_app_users     integer;
  v_waitlist_only integer;
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  select
    count(*)::int,
    count(*) filter (where r.source = 'app')::int,
    count(*) filter (where r.source = 'waitlist')::int
    into v_total, v_app_users, v_waitlist_only
    from public.campaign_audience_rows(coalesce(p_audience, '{}'::jsonb)) r;

  return jsonb_build_object(
    'total', v_total,
    'app_users', v_app_users,
    'waitlist_only', v_waitlist_only
  );
end;
$$;

create or replace function public.admin_waitlist_campaign_create(
  p_subject text, p_body text, p_button_label text, p_button_url text, p_audience jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff         public.staff := public.require_staff(array['admin']::public.staff_role[]);
  v_subject       text := btrim(coalesce(p_subject, ''));
  v_body          text := btrim(coalesce(p_body, ''));
  v_label         text := nullif(btrim(coalesce(p_button_label, '')), '');
  v_url           text := nullif(btrim(coalesce(p_button_url, '')), '');
  v_audience      jsonb := coalesce(p_audience, '{}'::jsonb);
  v_source        text := coalesce(nullif(v_audience ->> 'source', ''), 'waitlist');
  v_id            uuid;
  v_count         integer;
  v_app_users     integer;
  v_waitlist_only integer;
begin
  if char_length(v_subject) < 3 or char_length(v_subject) > 120 then
    raise exception 'Give the email a subject (3 to 120 characters)' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if char_length(v_body) < 10 or char_length(v_body) > 5000 then
    raise exception 'Write the message (10 to 5000 characters)' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if (v_label is null) <> (v_url is null) then
    raise exception 'A button needs both a label and a link' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if v_url is not null and v_url !~ '^https://[^\s<>"]{3,250}$' then
    raise exception 'The button link must start with https://' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if v_source not in ('waitlist', 'app', 'all') then
    raise exception 'Choose who gets the email' using errcode = 'P0001', hint = 'invalid_input';
  end if;

  v_audience := jsonb_strip_nulls(jsonb_build_object(
    'source', v_source,
    'campus_id', nullif(v_audience ->> 'campus_id', ''),
    'year_levels', case when jsonb_typeof(v_audience -> 'year_levels') = 'array' then v_audience -> 'year_levels' end));

  -- Ensure every matched app user has a persisted user_settings row + unsubscribe token before snapshotting.
  if v_source in ('app', 'all') then
    insert into public.user_settings (user_id)
    select r.user_id
      from public.campaign_audience_rows(v_audience) r
     where r.user_id is not null
    on conflict (user_id) do nothing;
  end if;

  insert into public.waitlist_campaigns (created_by, created_by_name, subject, body, button_label, button_url, audience)
  values (v_staff.user_id, v_staff.display_name, v_subject, v_body, v_label, v_url, v_audience)
  returning id into v_id;

  insert into public.waitlist_campaign_recipients (
    campaign_id, waitlist_id, user_id, source, email, unsubscribe_token, year_level, school_name
  )
  select
    v_id,
    r.waitlist_id,
    r.user_id,
    r.source,
    r.email,
    coalesce(r.unsubscribe_token, (select us.email_unsubscribe_token from public.user_settings us where us.user_id = r.user_id)),
    r.year_level,
    r.school_name
  from public.campaign_audience_rows(v_audience) r;

  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Nobody matches that audience yet' using errcode = 'P0001', hint = 'no_recipients';
  end if;

  select
    count(*) filter (where source = 'app')::int,
    count(*) filter (where source = 'waitlist')::int
    into v_app_users, v_waitlist_only
    from public.waitlist_campaign_recipients
   where campaign_id = v_id;

  update public.waitlist_campaigns
     set recipients_total = v_count,
         app_users_count = v_app_users,
         waitlist_only_count = v_waitlist_only
   where id = v_id;

  insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note',
          'Started a campaign email (' || v_source || ') to ' || v_count || ' people',
          jsonb_build_object(
            'setting', 'waitlist_campaign',
            'campaign_id', v_id,
            'recipients', v_count,
            'app_users', v_app_users,
            'waitlist_only', v_waitlist_only,
            'audience', v_audience
          ));
  return v_id;
end;
$$;

create or replace function public.admin_waitlist_campaign_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select c.id, c.subject, c.created_at, c.created_by_name, c.recipients_total, c.audience,
             c.app_users_count, c.waitlist_only_count,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'sent')::int as sent,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'queued')::int as queued,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'failed')::int as failed,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'skipped')::int as skipped
        from public.waitlist_campaigns c order by c.created_at desc limit 20) x), '[]'::jsonb);
end;
$$;

-- Include eligible app_users per school in admin_waitlist_stats() so school filter shows live schools even with 0 waitlist signups.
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
    'emails_enabled', coalesce((public.setting('waitlist_emails_enabled', 'true'::jsonb)) #>> '{}', 'true')::boolean,
    'by_school', coalesce((
      select jsonb_agg(jsonb_build_object(
        'campus_id', x.id,
        'school', x.short_name,
        'status', x.status,
        'confirmed', x.confirmed,
        'total', x.total,
        'app_users', x.app_users
      ) order by (x.total + x.app_users) desc, x.short_name)
      from (
        select k.id, k.short_name, k.status,
               (select count(*) from public.waitlist w
                 where w.campus_id = k.id and w.confirmed_at is not null and w.unsubscribed_at is null)::int as confirmed,
               (select count(*) from public.waitlist w
                 where w.campus_id = k.id and w.unsubscribed_at is null)::int as total,
               (select count(*) from public.campaign_audience_rows(jsonb_build_object('source', 'app', 'campus_id', k.id)))::int as app_users
          from public.campuses k
      ) x), '[]'::jsonb),
    'other_schools', coalesce((
      select jsonb_agg(jsonb_build_object('school', y.school, 'total', y.n) order by y.n desc, y.school)
      from (select lower(school_other) as school, count(*)::int as n from public.waitlist
             where school_other is not null and unsubscribed_at is null group by 1 order by 2 desc limit 20) y), '[]'::jsonb),
    'per_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'signups', coalesce(s.n, 0)) order by d.day)
      from (select (current_date - g)::date as day from generate_series(0, 29) g) d
      left join (select created_at::date as day, count(*) n from public.waitlist group by 1) s on s.day = d.day
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.waitlist_campaign_batch(p_actor uuid, p_campaign uuid, p_limit integer default 40)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff;
  v_camp  public.waitlist_campaigns;
  v_rows  jsonb;
begin
  select * into v_staff from public.staff where user_id = p_actor and role = 'admin' and is_active;
  if v_staff.user_id is null then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into v_camp from public.waitlist_campaigns where id = p_campaign;
  if v_camp.id is null then raise exception 'No such campaign' using errcode = 'P0002'; end if;

  -- Skip anyone who unsubscribed (in either waitlist or user_settings) or became ineligible since the snapshot.
  update public.waitlist_campaign_recipients r
     set status = 'skipped', updated_at = now()
   where r.campaign_id = p_campaign
     and r.status = 'queued'
     and (
       exists (
         select 1 from public.waitlist w
          where w.email = r.email and w.unsubscribed_at is not null
       )
       or exists (
         select 1
           from auth.users u
           join public.user_settings us on us.user_id = u.id
          where u.email is not null
            and lower(btrim(u.email)) = r.email
            and us.email_unsubscribed_at is not null
       )
       or (
         r.source = 'waitlist'
         and not exists (
           select 1 from public.waitlist w
            where w.id = r.waitlist_id and w.confirmed_at is not null and w.unsubscribed_at is null
         )
       )
       or (
         r.source = 'app'
         and not exists (
           select 1
             from auth.users u
             join public.profiles p on p.id = u.id
            where u.id = r.user_id
              and u.email is not null
              and u.email_confirmed_at is not null
              and u.deleted_at is null
              and (u.banned_until is null or u.banned_until <= now())
              and p.verification_status = 'verified'
              and p.account_status = 'active'
              and p.campus_id is not null
              and p.year_level is not null
              and public.year_level_allowed(p.year_level, p.campus_id)
         )
       )
     );

  with picked as (
    select r.id
      from public.waitlist_campaign_recipients r
     where r.campaign_id = p_campaign and r.status = 'queued'
     order by r.id
     limit greatest(1, least(coalesce(p_limit, 40), 100))
     for update skip locked
  ), marked as (
    update public.waitlist_campaign_recipients r
       set status = 'sent', updated_at = now()
      from picked
     where r.id = picked.id
    returning r.email, r.unsubscribe_token, r.year_level, r.school_name, r.source
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'email', m.email,
           'unsubscribe_token', m.unsubscribe_token,
           'year', m.year_level,
           'school', m.school_name,
           'source', m.source)), '[]'::jsonb)
    into v_rows
    from marked m;

  return jsonb_build_object(
    'subject', v_camp.subject,
    'body', v_camp.body,
    'button_label', v_camp.button_label,
    'button_url', v_camp.button_url,
    'audience_source', coalesce(v_camp.audience ->> 'source', 'waitlist'),
    'rows', v_rows,
    'remaining', (select count(*) from public.waitlist_campaign_recipients where campaign_id = p_campaign and status = 'queued'),
    'failed', (select count(*) from public.waitlist_campaign_recipients where campaign_id = p_campaign and status = 'failed'));
end;
$$;

create or replace function public.waitlist_campaign_mark_failed(p_campaign uuid, p_emails text[])
returns void language sql security definer set search_path = '' as $$
  update public.waitlist_campaign_recipients r
     set status = 'failed', updated_at = now()
   where r.campaign_id = p_campaign
     and r.email = any (select lower(btrim(e)) from unnest(p_emails) e);
$$;

revoke execute on function
  public.campaign_audience_rows(jsonb),
  public.admin_waitlist_audience_count(jsonb),
  public.admin_waitlist_campaign_create(text, text, text, text, jsonb),
  public.admin_waitlist_campaign_list(),
  public.admin_waitlist_stats(),
  public.waitlist_campaign_batch(uuid, uuid, integer),
  public.waitlist_campaign_mark_failed(uuid, text[]),
  public.unsubscribe_waitlist(text)
from public, anon, authenticated;

grant execute on function
  public.admin_waitlist_audience_count(jsonb),
  public.admin_waitlist_campaign_create(text, text, text, text, jsonb),
  public.admin_waitlist_campaign_list(),
  public.admin_waitlist_stats()
to authenticated;

grant execute on function
  public.waitlist_campaign_batch(uuid, uuid, integer),
  public.waitlist_campaign_mark_failed(uuid, text[]),
  public.unsubscribe_waitlist(text)
to service_role;
