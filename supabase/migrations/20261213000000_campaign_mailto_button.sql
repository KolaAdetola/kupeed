-- Allow mailto: links (in addition to https://) on campaign CTA buttons.

do $$
declare
  v_con text;
begin
  for v_con in
    select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
     where n.nspname = 'public'
       and t.relname = 'waitlist_campaigns'
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) like '%button_url%'
       and pg_get_constraintdef(c.oid) not like '%button_label%'
  loop
    execute format('alter table public.waitlist_campaigns drop constraint %I', v_con);
  end loop;
end $$;

alter table public.waitlist_campaigns
  add constraint waitlist_campaigns_button_url_check check (
    button_url is null
    or (
      char_length(button_url) <= 250
      and button_url ~ '^(https://[^\s<>"]{3,250}|mailto:[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]{2,200})$'
    )
  );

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
  if v_url is not null and (
    char_length(v_url) > 250
    or v_url !~ '^(https://[^\s<>"]{3,250}|mailto:[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]{2,200})$'
  ) then
    raise exception 'The button link must start with https:// or mailto:' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if v_source not in ('waitlist', 'app', 'all') then
    raise exception 'Choose who gets the email' using errcode = 'P0001', hint = 'invalid_input';
  end if;

  v_audience := jsonb_strip_nulls(jsonb_build_object(
    'source', v_source,
    'campus_id', nullif(v_audience ->> 'campus_id', ''),
    'year_levels', case when jsonb_typeof(v_audience -> 'year_levels') = 'array' then v_audience -> 'year_levels' end));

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

revoke execute on function public.admin_waitlist_campaign_create(text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.admin_waitlist_campaign_create(text, text, text, text, jsonb) to authenticated;
