-- Kupeed · waitlist: customised emails (campaigns) to confirmed people, chosen by school and year level.
--
-- * An admin writes a subject and message (with {school} and {year}), picks an audience, sends a test to themselves, then sends.
-- * Creating a campaign takes a snapshot of who it is for (confirmed, not unsubscribed, matching the audience). Each person is
--   recorded once per campaign (primary key), so pressing Send twice never mails anyone twice. Someone who unsubscribes before
--   their turn comes is skipped.
-- * Sending is done in batches by the `waitlist` Edge Function (which holds the email key); the database only hands over the next
--   batch to the service role after checking the actor is an active admin.
-- * Nothing about a campaign is readable by students or the public (RLS on, no policies). The audit log gets who, how many and the
--   campaign id, never the message text.

create table public.waitlist_campaigns (
  id               uuid primary key default gen_random_uuid(),
  created_by       uuid references auth.users (id) on delete set null,
  created_by_name  text not null,
  subject          text not null check (char_length(subject) between 3 and 120),
  body             text not null check (char_length(body) between 10 and 5000),
  button_label     text check (button_label is null or char_length(button_label) between 1 and 40),
  button_url       text check (button_url is null or button_url ~ '^https://[^\s<>"]{3,250}$'),
  audience         jsonb not null default '{}'::jsonb,
  recipients_total integer not null default 0,
  created_at       timestamptz not null default now(),
  check ((button_label is null) = (button_url is null))
);

create table public.waitlist_campaign_recipients (
  campaign_id uuid not null references public.waitlist_campaigns (id) on delete cascade,
  waitlist_id uuid not null references public.waitlist (id) on delete cascade,
  status      text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  updated_at  timestamptz not null default now(),
  primary key (campaign_id, waitlist_id)
);
create index waitlist_campaign_recipients_idx on public.waitlist_campaign_recipients (campaign_id, status);

alter table public.waitlist_campaigns enable row level security;
alter table public.waitlist_campaign_recipients enable row level security;
revoke all on public.waitlist_campaigns, public.waitlist_campaign_recipients from public, anon, authenticated;

-- Who an audience means: confirmed, not unsubscribed, and (when given) at this campus and/or in these year levels.
create or replace function public.waitlist_audience_ids(p_audience jsonb)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select w.id from public.waitlist w
   where w.confirmed_at is not null and w.unsubscribed_at is null
     and (nullif(p_audience ->> 'campus_id', '') is null or w.campus_id = (p_audience ->> 'campus_id')::uuid)
     and (coalesce(jsonb_array_length(p_audience -> 'year_levels'), 0) = 0
          or w.year_level in (select jsonb_array_elements_text(p_audience -> 'year_levels')))
$$;

create or replace function public.admin_waitlist_audience_count(p_audience jsonb)
returns integer language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return (select count(*)::int from public.waitlist_audience_ids(coalesce(p_audience, '{}'::jsonb)));
end;
$$;

create or replace function public.admin_waitlist_campaign_create(
  p_subject text, p_body text, p_button_label text, p_button_url text, p_audience jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff    public.staff := public.require_staff(array['admin']::public.staff_role[]);
  v_subject  text := btrim(coalesce(p_subject, ''));
  v_body     text := btrim(coalesce(p_body, ''));
  v_label    text := nullif(btrim(coalesce(p_button_label, '')), '');
  v_url      text := nullif(btrim(coalesce(p_button_url, '')), '');
  v_audience jsonb := coalesce(p_audience, '{}'::jsonb);
  v_id       uuid;
  v_count    integer;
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
  -- Only these audience keys are kept.
  v_audience := jsonb_strip_nulls(jsonb_build_object(
    'campus_id', nullif(v_audience ->> 'campus_id', ''),
    'year_levels', case when jsonb_typeof(v_audience -> 'year_levels') = 'array' then v_audience -> 'year_levels' end));

  insert into public.waitlist_campaigns (created_by, created_by_name, subject, body, button_label, button_url, audience)
  values (v_staff.user_id, v_staff.display_name, v_subject, v_body, v_label, v_url, v_audience)
  returning id into v_id;

  insert into public.waitlist_campaign_recipients (campaign_id, waitlist_id)
  select v_id, a from public.waitlist_audience_ids(v_audience) a;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Nobody matches that audience yet' using errcode = 'P0001', hint = 'no_recipients';
  end if;
  update public.waitlist_campaigns set recipients_total = v_count where id = v_id;

  insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note',
          'Started a waitlist email to ' || v_count || ' people',
          jsonb_build_object('setting', 'waitlist_campaign', 'campaign_id', v_id, 'recipients', v_count, 'audience', v_audience));
  return v_id;
end;
$$;

-- Recent campaigns with their progress (no message text beyond the subject).
create or replace function public.admin_waitlist_campaign_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select c.id, c.subject, c.created_at, c.created_by_name, c.recipients_total, c.audience,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'sent')::int as sent,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'queued')::int as queued,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'failed')::int as failed,
             (select count(*) from public.waitlist_campaign_recipients r where r.campaign_id = c.id and r.status = 'skipped')::int as skipped
        from public.waitlist_campaigns c order by c.created_at desc limit 20) x), '[]'::jsonb);
end;
$$;

-- Put the ones that failed back in the queue (the next Send picks them up).
create or replace function public.admin_waitlist_campaign_retry(p_campaign uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  update public.waitlist_campaign_recipients set status = 'queued', updated_at = now()
   where campaign_id = p_campaign and status = 'failed';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- The next batch, for the Edge Function (service role only). Marks each person as sent when handed over; the function reports
-- any that bounce through waitlist_campaign_mark_failed(). Someone who has since unsubscribed is skipped.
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

  update public.waitlist_campaign_recipients r set status = 'skipped', updated_at = now()
    from public.waitlist w
   where r.campaign_id = p_campaign and r.status = 'queued' and w.id = r.waitlist_id
     and (w.unsubscribed_at is not null or w.confirmed_at is null);

  with picked as (
    select r.waitlist_id from public.waitlist_campaign_recipients r
     where r.campaign_id = p_campaign and r.status = 'queued'
     order by r.waitlist_id
     limit greatest(1, least(coalesce(p_limit, 40), 100))
     for update skip locked
  ), marked as (
    update public.waitlist_campaign_recipients r set status = 'sent', updated_at = now() from picked
     where r.campaign_id = p_campaign and r.waitlist_id = picked.waitlist_id
    returning r.waitlist_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'email', w.email, 'unsubscribe_token', w.unsubscribe_token, 'year', w.year_level,
           'school', coalesce((select k.short_name from public.campuses k where k.id = w.campus_id), w.school_other))), '[]'::jsonb)
    into v_rows
    from marked m join public.waitlist w on w.id = m.waitlist_id;

  return jsonb_build_object(
    'subject', v_camp.subject, 'body', v_camp.body, 'button_label', v_camp.button_label, 'button_url', v_camp.button_url,
    'rows', v_rows,
    'remaining', (select count(*) from public.waitlist_campaign_recipients where campaign_id = p_campaign and status = 'queued'),
    'failed', (select count(*) from public.waitlist_campaign_recipients where campaign_id = p_campaign and status = 'failed'));
end;
$$;

create or replace function public.waitlist_campaign_mark_failed(p_campaign uuid, p_emails text[])
returns void language sql security definer set search_path = '' as $$
  update public.waitlist_campaign_recipients r set status = 'failed', updated_at = now()
    from public.waitlist w
   where r.campaign_id = p_campaign and w.id = r.waitlist_id and w.email = any (p_emails);
$$;

revoke execute on function public.waitlist_audience_ids(jsonb), public.admin_waitlist_audience_count(jsonb),
  public.admin_waitlist_campaign_create(text, text, text, text, jsonb), public.admin_waitlist_campaign_list(),
  public.admin_waitlist_campaign_retry(uuid), public.waitlist_campaign_batch(uuid, uuid, integer),
  public.waitlist_campaign_mark_failed(uuid, text[]) from public, anon, authenticated;
grant execute on function public.admin_waitlist_audience_count(jsonb), public.admin_waitlist_campaign_create(text, text, text, text, jsonb),
  public.admin_waitlist_campaign_list(), public.admin_waitlist_campaign_retry(uuid) to authenticated;
grant execute on function public.waitlist_campaign_batch(uuid, uuid, integer), public.waitlist_campaign_mark_failed(uuid, text[]) to service_role;
