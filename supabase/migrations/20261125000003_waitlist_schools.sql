-- Kupeed · multi-campus, step 4 of 4: the waitlist asks for a school, and confirmation emails can be paused.
--
-- * Each sign-up now carries a school: one of the campuses (live or upcoming) or a free-text "Other" (80 characters).
-- * While waitlist_emails_enabled is false (it starts false, until you have a sending domain) sign-ups are saved as
--   pending, no email is sent, and the 14-day clean-up of unconfirmed sign-ups is paused. Turn it on in Admin >
--   Waitlist when emails work again.
-- * The admin Waitlist page gets counts per school; the CSV gets a school column.

alter table public.waitlist
  add column campus_id    uuid references public.campuses (id) on delete set null,
  add column school_other text check (school_other is null or char_length(school_other) <= 80);
create index waitlist_campus_idx on public.waitlist (campus_id);

insert into public.app_settings (key, value) values ('waitlist_emails_enabled', 'false') on conflict (key) do nothing;

drop function public.join_waitlist(text, text, boolean, text, text, text);
create or replace function public.join_waitlist(
  p_email           text,
  p_year_level      text,
  p_is_18_plus      boolean,
  p_source          text default null,
  p_ip_hash         text default null,
  p_consent_version text default '1.0',
  p_campus          uuid default null,
  p_school_other    text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_ehash   text;
  v_source  text := nullif(left(regexp_replace(lower(coalesce(p_source, '')), '[^a-z0-9._-]', '', 'g'), 40), '');
  v_row     public.waitlist;
  v_send    boolean := false;
  v_emails  boolean := coalesce((public.setting('waitlist_emails_enabled', 'true'::jsonb)) #>> '{}', 'true')::boolean;
  v_school  text := nullif(left(btrim(coalesce(p_school_other, '')), 80), '');
begin
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That doesn''t look like an email address' using errcode = 'P0001', hint = 'invalid_email';
  end if;
  if p_year_level is null or p_year_level not in ('100L', '200L', '300L', '400L', '500L', 'PG') then
    raise exception 'Choose your level' using errcode = 'P0001', hint = 'invalid_year';
  end if;
  if p_campus is null and v_school is null then
    raise exception 'Choose your school' using errcode = 'P0001', hint = 'invalid_school';
  end if;
  if p_campus is not null then
    if not exists (select 1 from public.campuses where id = p_campus) then
      raise exception 'Choose your school' using errcode = 'P0001', hint = 'invalid_school';
    end if;
    v_school := null;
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
    return jsonb_build_object('send', false, 'emails', v_emails);
  end if;
  insert into public.waitlist_attempts (kind, key_hash) values ('email', v_ehash);

  select * into v_row from public.waitlist where email = v_email for update;
  if not found then
    insert into public.waitlist (email, year_level, is_18_plus, consent_text_version, source, confirm_sent_at)
    values (v_email, p_year_level, true, coalesce(p_consent_version, '1.0'), v_source, case when v_emails then now() end)
    on conflict (email) do nothing
    returning * into v_row;
    v_send := v_row.id is not null;
  elsif v_row.unsubscribed_at is not null then
    -- They unsubscribed and chose to join again: a fresh opt-in, so they confirm again.
    update public.waitlist
       set unsubscribed_at = null, confirmed_at = null, year_level = p_year_level,
           consent_text_version = coalesce(p_consent_version, '1.0'), confirm_sent_at = case when v_emails then now() end,
           confirm_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
     where id = v_row.id returning * into v_row;
    v_send := true;
  elsif v_row.confirmed_at is null and (v_row.confirm_sent_at is null or v_row.confirm_sent_at < now() - interval '2 minutes') then
    -- Not confirmed yet: send the confirmation again, but not more than once every couple of minutes.
    update public.waitlist set confirm_sent_at = case when v_emails then now() end where id = v_row.id returning * into v_row;
    v_send := true;
  end if;

  -- Remember the school (until they confirm, a newer choice replaces the older one).
  update public.waitlist set campus_id = p_campus, school_other = v_school
   where email = v_email and confirmed_at is null;

  -- While confirmation emails are paused, the sign-up is saved as pending and nothing is sent.
  if not v_send or not v_emails then
    return jsonb_build_object('send', false, 'emails', v_emails);
  end if;
  return jsonb_build_object('send', true, 'emails', true, 'email', v_row.email, 'confirm_token', v_row.confirm_token,
                            'unsubscribe_token', v_row.unsubscribe_token);
end;
$$;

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
      select jsonb_agg(jsonb_build_object('campus_id', x.id, 'school', x.short_name, 'status', x.status,
                                          'confirmed', x.confirmed, 'total', x.total) order by x.total desc, x.short_name)
      from (select k.id, k.short_name, k.status,
                   count(w.id) filter (where w.confirmed_at is not null and w.unsubscribed_at is null) as confirmed,
                   count(w.id) filter (where w.unsubscribed_at is null) as total
              from public.campuses k left join public.waitlist w on w.campus_id = k.id
             group by k.id, k.short_name, k.status) x), '[]'::jsonb),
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

create or replace function public.admin_waitlist_export()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff;
  v_rows  jsonb;
begin
  v_staff := public.require_staff(array['admin']::public.staff_role[]);
  select coalesce(jsonb_agg(jsonb_build_object('email', w.email, 'year_level', w.year_level, 'school', coalesce((select k.short_name from public.campuses k where k.id = w.campus_id), w.school_other), 'confirmed_at', w.confirmed_at)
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

create or replace function public.waitlist_cleanup()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- While confirmation emails are paused nobody could confirm, so nobody is deleted for not confirming.
  if coalesce((public.setting('waitlist_emails_enabled', 'true'::jsonb)) #>> '{}', 'true')::boolean then
    delete from public.waitlist where confirmed_at is null and unsubscribed_at is null and created_at < now() - interval '14 days';
  end if;
  delete from public.waitlist_attempts where created_at < now() - interval '1 day';
end;
$$;

-- The school list the website's form shows (the Edge Function asks for it).
create or replace function public.list_waitlist_schools()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'slug', c.slug, 'short_name', c.short_name, 'name', c.name, 'status', c.status)
                            order by (c.status = 'live') desc, c.short_name), '[]'::jsonb)
  from public.campuses c
  where c.status in ('requested', 'setting_up', 'prelaunch', 'live')
$$;

-- Turn confirmation emails on or off (admins). The change is written to the audit log.
create or replace function public.admin_set_waitlist_emails(p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
begin
  insert into public.app_settings (key, value) values ('waitlist_emails_enabled', to_jsonb(coalesce(p_enabled, false)))
  on conflict (key) do update set value = excluded.value;
  insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note',
          case when p_enabled then 'Turned waitlist confirmation emails on' else 'Paused waitlist confirmation emails' end,
          jsonb_build_object('setting', 'waitlist_emails_enabled', 'value', coalesce(p_enabled, false)));
end;
$$;

revoke execute on function public.join_waitlist(text, text, boolean, text, text, text, uuid, text),
  public.list_waitlist_schools(), public.admin_set_waitlist_emails(boolean) from public, anon, authenticated;
grant execute on function public.join_waitlist(text, text, boolean, text, text, text, uuid, text) to service_role;
grant execute on function public.list_waitlist_schools() to service_role;
grant execute on function public.admin_set_waitlist_emails(boolean) to authenticated;
