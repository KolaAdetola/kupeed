-- Kupeed · multi-campus, step 3 of 4: admin functions, campus representatives, invite codes, applications.
--
-- * The staff functions now respect staff_campuses (see the previous migration): a moderator, safety lead or
--   verifier works only on their campuses; an admin on all. A campus representative can use a short list.
-- * What a campus representative can do: edit their campus's profile, halls, courses, spots, events, polls and
--   questions; make and revoke invite codes (within a quota); see counts and a limited user view (no email, birth
--   date or hall); see reports at their campus, open the evidence (logged), assign to themselves, add a note,
--   WARN, DISMISS, and ESCALATE. They can't suspend, ban, unban, remove photos, change a campus's status or email
--   domains, touch staff or settings, or act on a report they are part of.
-- * Invite codes are how students are verified for now (no ID upload, no emailed code).
-- * Campus applications are what an ambassador fills in on the website.

-- ---------------------------------------------------------------------
-- 1. Existing staff functions, narrowed to campuses
-- ---------------------------------------------------------------------
drop function public.admin_overview(int);
drop function public.admin_safety_insights(int);
drop function public.admin_search_users(text, text, int, int);
drop function public.admin_reach();
drop function public.admin_year_overview();
drop function public.admin_campus_counts();

create or replace function public.moderate_user(
  p_user    uuid,
  p_action  text,
  p_note    text,
  p_days    int  default null,
  p_report  uuid default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff  public.staff;
  v_ends   timestamptz;
  v_hashes text[];
begin
  if p_action in ('ban', 'unban') then
    v_staff := public.require_staff(array['admin', 'safety_lead']::public.staff_role[]);
  else
    v_staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'campus_rep']::public.staff_role[]);
  end if;
  if not public.staff_sees_user(p_user) or p_user = auth.uid() then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  -- A campus representative can warn and leave a note. Suspending, banning and the rest are the safety team's.
  if v_staff.role = 'campus_rep' and p_action not in ('warn', 'note') then
    raise exception 'Only the safety team can do that. Escalate the report instead.' using errcode = '42501', hint = 'rep_limit';
  end if;

  if nullif(btrim(p_note), '') is null or char_length(btrim(p_note)) < 3 then
    raise exception 'Add a note for the audit log' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  -- email hashes used for ban evasion checks
  select array_remove(array[
           public.email_hash((select email from auth.users where id = p_user)),
           public.email_hash((select school_email from public.profile_private where user_id = p_user))
         ], null)
    into v_hashes;

  case p_action
    when 'note' then
      null;

    when 'warn' then
      insert into public.user_notices (user_id, kind, title, body)
      values (p_user, 'warning', 'A warning from the safety team',
              'Someone reported behaviour that goes against our community rules. Please keep things kind and respectful. Repeat reports can lead to suspension.');

    when 'suspend' then
      if p_days is null or p_days not between 1 and 365 then
        raise exception 'Choose a suspension length of 1–365 days' using errcode = 'P0001';
      end if;
      v_ends := now() + make_interval(days => p_days);
      update public.profiles set account_status = 'suspended', suspended_until = v_ends where id = p_user;
      insert into public.user_notices (user_id, kind, title, body)
      values (p_user, 'suspension', 'Your account is suspended',
              'Your account is suspended until ' || to_char(v_ends at time zone 'Africa/Lagos', 'DD Mon YYYY')
              || ' after a review by our safety team.');

    when 'unsuspend' then
      update public.profiles set account_status = 'active', suspended_until = null
       where id = p_user and account_status = 'suspended';

    when 'ban' then
      update public.profiles set account_status = 'banned', suspended_until = null where id = p_user;
      update public.matches
         set ended_at = now(), end_reason = 'moderation'
       where p_user in (user_a, user_b) and ended_at is null;
      insert into public.banned_identities (identity_hash, kind, reason)
      select h, 'email', left(p_note, 200) from unnest(v_hashes) h
      on conflict do nothing;

    when 'unban' then
      update public.profiles set account_status = 'active' where id = p_user and account_status = 'banned';
      delete from public.banned_identities where identity_hash = any (v_hashes);

    else
      raise exception 'Unknown action %', p_action using errcode = 'P0001';
  end case;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, report_id, note, ends_at)
  values (v_staff.user_id, v_staff.display_name, p_action::public.mod_action, p_user, p_report, btrim(p_note), v_ends);

  return jsonb_build_object('ok', true, 'action', p_action, 'ends_at', v_ends);
end;
$$;

create or replace function public.assign_report(p_report uuid, p_staff uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'campus_rep']::public.staff_role[]);
  v_rep   public.reports;
  v_to    uuid;
begin
  select * into v_rep from public.reports where id = p_report;
  if not found then raise exception 'Report is closed or missing' using errcode = 'P0002'; end if;
  if not public.staff_sees_campus(v_rep.campus_id) or auth.uid() in (v_rep.reporter_id, v_rep.reported_id) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  v_to := coalesce(p_staff, v_staff.user_id);
  if v_staff.role = 'campus_rep' and v_to <> v_staff.user_id then
    raise exception 'You can only assign a report to yourself' using errcode = '42501', hint = 'rep_limit';
  end if;
  if not exists (select 1 from public.staff where user_id = v_to and is_active) then
    raise exception 'That moderator doesn''t exist' using errcode = 'P0002';
  end if;
  if not public.staff_user_sees_campus(v_to, v_rep.campus_id) then
    raise exception 'That person doesn''t cover this campus' using errcode = 'P0001';
  end if;

  update public.reports
     set assigned_to = v_to,
         status = case when status = 'open' then 'in_review'::public.report_status else status end,
         first_response_at = coalesce(first_response_at, now())
   where id = p_report and status in ('open', 'in_review');
  if not found then raise exception 'Report is closed or missing' using errcode = 'P0002'; end if;

  insert into public.moderation_actions (actor_id, actor_name, action, report_id, target_user_id, note)
  values (v_staff.user_id, v_staff.display_name, 'assign', v_rep.id, v_rep.reported_id,
          'Assigned to ' || (select display_name from public.staff where user_id = v_to));
end;
$$;

create or replace function public.moderate_report(
  p_report           uuid,
  p_action           text,
  p_note             text,
  p_days             int     default null,
  p_notify_reporter  boolean default true
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff  public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'campus_rep']::public.staff_role[]);
  v_rep    public.reports;
begin
  select * into v_rep from public.reports where id = p_report for update;
  if not found or v_rep.status in ('resolved', 'dismissed') then
    raise exception 'Report is closed or missing' using errcode = 'P0002';
  end if;
  if not public.staff_sees_campus(v_rep.campus_id) or auth.uid() in (v_rep.reporter_id, v_rep.reported_id) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  -- A campus representative can dismiss a report or warn. Anything heavier goes to the safety team.
  if v_staff.role = 'campus_rep' and p_action not in ('dismiss', 'warn') then
    raise exception 'Only the safety team can do that. Escalate the report instead.' using errcode = '42501', hint = 'rep_limit';
  end if;
  if nullif(btrim(p_note), '') is null or char_length(btrim(p_note)) < 3 then
    raise exception 'Add a note for the audit log' using errcode = 'P0001';
  end if;

  if p_action = 'dismiss' then
    insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, report_id, note)
    values (v_staff.user_id, v_staff.display_name, 'dismiss', v_rep.reported_id, v_rep.id, btrim(p_note));
  elsif p_action in ('warn', 'suspend', 'ban') then
    if v_rep.reported_id is null then
      raise exception 'The reported account no longer exists; dismiss with a note instead' using errcode = 'P0001';
    end if;
    perform public.moderate_user(v_rep.reported_id, p_action, p_note, p_days, v_rep.id);
  else
    raise exception 'Unknown action %', p_action using errcode = 'P0001';
  end if;

  update public.reports
     set status = case when p_action = 'dismiss' then 'dismissed' else 'resolved' end::public.report_status,
         resolution = p_action,
         resolved_at = now(),
         first_response_at = coalesce(first_response_at, now()),
         assigned_to = coalesce(assigned_to, v_staff.user_id)
   where id = v_rep.id;

  if p_notify_reporter and v_rep.reporter_id is not null then
    insert into public.user_notices (user_id, kind, title, body)
    values (v_rep.reporter_id, 'report_update',
            'Update on report #R-' || v_rep.ref,
            case when p_action = 'dismiss'
                 then 'We reviewed your report carefully and didn''t find a rule break this time. You can still block anyone, anytime.'
                 else 'Thanks for speaking up. We reviewed your report and took action.' end);
  end if;

  return jsonb_build_object('ok', true, 'status', case when p_action = 'dismiss' then 'dismissed' else 'resolved' end);
end;
$$;

create or replace function public.remove_photo(p_photo uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
  v_user  uuid;
begin
  select user_id into v_user from public.profile_photos where id = p_photo;
  if v_user is null then raise exception 'Photo not found' using errcode = 'P0002'; end if;
  if not public.staff_sees_user(v_user) then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;
  update public.profile_photos set status = 'rejected' where id = p_photo;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'photo_removed', v_user, p_note, jsonb_build_object('photo_id', p_photo));

  insert into public.user_notices (user_id, kind, title, body)
  values (v_user, 'info', 'One of your photos was removed',
          'It didn''t meet our photo guidelines. Clear, recent photos of just you work best.');
end;
$$;

create or replace function public.remove_banner(p_user uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
begin
  if not public.staff_sees_user(p_user) then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;
  update public.profiles set banner_kind = 'theme', banner_value = 'campus_doodles'
   where id = p_user and banner_kind = 'photo';
  if not found then raise exception 'No banner photo to remove' using errcode = 'P0002'; end if;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'photo_removed', p_user, p_note, jsonb_build_object('banner', true));

  insert into public.user_notices (user_id, kind, title, body)
  values (p_user, 'info', 'Your banner photo was removed',
          'It didn''t meet our photo guidelines, so we put a Kupeed banner back. You can choose another one any time.');
end;
$$;

create or replace function public.review_verification(
  p_request   uuid,
  p_decision  text,
  p_reason    text default null,
  p_note      text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff   public.staff := public.require_staff();
  v_req     public.verification_requests;
  v_status  public.request_status;
  v_action  public.mod_action;
  v_title   text;
  v_body    text;
begin
  select * into v_req from public.verification_requests where id = p_request for update;
  if not found or v_req.status <> 'pending' then
    raise exception 'This request is no longer pending' using errcode = 'P0001';
  end if;

  if not public.staff_sees_user(v_req.user_id) then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;

  case p_decision
    when 'approve' then
      v_status := 'approved'; v_action := 'verification_approved';
      v_title := 'You''re verified!';
      v_body  := 'Your student ID checked out. Your verified badge is live.';
    when 'reject' then
      if nullif(btrim(p_reason), '') is null then
        raise exception 'Choose a reason for rejecting' using errcode = 'P0001';
      end if;
      v_status := 'rejected'; v_action := 'verification_rejected';
      v_title := 'We couldn''t verify you';
      v_body  := 'Reason: ' || p_reason || '. Reply from the app if you think this is a mistake.';
    when 'reupload' then
      v_status := 'reupload_requested'; v_action := 'verification_reupload_requested';
      v_title := 'Please upload your ID again';
      v_body  := coalesce('Reason: ' || nullif(btrim(p_reason), '') || '. ', '')
                 || 'Make sure all four corners are visible and the text is sharp.';
    else
      raise exception 'Unknown decision %', p_decision using errcode = 'P0001';
  end case;

  update public.verification_requests
     set status = v_status, reject_reason = nullif(btrim(p_reason), ''),
         reviewer_id = v_staff.user_id,
         reviewer_note_enc = public.moderation_encrypt(nullif(btrim(p_note), '')),
         reviewed_at = now()
   where id = v_req.id;

  update public.profiles
     set verification_status = case v_status
                                 when 'approved' then 'verified'
                                 when 'rejected' then 'rejected'
                                 else 'reupload_requested'
                               end::public.verification_status,
         verification_method = 'student_id',
         verified_at = case when v_status = 'approved' then now() else verified_at end
   where id = v_req.user_id;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, verification_request_id, note)
  values (v_staff.user_id, v_staff.display_name, v_action, v_req.user_id, v_req.id,
          coalesce(nullif(btrim(p_reason), ''), p_decision));

  insert into public.user_notices (user_id, kind, title, body)
  values (v_req.user_id, 'verification', v_title, v_body);

  return jsonb_build_object('ok', true, 'status', v_status);
end;
$$;

create or replace function public.close_underage_account(p_request uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff  public.staff := public.require_staff();
  v_req    public.verification_requests;
  v_hashes text[];
begin
  select * into v_req from public.verification_requests where id = p_request for update;
  if not found or v_req.status <> 'pending' then
    raise exception 'This request is no longer pending' using errcode = 'P0001';
  end if;

  if not public.staff_sees_user(v_req.user_id) then raise exception 'You don''t have permission to do that' using errcode = '42501'; end if;

  select array_remove(array[
           public.email_hash((select email from auth.users where id = v_req.user_id)),
           public.email_hash((select school_email from public.profile_private where user_id = v_req.user_id))
         ], null)
    into v_hashes;

  update public.profiles
     set account_status = 'banned', suspended_until = null,
         verification_status = 'rejected'
   where id = v_req.user_id;

  update public.matches set ended_at = now(), end_reason = 'moderation'
   where v_req.user_id in (user_a, user_b) and ended_at is null;

  insert into public.banned_identities (identity_hash, kind, reason)
  select h, 'email', 'Under 18' from unnest(v_hashes) h
  on conflict do nothing;

  update public.verification_requests
     set status = 'rejected', reject_reason = 'Under 18',
         reviewer_id = v_staff.user_id,
         reviewer_note_enc = public.moderation_encrypt('Under 18' || coalesce(': ' || nullif(btrim(p_note), ''), '')),
         reviewed_at = now()
   where id = v_req.id;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, verification_request_id, note)
  values (v_staff.user_id, v_staff.display_name, 'ban', v_req.user_id, v_req.id, 'Under 18');

  insert into public.user_notices (user_id, kind, title, body)
  values (v_req.user_id, 'suspension', 'Your account is closed', 'Kupeed is only for students aged 18 and over.');

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.get_report_evidence(p_report uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'campus_rep']::public.staff_role[]);
  v_rep   public.reports;
  v_ev    public.report_evidence;
begin
  select * into v_rep from public.reports where id = p_report;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
  if not public.staff_sees_campus(v_rep.campus_id) or auth.uid() in (v_rep.reporter_id, v_rep.reported_id) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  select * into v_ev from public.report_evidence where report_id = p_report;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, report_id, note)
  values (v_staff.user_id, v_staff.display_name, 'note', v_rep.reported_id, p_report, 'Viewed evidence');

  return jsonb_build_object(
    'details',          public.moderation_decrypt(v_rep.details_enc),
    'messages',         coalesce(public.moderation_decrypt(v_ev.messages_enc)::jsonb, '[]'::jsonb),
    'reported_profile', coalesce(public.moderation_decrypt(v_ev.reported_profile_enc)::jsonb, '{}'::jsonb),
    'couple',           coalesce(public.moderation_decrypt(v_ev.couple_enc)::jsonb, '{}'::jsonb)
  );
end;
$$;

-- Dashboard numbers: for the campus I ask about, or all mine.
create or replace function public.admin_overview(p_days int default 30, p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_sla int;
  v_cs  uuid[];
begin
  perform public.require_staff(array['admin', 'safety_lead', 'moderator', 'verifier', 'campus_rep']::public.staff_role[]);
  v_cs := public.staff_campus_ids(p_campus);
  v_sla := coalesce((select min((public.setting(c, 'verification_sla_hours', '24'::jsonb))::int) from unnest(v_cs) c), 24);

  return jsonb_build_object(
    'verified_users',        (select count(*) from public.profiles where campus_id = any (v_cs) and verification_status = 'verified' and account_status <> 'banned'),
    'verified_last_7d',      (select count(*) from public.profiles where campus_id = any (v_cs) and verified_at > now() - interval '7 days'),
    'pending_verifications', (select count(*) from public.verification_requests where public.campus_of(user_id) = any (v_cs) and status = 'pending'),
    'pending_over_sla',      (select count(*) from public.verification_requests
                              where public.campus_of(user_id) = any (v_cs) and status = 'pending' and created_at < now() - make_interval(hours => v_sla)),
    'reports_24h',           (select count(*) from public.reports where campus_id = any (v_cs) and created_at > now() - interval '24 hours'),
    'open_reports',          (select count(*) from public.reports where campus_id = any (v_cs) and status in ('open', 'in_review')),
    'high_open',             (select count(*) from public.reports where campus_id = any (v_cs) and status in ('open', 'in_review') and severity = 'high'),
    'high_unassigned',       (select count(*) from public.reports where campus_id = any (v_cs) and status = 'open' and severity = 'high' and assigned_to is null),
    'oldest_high_unassigned_at', (select min(created_at) from public.reports where campus_id = any (v_cs) and status = 'open' and severity = 'high' and assigned_to is null),
    'repeat_offenders',      (select count(*) from public.repeat_offenders o where public.campus_of(o.user_id) = any (v_cs)),
    'active_chats_7d',       (select count(distinct match_id) from public.messages where public.campus_of(sender_id) = any (v_cs) and created_at > now() - interval '7 days'),
    'matches_per_day',       round((select count(*) from public.matches where public.campus_of(user_a) = any (v_cs) and created_at > now() - make_interval(days => p_days))::numeric / p_days, 1),
    'signups_series', (
      select jsonb_agg(jsonb_build_object(
               'date', d::date,
               'signups',  (select count(*) from public.profiles p where p.campus_id = any (v_cs) and p.created_at::date = d::date),
               'verified', (select count(*) from public.profiles p where p.campus_id = any (v_cs) and p.verified_at::date = d::date))
             order by d)
      from generate_series(current_date - (p_days - 1), current_date, interval '1 day') d),
    'reports_weekly', (
      select jsonb_agg(jsonb_build_object(
               'week', w::date,
               'high',   (select count(*) from public.reports r where r.campus_id = any (v_cs) and r.severity = 'high'   and r.created_at >= w and r.created_at < w + interval '7 days'),
               'medium', (select count(*) from public.reports r where r.campus_id = any (v_cs) and r.severity = 'medium' and r.created_at >= w and r.created_at < w + interval '7 days'),
               'low',    (select count(*) from public.reports r where r.campus_id = any (v_cs) and r.severity = 'low'    and r.created_at >= w and r.created_at < w + interval '7 days'))
             order by w)
      from generate_series(date_trunc('week', now()) - interval '5 weeks', date_trunc('week', now()), interval '1 week') w)
  );
end;
$$;

create or replace function public.admin_safety_insights(p_days int default 30, p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_from  timestamptz := now() - make_interval(days => p_days);
  v_prev  timestamptz := now() - make_interval(days => p_days * 2);
  v_cs    uuid[];
begin
  perform public.require_staff();
  v_cs := public.staff_campus_ids(p_campus);

  return jsonb_build_object(
    'median_first_response_hours', (
      select round((percentile_cont(0.5) within group (
               order by extract(epoch from first_response_at - created_at) / 3600))::numeric, 1)
      from public.reports where campus_id = any (v_cs) and created_at > v_from and first_response_at is not null),
    'resolved_within_24h_pct', (
      select round(100.0 * count(*) filter (where resolved_at <= created_at + interval '24 hours')
                   / nullif(count(*), 0), 0)
      from public.reports where campus_id = any (v_cs) and created_at > v_from and created_at < now() - interval '24 hours'),
    'reports_per_100_active', (
      select round(100.0 * (select count(*) from public.reports where campus_id = any (v_cs) and created_at > v_from)
                   / nullif((select count(*) from public.profiles where campus_id = any (v_cs) and last_active_at > v_from), 0), 1)),
    'reasons', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'category', t.label, 'count', t.n, 'pct', t.pct, 'prev_pct', t.prev_pct)
             order by t.n desc), '[]'::jsonb)
      from (
        select c.label, cur.n,
               round(100.0 * cur.n  / nullif(sum(cur.n)  over (), 0), 0) as pct,
               round(100.0 * prev.n / nullif(sum(prev.n) over (), 0), 0) as prev_pct
        from public.report_categories c
        cross join lateral (select count(*)::int as n from public.reports r
                            where r.campus_id = any (v_cs) and r.category_id = c.id and r.created_at > v_from) cur
        cross join lateral (select count(*)::int as n from public.reports r
                            where r.campus_id = any (v_cs) and r.category_id = c.id and r.created_at > v_prev and r.created_at <= v_from) prev
      ) t),
    'response_weekly', (
      select jsonb_agg(jsonb_build_object(
               'week', w::date,
               'median_hours', (select round((percentile_cont(0.5) within group (
                                         order by extract(epoch from r.first_response_at - r.created_at) / 3600))::numeric, 1)
                                from public.reports r
                                where r.campus_id = any (v_cs) and r.first_response_at is not null
                                  and r.created_at >= w and r.created_at < w + interval '7 days'))
             order by w)
      from generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '1 week') w),
    'repeat_offenders', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'user_id', o.user_id, 'first_name', p.first_name, 'course', c.name, 'year_level', p.year_level,
               'reports_30d', o.reports_30d, 'top_reason', rc.label, 'account_status', p.account_status,
               'last_action', (select jsonb_build_object('action', m.action, 'at', m.created_at)
                               from public.moderation_actions m
                               where m.target_user_id = o.user_id and m.action not in ('note', 'assign')
                               order by m.created_at desc limit 1))
             order by o.reports_30d desc), '[]'::jsonb)
      from public.repeat_offenders o
      join public.profiles p on p.id = o.user_id and p.campus_id = any (v_cs)
      left join public.courses c on c.id = p.course_id
      left join public.report_categories rc on rc.id = o.top_category_id)
  );
end;
$$;

create or replace function public.admin_reach(p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date;
  v_cs    uuid[];
begin
  perform public.require_staff();
  v_cs := public.staff_campus_ids(p_campus);
  v_today := public.campus_today(coalesce(p_campus, public.default_campus_id()));

  return (
    with eligible as (
      select p.id, p.first_name, p.course_id, p.year_level, p.is_paused,
             greatest(p.verified_at, p.onboarding_completed_at) as eligible_at
      from public.profiles p
      where p.campus_id = any (v_cs)
        and p.verification_status = 'verified'
        and p.verified_at is not null
        and p.onboarding_completed_at is not null
        and p.account_status = 'active'
    ),
    cohort as (select * from eligible where eligible_at <= now() - interval '14 days'),
    seen as (
      select suggested_id as id, count(*)::int as n
      from public.daily_suggestions
      where for_date > v_today - 7 and for_date <= v_today
      group by suggested_id
    ),
    shown_pool as (select p.id from public.profiles p where p.campus_id = any (v_cs) and public.is_discoverable(p.id)),
    stuck as (
      select c.*
      from cohort c
      where not c.is_paused
        and not exists (select 1 from public.matches m where c.id in (m.user_a, m.user_b))
    )
    select jsonb_build_object(
      'cohort_size', (select count(*) from cohort),
      'no_match_14d_pct', (
        select round(100.0 * count(*) filter (where not exists (
                 select 1 from public.matches m
                 where c.id in (m.user_a, m.user_b) and m.created_at <= c.eligible_at + interval '14 days'))
               / nullif(count(*), 0), 1)
        from cohort c),
      'median_impressions_7d', (
        select round((percentile_cont(0.5) within group (order by coalesce(s.n, 0)))::numeric, 1)
        from shown_pool sp left join seen s on s.id = sp.id),
      'unseen_7d', (select count(*) from shown_pool sp left join seen s on s.id = sp.id where coalesce(s.n, 0) = 0),
      'stuck_users', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'user_id', st.id,
                 'first_name', st.first_name,
                 'course', (select name from public.courses where id = st.course_id),
                 'year_level', st.year_level,
                 'days_waiting', extract(day from now() - st.eligible_at)::int,
                 'impressions_7d', coalesce((select n from seen where seen.id = st.id), 0),
                 'photos',   (select count(*) from public.profile_photos ph where ph.user_id = st.id and ph.status = 'approved'),
                 'prompts',  (select count(*) from public.profile_prompts pr where pr.user_id = st.id),
                 'stickers', (select count(*) from public.profile_interests pi where pi.user_id = st.id))
               order by st.eligible_at)
        from (select * from stuck order by eligible_at limit 50) st), '[]'::jsonb)
    )
  );
end;
$$;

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
      select p.id as user_id, p.first_name, c.name as course, p.year_level,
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

-- Year levels for one campus: who is allowed, how many students at each level, who is waiting.
create or replace function public.admin_year_overview(p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_campus uuid := coalesce(p_campus, public.default_campus_id());
begin
  perform public.require_staff_for(v_campus, array['admin', 'safety_lead']::public.staff_role[]);
  return jsonb_build_object(
    'campus_id', v_campus,
    'allowed', public.setting(v_campus, 'allowed_year_levels', '["300L","400L","500L","PG"]'::jsonb),
    'overridden', (select c.settings ? 'allowed_year_levels' from public.campuses c where c.id = v_campus),
    'counts', coalesce((
      select jsonb_object_agg(lvl, n) from (
        select year_level::text as lvl, count(*) as n from public.profiles
         where campus_id = v_campus and onboarding_completed_at is not null and account_status <> 'banned' and year_level is not null
         group by year_level) x), '{}'::jsonb),
    'waitlist', (select count(*) from public.year_level_waitlist w where public.campus_of(w.user_id) = v_campus)
  );
end;
$$;

-- Headcounts for events and polls (never who): only for my campuses.
create or replace function public.admin_campus_counts(p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cs uuid[];
begin
  perform public.require_staff(array['admin', 'safety_lead', 'moderator', 'verifier', 'campus_rep']::public.staff_role[]);
  v_cs := public.staff_campus_ids(p_campus);
  return jsonb_build_object(
    'events', coalesce((select jsonb_object_agg(x.event_id::text, x.n) from
                         (select r.event_id, count(*)::int n from public.event_rsvps r
                            join public.campus_events e on e.id = r.event_id
                           where e.campus_id = any (v_cs) group by r.event_id) x), '{}'::jsonb),
    'polls',  coalesce((select jsonb_object_agg(y.poll_id::text, y.counts) from
                         (select p.id poll_id,
                                 (select jsonb_agg((select count(*) from public.social_poll_votes v
                                                     where v.poll_id = p.id and v.option = o.i)::int order by o.i)
                                    from generate_series(0, cardinality(p.options) - 1) o(i)) counts
                            from public.social_polls p where p.campus_id = any (v_cs)) y), '{}'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Reports: one list and one context call for every staff role (reps included)
-- A report you are part of is never in your list. Nothing here returns the encrypted text: that is
-- get_report_evidence, which logs every opening.
-- ---------------------------------------------------------------------
create or replace function public.admin_list_reports(p_tab text default 'open', p_campus uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'campus_rep']::public.staff_role[]);
  v_cs    uuid[] := public.staff_campus_ids(p_campus);
  v_open  boolean := p_tab <> 'closed';
begin
  return coalesce((
    select jsonb_agg(x.j order by case when v_open then x.sev end desc nulls last,
                                   case when v_open then x.created_at end asc,
                                   case when not v_open then x.resolved_at end desc nulls last)
    from (
      select r.severity as sev, r.created_at, r.resolved_at,
             jsonb_build_object(
               'id', r.id, 'ref', r.ref, 'reporter_id', r.reporter_id, 'reported_id', r.reported_id, 'source', r.source,
               'severity', r.severity, 'status', r.status, 'include_chat', r.include_chat, 'also_block', r.also_block,
               'assigned_to', r.assigned_to, 'first_response_at', r.first_response_at, 'resolved_at', r.resolved_at,
               'resolution', r.resolution, 'created_at', r.created_at, 'escalated_at', r.escalated_at,
               'campus_id', r.campus_id, 'campus', k.short_name,
               'category', jsonb_build_object('label', rc.label, 'slug', rc.slug, 'page_on_call', rc.page_on_call),
               'reporter', jsonb_build_object('first_name', rp.first_name),
               'reported', jsonb_build_object('first_name', dp.first_name),
               'assignee', case when s.user_id is null then null else jsonb_build_object('display_name', s.display_name) end) as j
      from public.reports r
      join public.report_categories rc on rc.id = r.category_id
      left join public.campuses k on k.id = r.campus_id
      left join public.profiles rp on rp.id = r.reporter_id
      left join public.profiles dp on dp.id = r.reported_id
      left join public.staff s on s.user_id = r.assigned_to
      where (r.campus_id = any (v_cs) or (r.campus_id is null and v_staff.role = 'admin' and p_campus is null))
        and auth.uid() is distinct from r.reporter_id and auth.uid() is distinct from r.reported_id
        and (case when v_open then r.status in ('open', 'in_review') else r.status in ('resolved', 'dismissed') end)
      order by case when v_open then r.severity end desc nulls last, case when v_open then r.created_at end asc,
               case when not v_open then r.resolved_at end desc nulls last
      limit 200
    ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_report_context(p_report uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_rep public.reports;
begin
  perform public.require_staff(array['admin', 'safety_lead', 'moderator', 'campus_rep']::public.staff_role[]);
  select * into v_rep from public.reports where id = p_report;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
  if not public.staff_sees_campus(v_rep.campus_id) or auth.uid() in (v_rep.reporter_id, v_rep.reported_id) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'attachments', coalesce((select jsonb_agg(a.storage_path order by a.created_at) from public.report_attachments a where a.report_id = p_report), '[]'::jsonb),
    'audit', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'actor_name', m.actor_name, 'action', m.action,
                         'note', m.note, 'ends_at', m.ends_at, 'created_at', m.created_at) order by m.created_at)
                       from public.moderation_actions m where m.report_id = p_report), '[]'::jsonb),
    'priorActions', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'actor_name', m.actor_name, 'action', m.action,
                         'note', m.note, 'ends_at', m.ends_at, 'created_at', m.created_at) order by m.created_at desc)
                       from (select * from public.moderation_actions
                              where target_user_id = v_rep.reported_id and report_id is distinct from p_report
                              order by created_at desc limit 5) m), '[]'::jsonb),
    'otherReports', (select count(*) from public.reports o where o.reported_id = v_rep.reported_id and o.id <> p_report),
    'account', (select jsonb_build_object('account_status', p.account_status, 'suspended_until', p.suspended_until)
                  from public.profiles p where p.id = v_rep.reported_id),
    'escalated_at', v_rep.escalated_at
  );
end;
$$;

-- Hand a report to the safety team. Anyone who can see a report can do this; it marks the report so
-- moderators, safety leads and admins find it, and leaves a line in the audit log.
create or replace function public.escalate_report(p_report uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator', 'campus_rep']::public.staff_role[]);
  v_rep   public.reports;
begin
  select * into v_rep from public.reports where id = p_report for update;
  if not found or v_rep.status in ('resolved', 'dismissed') then
    raise exception 'Report is closed or missing' using errcode = 'P0002';
  end if;
  if not public.staff_sees_campus(v_rep.campus_id) or auth.uid() in (v_rep.reporter_id, v_rep.reported_id) then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  if nullif(btrim(p_note), '') is null or char_length(btrim(p_note)) < 3 then
    raise exception 'Add a note for the safety team' using errcode = 'P0001';
  end if;
  update public.reports
     set escalated_at = coalesce(escalated_at, now()), escalated_by = coalesce(escalated_by, v_staff.user_id),
         first_response_at = coalesce(first_response_at, now())
   where id = p_report;
  insert into public.moderation_actions (actor_id, actor_name, action, report_id, target_user_id, note)
  values (v_staff.user_id, v_staff.display_name, 'note', v_rep.id, v_rep.reported_id,
          'Escalated to the safety team: ' || btrim(p_note));
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Campuses: list, create, edit (the audit trigger records every change), staff assignment, starter questions
-- ---------------------------------------------------------------------
create or replace function public.admin_list_campuses()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_cs uuid[];
begin
  perform public.require_staff(array['admin', 'safety_lead', 'moderator', 'verifier', 'campus_rep']::public.staff_role[]);
  v_cs := public.staff_campus_ids(null);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'slug', c.slug, 'name', c.name, 'short_name', c.short_name, 'city', c.city, 'status', c.status,
             'email_domains', to_jsonb(c.email_domains), 'timezone', c.timezone, 'security_phone', c.security_phone,
             'settings', c.settings, 'theme', c.theme,
             'students', (select count(*) from public.profiles p where p.campus_id = c.id and p.verification_status = 'verified'),
             'halls', (select count(*) from public.halls h where h.campus_id = c.id),
             'courses', (select count(*) from public.courses x where x.campus_id = c.id))
           order by c.created_at)
    from public.campuses c where c.id = any (v_cs)), '[]'::jsonb);
end;
$$;

create or replace function public.admin_create_campus(p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_name  text := btrim(coalesce(p_data ->> 'name', ''));
  v_short text := btrim(coalesce(p_data ->> 'short_name', ''));
  v_slug  text;
  v_id    uuid;
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  if char_length(v_name) < 3 then raise exception 'Give the school''s full name' using errcode = 'P0001'; end if;
  if v_short = '' then v_short := v_name; end if;
  v_slug := coalesce(nullif(regexp_replace(lower(coalesce(p_data ->> 'slug', v_short)), '[^a-z0-9]+', '-', 'g'), ''), 'campus');
  v_slug := btrim(v_slug, '-');
  if exists (select 1 from public.campuses where slug = v_slug) then
    v_slug := v_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4);
  end if;
  insert into public.campuses (slug, name, short_name, city, status, email_domains, timezone, security_phone, settings, theme)
  values (v_slug, v_name, v_short, nullif(btrim(p_data ->> 'city'), ''),
          coalesce(nullif(p_data ->> 'status', ''), 'setting_up'),
          coalesce(array(select jsonb_array_elements_text(p_data -> 'email_domains')), '{}'),
          coalesce(nullif(p_data ->> 'timezone', ''), 'Africa/Lagos'),
          nullif(btrim(p_data ->> 'security_phone'), ''),
          coalesce(p_data -> 'settings', '{}'::jsonb), coalesce(p_data -> 'theme', '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;

-- Admins change anything. A campus representative changes only: name, short_name, city, security_phone, theme.
-- A safety lead at the campus may change which year levels are open there, and nothing else.
create or replace function public.admin_update_campus(p_campus uuid, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff_for(p_campus, array['admin', 'safety_lead', 'campus_rep']::public.staff_role[]);
  k text;
begin
  if v_staff.role = 'safety_lead' then
    if exists (select 1 from jsonb_object_keys(p_data) x where x <> 'settings')
       or ((p_data -> 'settings') - 'allowed_year_levels') is distinct from
          ((select c.settings from public.campuses c where c.id = p_campus) - 'allowed_year_levels') then
      raise exception 'Only an admin can change that' using errcode = '42501', hint = 'rep_limit';
    end if;
  end if;
  if v_staff.role = 'campus_rep' then
    for k in select jsonb_object_keys(p_data) loop
      if k not in ('name', 'short_name', 'city', 'security_phone', 'theme') then
        raise exception 'Only an admin can change that' using errcode = '42501', hint = 'rep_limit';
      end if;
    end loop;
  end if;
  update public.campuses c set
    name           = coalesce(nullif(btrim(p_data ->> 'name'), ''), c.name),
    short_name     = coalesce(nullif(btrim(p_data ->> 'short_name'), ''), c.short_name),
    city           = case when p_data ? 'city' then nullif(btrim(p_data ->> 'city'), '') else c.city end,
    security_phone = case when p_data ? 'security_phone' then nullif(btrim(p_data ->> 'security_phone'), '') else c.security_phone end,
    theme          = case when p_data ? 'theme' then coalesce(p_data -> 'theme', '{}'::jsonb) else c.theme end,
    status         = coalesce(nullif(p_data ->> 'status', ''), c.status),
    email_domains  = case when p_data ? 'email_domains' then coalesce(array(select jsonb_array_elements_text(p_data -> 'email_domains')), '{}') else c.email_domains end,
    timezone       = coalesce(nullif(p_data ->> 'timezone', ''), c.timezone),
    settings       = case when p_data ? 'settings' then coalesce(p_data -> 'settings', '{}'::jsonb) else c.settings end
  where c.id = p_campus;
end;
$$;

-- Which campuses a staff member covers (admins always cover all; this is for the others).
create or replace function public.admin_set_staff_campuses(p_staff uuid, p_campuses uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_role public.staff_role;
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  select role into v_role from public.staff where user_id = p_staff;
  if v_role is null then raise exception 'That person isn''t on the team' using errcode = 'P0002'; end if;
  if v_role = 'campus_rep' and coalesce(cardinality(p_campuses), 0) = 0 then
    raise exception 'A campus representative needs a campus' using errcode = 'P0001';
  end if;
  delete from public.staff_campuses where staff_id = p_staff and not (campus_id = any (coalesce(p_campuses, '{}')));
  insert into public.staff_campuses (staff_id, campus_id)
  select p_staff, c from unnest(coalesce(p_campuses, '{}')) c where exists (select 1 from public.campuses where id = c)
  on conflict do nothing;
end;
$$;

-- A new campus has no daily questions: copy a starter set from the first live campus, starting after any it has.
create or replace function public.admin_seed_campus_questions(p_campus uuid, p_count int default 45)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_start date;
  v_n     int;
begin
  perform public.require_staff_for(p_campus, array['admin', 'campus_rep']::public.staff_role[]);
  v_start := greatest(public.campus_today(p_campus), coalesce((select max(for_date) + 1 from public.daily_questions where campus_id = p_campus), public.campus_today(p_campus)));
  insert into public.daily_questions (campus_id, for_date, question, options)
  select p_campus, v_start + (q.rn - 1)::int, q.question, q.options
  from (
    select s.question, s.options, row_number() over (order by random()) as rn
    from (select distinct on (question) question, options from public.daily_questions
           where campus_id = public.default_campus_id() and campus_id <> p_campus order by question) s
    limit least(greatest(coalesce(p_count, 45), 1), 120)
  ) q
  on conflict (campus_id, for_date) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Invite codes
-- A campus representative hands a single-use code to a student they know. The code is stored only as a keyed hash
-- (like emails), shown once when it is made, and expires after 30 days. Redeeming one sets the student's campus
-- and marks them verified "by invitation".
-- ---------------------------------------------------------------------
create table public.invite_codes (
  id          uuid primary key default gen_random_uuid(),
  campus_id   uuid not null references public.campuses (id) on delete cascade,
  code_hash   text not null unique,
  hint        text not null,                                 -- the last two characters, so a rep can recognise one
  label       text check (label is null or char_length(label) <= 40),
  created_by  uuid references public.staff (user_id) on delete set null,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '30 days',
  used_by     uuid references auth.users (id) on delete set null,
  used_at     timestamptz,
  revoked_at  timestamptz
);
create index invite_codes_campus_idx on public.invite_codes (campus_id, created_at desc);

create table public.invite_attempts (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users (id) on delete cascade,
  ok        boolean not null,
  at        timestamptz not null default now()
);
create index invite_attempts_idx on public.invite_attempts (user_id, at);

alter table public.invite_codes enable row level security;
alter table public.invite_attempts enable row level security;
revoke all on public.invite_codes, public.invite_attempts from anon, authenticated;
-- No policies: only the functions below can touch either table.

create or replace function public.invite_code_hash(p_code text)
returns text language sql stable security definer set search_path = '' as $$
  select public.email_hash('invite:' || upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g')))
$$;
revoke all on function public.invite_code_hash(text) from public, anon, authenticated;

create or replace function public.create_invite_codes(p_campus uuid, p_count int default 1, p_label text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff  public.staff := public.require_staff_for(p_campus, array['admin', 'safety_lead', 'campus_rep']::public.staff_role[]);
  v_status text;
  v_quota  int;
  v_active int;
  v_alpha  constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   -- no 0/O/1/I, 32 letters so every byte maps evenly
  v_codes  text[] := '{}';
  v_raw    text;
  v_bytes  bytea;
  v_label  text := nullif(left(btrim(coalesce(p_label, '')), 40), '');
  i int; j int;
begin
  select status into v_status from public.campuses where id = p_campus;
  if v_status not in ('prelaunch', 'live') then
    raise exception 'Invite codes can be made once the campus is in pre-launch or live' using errcode = 'P0001', hint = 'campus_not_open';
  end if;
  if p_count is null or p_count < 1 or p_count > 20 then
    raise exception 'Make between 1 and 20 codes at a time' using errcode = 'P0001';
  end if;
  v_quota := (public.setting(p_campus, 'invite_quota', '50'::jsonb) #>> '{}')::int;
  select count(*) into v_active from public.invite_codes
   where created_by = v_staff.user_id and used_at is null and revoked_at is null and expires_at > now();
  if v_staff.role <> 'admin' and v_active + p_count > v_quota then
    raise exception 'You can have up to % unused codes at a time. Revoke some, or wait for them to be used.', v_quota
      using errcode = 'P0001', hint = 'invite_quota';
  end if;

  for i in 1..p_count loop
    v_bytes := extensions.gen_random_bytes(10);
    v_raw := '';
    for j in 0..9 loop
      v_raw := v_raw || substr(v_alpha, (get_byte(v_bytes, j) % 32) + 1, 1);
    end loop;
    insert into public.invite_codes (campus_id, code_hash, hint, label, created_by)
    values (p_campus, public.invite_code_hash(v_raw), right(v_raw, 2), v_label, v_staff.user_id);
    v_codes := array_append(v_codes, substr(v_raw, 1, 4) || '-' || substr(v_raw, 5, 4) || '-' || substr(v_raw, 9, 2));
  end loop;

  insert into public.moderation_actions (actor_id, actor_name, action, note, campus_id, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note',
          'Made ' || p_count || ' invite code' || case when p_count = 1 then '' else 's' end,
          p_campus, jsonb_build_object('count', p_count, 'label', v_label));
  return jsonb_build_object('codes', to_jsonb(v_codes));
end;
$$;

create or replace function public.list_invite_codes(p_campus uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff_for(p_campus, array['admin', 'safety_lead', 'campus_rep']::public.staff_role[]);
  return jsonb_build_object(
    'quota', (public.setting(p_campus, 'invite_quota', '50'::jsonb) #>> '{}')::int,
    'codes', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'hint', c.hint, 'label', c.label, 'created_at', c.created_at, 'expires_at', c.expires_at,
               'used_at', c.used_at, 'revoked_at', c.revoked_at,
               'status', case when c.used_at is not null then 'used' when c.revoked_at is not null then 'revoked'
                              when c.expires_at <= now() then 'expired' else 'active' end,
               'used_by_name', (select p.first_name from public.profiles p where p.id = c.used_by),
               'created_by_name', (select s.display_name from public.staff s where s.user_id = c.created_by))
             order by c.created_at desc)
      from (select * from public.invite_codes where campus_id = p_campus order by created_at desc limit 200) c), '[]'::jsonb));
end;
$$;

create or replace function public.revoke_invite_code(p_code uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'campus_rep']::public.staff_role[]);
  v_code  public.invite_codes;
begin
  select * into v_code from public.invite_codes where id = p_code for update;
  if not found or not public.staff_sees_campus(v_code.campus_id) then
    raise exception 'Code not found' using errcode = 'P0002';
  end if;
  if v_code.used_at is not null then raise exception 'That code was already used' using errcode = 'P0001'; end if;
  update public.invite_codes set revoked_at = coalesce(revoked_at, now()) where id = p_code;
  insert into public.moderation_actions (actor_id, actor_name, action, note, campus_id, metadata)
  values (v_staff.user_id, v_staff.display_name, 'note', 'Revoked an invite code (…' || v_code.hint || ')', v_code.campus_id,
          jsonb_build_object('code_id', p_code));
end;
$$;

-- A student redeems a code. A wrong code gets one calm answer whatever the reason, and tries are limited.
create or replace function public.redeem_invite_code(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me   uuid := auth.uid();
  v_p    public.profiles;
  v_code public.invite_codes;
  v_c    public.campuses;
begin
  if v_me is null then raise exception 'Please sign in again' using errcode = '28000'; end if;
  select * into v_p from public.profiles where id = v_me;
  if not found or v_p.account_status = 'banned' then raise exception 'Not allowed' using errcode = '42501'; end if;

  if (select count(*) from public.invite_attempts where user_id = v_me and not ok and at > now() - interval '1 hour') >= 8 then
    raise exception 'Too many tries. Please wait a while and try again.' using errcode = 'P0001', hint = 'invite_rate';
  end if;

  select * into v_code from public.invite_codes where code_hash = public.invite_code_hash(p_code) for update;
  if found then select * into v_c from public.campuses where id = v_code.campus_id; end if;

  -- Already verified at that campus: nothing to do, and the code isn't used up.
  if found and v_p.verification_status = 'verified' and v_p.campus_id = v_code.campus_id and v_code.used_by is distinct from v_me then
    return jsonb_build_object('ok', true, 'already', true, 'campus', jsonb_build_object('short_name', v_c.short_name, 'status', v_c.status));
  end if;

  if not found or v_code.used_at is not null or v_code.revoked_at is not null or v_code.expires_at <= now()
     or v_c.status not in ('prelaunch', 'live') or (v_p.verification_status = 'verified' and v_p.campus_id is distinct from v_code.campus_id) then
    insert into public.invite_attempts (user_id, ok) values (v_me, false);
    return jsonb_build_object('ok', false, 'error', 'invite_invalid');
  end if;

  update public.profiles
     set campus_id = v_code.campus_id,
         course_id = case when campus_id is distinct from v_code.campus_id then null else course_id end,
         hall_id   = case when campus_id is distinct from v_code.campus_id then null else hall_id end,
         verification_status = 'verified', verification_method = 'invite', verified_at = now()
   where id = v_me;
  update public.invite_codes set used_by = v_me, used_at = now() where id = v_code.id;
  insert into public.verification_requests (user_id, method, status, reviewed_at)
  values (v_me, 'invite', 'approved', now());
  insert into public.invite_attempts (user_id, ok) values (v_me, true);
  return jsonb_build_object('ok', true, 'campus', jsonb_build_object('short_name', v_c.short_name, 'status', v_c.status));
end;
$$;

-- Old attempt rows are of no use after a day.
create or replace function public.invite_cleanup()
returns void language sql security definer set search_path = '' as $$
  delete from public.invite_attempts where at < now() - interval '1 day';
$$;
revoke all on function public.invite_cleanup() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('invite-cleanup') where exists (select 1 from cron.job where jobname = 'invite-cleanup');
    perform cron.schedule('invite-cleanup', '30 3 * * *', $c$ select public.invite_cleanup() $c$);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 5. Campus applications (what an ambassador fills in on the website)
-- Only the waitlist Edge Function (bot check, rate limit) can add one. Only admins read them.
-- ---------------------------------------------------------------------
create table public.campus_applications (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  status         text not null default 'new' check (status in ('new', 'approved', 'rejected')),
  contact_name   text not null,
  contact_email  text not null,
  contact_phone  text,
  school_name    text not null,
  short_name     text not null,
  city           text,
  email_domains  text[] not null default '{}',
  halls          text[] not null default '{}',
  courses        text[] not null default '{}',
  security_phone text,
  theme          jsonb not null default '{}'::jsonb,
  spot_ideas     text,
  notes          text,
  ip_hash        text,
  campus_id      uuid references public.campuses (id) on delete set null,
  reviewed_at    timestamptz
);
create index campus_applications_ip_idx on public.campus_applications (ip_hash, created_at);
alter table public.campus_applications enable row level security;
revoke all on public.campus_applications from anon, authenticated;

create or replace function public.submit_campus_application(p_data jsonb, p_ip_hash text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name   text := btrim(coalesce(p_data ->> 'contact_name', ''));
  v_email  text := lower(btrim(coalesce(p_data ->> 'contact_email', '')));
  v_phone  text := nullif(btrim(coalesce(p_data ->> 'contact_phone', '')), '');
  v_school text := btrim(coalesce(p_data ->> 'school_name', ''));
  v_short  text := btrim(coalesce(p_data ->> 'short_name', ''));
  v_city   text := nullif(left(btrim(coalesce(p_data ->> 'city', '')), 60), '');
  v_secph  text := nullif(btrim(coalesce(p_data ->> 'security_phone', '')), '');
  v_domains text[];
  v_halls  text[];
  v_courses text[];
  v_theme  jsonb := '{}'::jsonb;
  d text;
begin
  if char_length(v_name) not between 2 and 80 then raise exception 'Add your name' using errcode = 'P0001', hint = 'invalid_input'; end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email doesn''t look right' using errcode = 'P0001', hint = 'invalid_input'; end if;
  if v_phone is not null and v_phone !~ '^[+0-9 ()-]{5,20}$' then raise exception 'That phone number doesn''t look right' using errcode = 'P0001', hint = 'invalid_input'; end if;
  if char_length(v_school) not between 3 and 120 then raise exception 'Add the school''s full name' using errcode = 'P0001', hint = 'invalid_input'; end if;
  if char_length(v_short) not between 1 and 30 then raise exception 'Add a short name (up to 30 characters)' using errcode = 'P0001', hint = 'invalid_input'; end if;
  if v_secph is not null and v_secph !~ '^[+0-9 ()-]{5,20}$' then raise exception 'That security number doesn''t look right' using errcode = 'P0001', hint = 'invalid_input'; end if;

  v_domains := coalesce(array(select distinct lower(btrim(x)) from jsonb_array_elements_text(coalesce(p_data -> 'email_domains', '[]'::jsonb)) x where btrim(x) <> ''), '{}');
  if cardinality(v_domains) > 5 then raise exception 'Up to 5 email domains' using errcode = 'P0001', hint = 'invalid_input'; end if;
  foreach d in array v_domains loop
    if d !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
      raise exception 'One of the email domains doesn''t look right' using errcode = 'P0001', hint = 'invalid_input';
    end if;
  end loop;
  v_halls := coalesce(array(select distinct left(btrim(x), 60) from jsonb_array_elements_text(coalesce(p_data -> 'halls', '[]'::jsonb)) x where btrim(x) <> ''), '{}');
  v_courses := coalesce(array(select distinct left(btrim(x), 100) from jsonb_array_elements_text(coalesce(p_data -> 'courses', '[]'::jsonb)) x where btrim(x) <> ''), '{}');
  if cardinality(v_halls) > 100 or cardinality(v_courses) > 300 then
    raise exception 'That list is too long. Send the rest later.' using errcode = 'P0001', hint = 'invalid_input';
  end if;
  if coalesce(p_data ->> 'primary_color', '') <> '' then
    if (p_data ->> 'primary_color') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Colors must look like #1a2b3c' using errcode = 'P0001', hint = 'invalid_input'; end if;
    v_theme := v_theme || jsonb_build_object('primary', p_data ->> 'primary_color');
  end if;
  if coalesce(p_data ->> 'accent_color', '') <> '' then
    if (p_data ->> 'accent_color') !~ '^#[0-9a-fA-F]{6}$' then raise exception 'Colors must look like #1a2b3c' using errcode = 'P0001', hint = 'invalid_input'; end if;
    v_theme := v_theme || jsonb_build_object('accent', p_data ->> 'accent_color');
  end if;
  if coalesce(p_data ->> 'logo_url', '') <> '' then
    if (p_data ->> 'logo_url') !~ '^https://[^\s]{4,250}$' then raise exception 'The logo must be a link starting with https://' using errcode = 'P0001', hint = 'invalid_input'; end if;
    v_theme := v_theme || jsonb_build_object('logo_url', p_data ->> 'logo_url');
  end if;

  if p_ip_hash is not null and (select count(*) from public.campus_applications
                                 where ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'Too many tries from here. Please try again tomorrow.' using errcode = 'P0001', hint = 'rate_limited';
  end if;

  insert into public.campus_applications (contact_name, contact_email, contact_phone, school_name, short_name, city,
                                          email_domains, halls, courses, security_phone, theme, spot_ideas, notes, ip_hash)
  values (v_name, v_email, v_phone, v_school, v_short, v_city, v_domains, v_halls, v_courses, v_secph, v_theme,
          nullif(left(btrim(coalesce(p_data ->> 'spot_ideas', '')), 1000), ''),
          nullif(left(btrim(coalesce(p_data ->> 'notes', '')), 1000), ''), p_ip_hash);
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.submit_campus_application(jsonb, text) from public, anon, authenticated;
grant execute on function public.submit_campus_application(jsonb, text) to service_role;

create or replace function public.admin_list_applications()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return coalesce((select jsonb_agg(to_jsonb(a) - 'ip_hash' order by a.created_at desc)
                     from (select * from public.campus_applications order by created_at desc limit 200) a), '[]'::jsonb);
end;
$$;

-- Approve: makes the campus (status "setting up") with the halls and courses they listed. Adding the representative
-- as staff is a separate step (Admin > Campuses > Team).
create or replace function public.admin_create_campus_from_application(p_application uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_a  public.campus_applications;
  v_id uuid;
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  select * into v_a from public.campus_applications where id = p_application for update;
  if not found then raise exception 'Application not found' using errcode = 'P0002'; end if;
  if v_a.status <> 'new' then raise exception 'That application was already handled' using errcode = 'P0001'; end if;
  v_id := public.admin_create_campus(jsonb_build_object(
            'name', v_a.school_name, 'short_name', v_a.short_name, 'city', v_a.city, 'status', 'setting_up',
            'email_domains', to_jsonb(v_a.email_domains), 'security_phone', v_a.security_phone, 'theme', v_a.theme));
  insert into public.halls (campus_id, name) select v_id, h from unnest(v_a.halls) h on conflict do nothing;
  insert into public.courses (campus_id, name) select v_id, c from unnest(v_a.courses) c on conflict do nothing;
  update public.campus_applications set status = 'approved', campus_id = v_id, reviewed_at = now() where id = p_application;
  return v_id;
end;
$$;

create or replace function public.admin_reject_application(p_application uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  update public.campus_applications set status = 'rejected', reviewed_at = now() where id = p_application and status = 'new';
  if not found then raise exception 'Application not found' using errcode = 'P0002'; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Who may call what
-- (New functions start with no access: every one named here is checked inside as well.)
-- ---------------------------------------------------------------------
revoke execute on function
  public.admin_overview(int, uuid), public.admin_safety_insights(int, uuid), public.admin_reach(uuid),
  public.admin_search_users(text, text, int, int, uuid), public.admin_year_overview(uuid),
  public.admin_campus_counts(uuid), public.admin_list_reports(text, uuid), public.admin_report_context(uuid),
  public.escalate_report(uuid, text), public.admin_list_campuses(), public.admin_create_campus(jsonb),
  public.admin_update_campus(uuid, jsonb), public.admin_set_staff_campuses(uuid, uuid[]),
  public.admin_seed_campus_questions(uuid, int), public.create_invite_codes(uuid, int, text),
  public.list_invite_codes(uuid), public.revoke_invite_code(uuid), public.redeem_invite_code(text),
  public.admin_list_applications(), public.admin_create_campus_from_application(uuid),
  public.admin_reject_application(uuid) from public, anon;
grant execute on function
  public.admin_overview(int, uuid), public.admin_safety_insights(int, uuid), public.admin_reach(uuid),
  public.admin_search_users(text, text, int, int, uuid), public.admin_year_overview(uuid),
  public.admin_campus_counts(uuid), public.admin_list_reports(text, uuid), public.admin_report_context(uuid),
  public.escalate_report(uuid, text), public.admin_list_campuses(), public.admin_create_campus(jsonb),
  public.admin_update_campus(uuid, jsonb), public.admin_set_staff_campuses(uuid, uuid[]),
  public.admin_seed_campus_questions(uuid, int), public.create_invite_codes(uuid, int, text),
  public.list_invite_codes(uuid), public.revoke_invite_code(uuid), public.redeem_invite_code(text),
  public.admin_list_applications(), public.admin_create_campus_from_application(uuid),
  public.admin_reject_application(uuid) to authenticated;
