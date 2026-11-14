-- Kupeed · waitlist: a welcome email after confirming, and a way to send confirmations to people who signed up while emails were paused.
--
-- * waitlist.welcome_sent_at: the "you're in" email goes out once, the first time someone confirms.
-- * confirm_waitlist_welcome(): confirms (like confirm_waitlist) and says whether to send the welcome email.
-- * waitlist_pending_batch(): the next people who signed up while emails were paused and have never been sent a confirmation.
--   Service role only; the Edge Function calls it after checking the caller is an admin. Written to the audit log.
-- * admin_waitlist_unsent(): how many are waiting for a confirmation email (admins).
-- * waitlist_cleanup(): sign-ups saved while emails were paused used to be deleted 14 days after they signed up, which would
--   have removed them before they could ever be emailed. It now counts the 14 days from when the confirmation was SENT.

alter table public.waitlist add column welcome_sent_at timestamptz;

create or replace function public.confirm_waitlist_welcome(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row    public.waitlist;
  v_emails boolean := coalesce((public.setting('waitlist_emails_enabled', 'true'::jsonb)) #>> '{}', 'true')::boolean;
  v_send   boolean := false;
  v_school text;
  v_status text;
begin
  if p_token is null or length(p_token) <> 64 then return jsonb_build_object('ok', false); end if;
  update public.waitlist set confirmed_at = coalesce(confirmed_at, now())
   where confirm_token = p_token and unsubscribed_at is null
  returning * into v_row;
  if v_row.id is null then return jsonb_build_object('ok', false); end if;

  -- The welcome goes out once. Claim it here so two quick taps on the link can't send it twice.
  if v_emails and v_row.welcome_sent_at is null then
    update public.waitlist set welcome_sent_at = now() where id = v_row.id;
    v_send := true;
  end if;

  select k.short_name, k.status::text into v_school, v_status from public.campuses k where k.id = v_row.campus_id;
  return jsonb_build_object('ok', true, 'welcome', v_send, 'email', v_row.email,
                            'school', coalesce(v_school, v_row.school_other), 'school_status', v_status,
                            'unsubscribe_token', v_row.unsubscribe_token);
end;
$$;

create or replace function public.admin_waitlist_unsent()
returns integer language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return (select count(*)::int from public.waitlist where confirmed_at is null and unsubscribed_at is null and confirm_sent_at is null);
end;
$$;

create or replace function public.waitlist_pending_batch(p_actor uuid, p_limit integer default 40)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_emails boolean := coalesce((public.setting('waitlist_emails_enabled', 'true'::jsonb)) #>> '{}', 'true')::boolean;
  v_staff  public.staff;
  v_rows   jsonb;
begin
  -- Only while confirmation emails are on, and only for an admin.
  if not v_emails then return jsonb_build_object('paused', true, 'rows', '[]'::jsonb, 'remaining', 0); end if;
  select * into v_staff from public.staff where user_id = p_actor and role = 'admin' and is_active;
  if v_staff.user_id is null then raise exception 'Admins only' using errcode = '42501'; end if;

  with picked as (
    select id from public.waitlist
     where confirmed_at is null and unsubscribed_at is null and confirm_sent_at is null
     order by created_at
     limit greatest(1, least(coalesce(p_limit, 40), 100))
     for update skip locked
  ), marked as (
    update public.waitlist w set confirm_sent_at = now() from picked where w.id = picked.id
    returning w.email, w.confirm_token, w.unsubscribe_token
  )
  select coalesce(jsonb_agg(to_jsonb(marked)), '[]'::jsonb) into v_rows from marked;

  if jsonb_array_length(v_rows) > 0 then
    insert into public.moderation_actions (actor_id, actor_name, action, note, metadata)
    values (v_staff.user_id, v_staff.display_name, 'note',
            'Sent waitlist confirmation emails to ' || jsonb_array_length(v_rows) || ' pending sign-ups',
            jsonb_build_object('setting', 'waitlist_send_pending', 'rows', jsonb_array_length(v_rows)));
  end if;
  return jsonb_build_object('paused', false, 'rows', v_rows,
    'remaining', (select count(*) from public.waitlist where confirmed_at is null and unsubscribed_at is null and confirm_sent_at is null));
end;
$$;

create or replace function public.waitlist_cleanup()
returns void language plpgsql security definer set search_path = '' as $$
begin
  -- Counted from when the confirmation email was sent: someone saved while emails were paused has had no chance to confirm yet.
  if coalesce((public.setting('waitlist_emails_enabled', 'true'::jsonb)) #>> '{}', 'true')::boolean then
    delete from public.waitlist
     where confirmed_at is null and unsubscribed_at is null and confirm_sent_at is not null
       and confirm_sent_at < now() - interval '14 days';
  end if;
  delete from public.waitlist_attempts where created_at < now() - interval '1 day';
end;
$$;

revoke execute on function public.confirm_waitlist_welcome(text), public.waitlist_pending_batch(uuid, integer),
  public.admin_waitlist_unsent() from public, anon, authenticated;
grant execute on function public.confirm_waitlist_welcome(text) to service_role;
grant execute on function public.waitlist_pending_batch(uuid, integer) to service_role;
grant execute on function public.admin_waitlist_unsent() to authenticated;
