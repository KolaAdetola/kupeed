-- Kupeed · data protection: keyed email hashes and encrypted moderation data.
--
-- Run supabase/setup_vault_keys.sql FIRST (it creates the two Vault keys). This migration stops with a clear
-- message if they are missing.
--
-- 1. email_hash() becomes a keyed hash (HMAC-SHA256). Anyone who steals a copy of the database can no longer
--    test "is this person's email in the ban list?" by hashing guesses, because they don't have the key.
-- 2. Report details, the frozen chat, the reported person's frozen profile, a couple's frozen notes and
--    captions, and verification reviewer notes are stored encrypted (pgcrypto, key from Vault). Staff read
--    them only through get_report_evidence(), which checks the role and writes an audit line every time.
-- 3. Nothing that is searched, filtered or used by row-level security is encrypted (birth_date, gender,
--    show_me, course, year_level stay as they are). The couple photo PATHS stay readable because the
--    storage policy checks them.
-- Uses Vault and pgcrypto only. No pgsodium.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Reading a key (internal: nothing outside the database can run this)
-- ---------------------------------------------------------------------
create or replace function public.data_key(p_name text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare v_key text;
begin
  select decrypted_secret into v_key from vault.decrypted_secrets where name = p_name;
  if v_key is null or char_length(v_key) < 32 then
    -- Fail loudly. A missing key must never quietly produce empty hashes or unreadable data.
    raise exception 'The key "%" is missing. Run supabase/setup_vault_keys.sql first.', p_name using errcode = 'P0001';
  end if;
  return v_key;
end;
$$;
revoke all on function public.data_key(text) from public, anon, authenticated, service_role;

-- Stop now, before anything is changed, if either key is missing.
do $$ begin perform public.data_key('email_hash_key'); perform public.data_key('moderation_key'); end $$;

-- ---------------------------------------------------------------------
-- 2. Keyed email hash
-- Same name, same input, same shape (64 hex characters), so every caller (hide by email, the signup trigger,
-- ban checks, close_underage_account) keeps working unchanged. Null in, null out, as before.
-- ---------------------------------------------------------------------
create or replace function public.email_hash(p_email text)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if p_email is null then return null; end if;
  return encode(
    extensions.hmac(convert_to(lower(btrim(p_email)), 'UTF8'),
                    convert_to(public.data_key('email_hash_key'), 'UTF8'),
                    'sha256'),
    'hex');
end;
$$;
-- Only other database functions use it. Letting clients call it would hand out a hashing service.
revoke all on function public.email_hash(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Re-key what already exists (old values were plain SHA-256 and can't be converted directly)
-- Kept: bans whose account still exists, and "hide this email" entries whose person has since joined.
-- Dropped: hashes that have no account to rebuild them from. Counts are printed. See
-- supabase/data_protection_precheck.sql, which shows these numbers before you run this.
-- ---------------------------------------------------------------------
do $$
declare
  v_bans_before int;
  v_bans_kept   int;
  v_hide_drop   int;
begin
  create temp table _rekey_bans on commit drop as
  select distinct on (public.email_hash(e.addr))
         public.email_hash(e.addr) as new_hash, b.reason, b.created_at
    from (
      select u.email as addr from public.profiles p join auth.users u on u.id = p.id
       where p.account_status = 'banned'
      union
      select pp.school_email from public.profiles p join public.profile_private pp on pp.user_id = p.id
       where p.account_status = 'banned'
    ) e
    join public.banned_identities b
      on b.identity_hash = encode(sha256(convert_to(lower(btrim(e.addr)), 'UTF8')), 'hex')
   where e.addr is not null;

  select count(*) into v_bans_before from public.banned_identities;
  delete from public.banned_identities;
  insert into public.banned_identities (identity_hash, kind, reason, created_at)
  select new_hash, 'email', reason, created_at from _rekey_bans;
  select count(*) into v_bans_kept from public.banned_identities;

  create temp table _rekey_hidden on commit drop as
  select distinct on (h.id) h.id, public.email_hash(c.addr) as new_hash
    from public.hidden_profiles h
    join lateral (
      select u.email as addr from auth.users u where u.id = h.hidden_user_id
      union all
      select pp.school_email from public.profile_private pp where pp.user_id = h.hidden_user_id
    ) c on c.addr is not null
   where h.email_hash is not null and h.hidden_user_id is not null
     and encode(sha256(convert_to(lower(btrim(c.addr)), 'UTF8')), 'hex') = h.email_hash;

  update public.hidden_profiles h set email_hash = r.new_hash from _rekey_hidden r where h.id = r.id;

  -- Entries for people who have not joined: no account to rebuild the hash from.
  select count(*) into v_hide_drop from public.hidden_profiles where email_hash is not null and hidden_user_id is null;
  delete from public.hidden_profiles where email_hash is not null and hidden_user_id is null;

  -- A joined person's entry that matched neither email: keep the entry (it still hides them by account),
  -- with a hash that matches nothing. Setting it to null would change the label the owner sees.
  update public.hidden_profiles h set email_hash = public.email_hash('unmatched:' || h.id::text)
   where h.email_hash is not null and h.hidden_user_id is not null
     and h.id not in (select id from _rekey_hidden);

  raise notice 'email hashes: % ban(s) before, % re-keyed, % dropped; % hide-by-email entr(ies) dropped',
    v_bans_before, v_bans_kept, v_bans_before - v_bans_kept, v_hide_drop;
end $$;

-- ---------------------------------------------------------------------
-- 4. Encrypt / decrypt helpers (internal)
-- AES-256 through pgcrypto's pgp_sym_encrypt. Text in, bytea out. The key comes from Vault inside the function
-- and never leaves the database.
-- ---------------------------------------------------------------------
create or replace function public.moderation_encrypt(p_text text)
returns bytea language plpgsql stable security definer set search_path = '' as $$
begin
  if p_text is null then return null; end if;
  return extensions.pgp_sym_encrypt(p_text, public.data_key('moderation_key'), 'cipher-algo=aes256');
end;
$$;

create or replace function public.moderation_decrypt(p_data bytea)
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if p_data is null then return null; end if;
  return extensions.pgp_sym_decrypt(p_data, public.data_key('moderation_key'));
end;
$$;
revoke all on function public.moderation_encrypt(text), public.moderation_decrypt(bytea)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 5. Encrypted columns: add, back-fill existing rows, then drop the readable ones
-- ---------------------------------------------------------------------
alter table public.reports               add column details_enc          bytea;
alter table public.report_evidence       add column messages_enc         bytea,
                                         add column reported_profile_enc bytea,
                                         add column couple_enc           bytea;
alter table public.verification_requests add column reviewer_note_enc    bytea;

update public.reports set details_enc = public.moderation_encrypt(details) where details is not null;

update public.report_evidence
   set messages_enc         = public.moderation_encrypt(messages::text),
       reported_profile_enc = public.moderation_encrypt(reported_profile::text),
       couple_enc           = case when couple = '{}'::jsonb then null else public.moderation_encrypt(couple::text) end;

-- The readable couple column keeps only what the storage policy and the "keep while a report is open" check
-- need: the couple id and the photo paths. Notes and captions are in couple_enc.
update public.report_evidence
   set couple = jsonb_build_object('couple_id', couple -> 'couple_id', 'paths', coalesce(couple -> 'paths', '[]'::jsonb))
 where couple <> '{}'::jsonb;

update public.verification_requests set reviewer_note_enc = public.moderation_encrypt(reviewer_note) where reviewer_note is not null;

-- Rewrite every function that wrote the old columns BEFORE the columns go (below).

-- 5a. Reports: encrypt on the way in. Same rules as before (20261120000001_couples.sql), different storage.
create or replace function public.submit_report(
  p_reported      uuid,
  p_category_id   smallint,
  p_source        public.report_source,
  p_match_id      uuid    default null,
  p_details       text    default null,
  p_include_chat  boolean default true,
  p_also_block    boolean default true
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me        uuid := auth.uid();
  v_cat       public.report_categories;
  v_match     uuid;
  v_id        uuid;
  v_ref       bigint;
  v_couple    uuid;
  v_evidence  jsonb := '{}'::jsonb;
  v_messages  jsonb := '[]'::jsonb;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_reported is null or p_reported = v_me then
    raise exception 'Choose who you''re reporting' using errcode = 'P0001';
  end if;

  select * into v_cat from public.report_categories where id = p_category_id and is_active;
  if not found then raise exception 'Choose a reason' using errcode = 'P0001'; end if;

  select id into v_match from public.matches
  where user_a = least(v_me, p_reported) and user_b = greatest(v_me, p_reported);

  if p_match_id is not null and p_match_id is distinct from v_match then
    raise exception 'Conversation not found' using errcode = 'P0002';
  end if;

  if v_match is null and not exists (
       select 1 from public.daily_suggestions where user_id = v_me and suggested_id = p_reported) then
    raise exception 'You can only report people you''ve been shown or matched with' using errcode = '42501';
  end if;

  if (select count(*) from public.reports
      where reporter_id = v_me and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'You''ve sent a lot of reports today. Contact support if you need help.' using errcode = 'P0001';
  end if;

  insert into public.reports (reporter_id, reported_id, category_id, source, match_id,
                              details_enc, include_chat, also_block, severity)
  values (v_me, p_reported, v_cat.id, p_source, v_match,
          public.moderation_encrypt(nullif(btrim(p_details), '')), p_include_chat, p_also_block, v_cat.default_severity)
  returning id, ref into v_id, v_ref;

  if p_include_chat and v_match is not null then
    select c.id into v_couple from public.couples c
     where c.user_a = least(v_me, p_reported) and c.user_b = greatest(v_me, p_reported)
       and c.started_at is not null and c.purged_at is null
     order by c.started_at desc limit 1;
    if v_couple is not null then
      v_evidence := jsonb_build_object(
        'couple_id', v_couple,
        'notes', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', n.id, 'from', case when n.author_id = v_me then 'reporter' else 'reported' end,
                   'body', n.body, 'at', n.created_at) order by n.created_at)
                 from (select * from public.couple_notes where couple_id = v_couple order by created_at desc limit 100) n),
                 '[]'::jsonb),
        'memories', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', m.id, 'from', case when m.author_id = v_me then 'reporter' else 'reported' end,
                   'kind', m.kind, 'caption', m.caption, 'date', m.memory_date, 'path', m.storage_path,
                   'at', m.created_at) order by m.created_at)
                 from (select * from public.couple_memories where couple_id = v_couple order by created_at desc limit 100) m),
                 '[]'::jsonb),
        'paths', coalesce((select jsonb_agg(m.storage_path)
                 from (select storage_path from public.couple_memories
                        where couple_id = v_couple and kind = 'photo' order by created_at desc limit 100) m),
                 '[]'::jsonb)
      );
    end if;

    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.id, 'from', case when x.sender_id = v_me then 'reporter' else 'reported' end,
             'kind', x.kind, 'body', x.body, 'sticker', x.sticker, 'reply_to', x.reply_to,
             'at', x.created_at)
           order by x.created_at), '[]'::jsonb)
      into v_messages
      from (select * from public.messages where match_id = v_match order by created_at desc limit 100) x;
  end if;

  insert into public.report_evidence (report_id, messages_enc, reported_profile_enc, couple, couple_enc)
  values (
    v_id,
    public.moderation_encrypt(v_messages::text),
    public.moderation_encrypt(public.profile_card(v_me, p_reported, true)::text),
    case when v_evidence = '{}'::jsonb then '{}'::jsonb
         else jsonb_build_object('couple_id', v_evidence -> 'couple_id', 'paths', v_evidence -> 'paths') end,
    case when v_evidence = '{}'::jsonb then null else public.moderation_encrypt(v_evidence::text) end
  );

  if p_also_block then
    insert into public.blocks (blocker_id, blocked_id) values (v_me, p_reported)
    on conflict do nothing;
  end if;

  return jsonb_build_object('report_id', v_id, 'ref', v_ref, 'blocked', p_also_block);
end;
$$;

-- 5b. Verification: the reviewer's free-text note is encrypted, and is no longer copied into the audit log in
-- clear (the audit line carries the decision or the chosen reason instead).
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

-- 5c. A school email that verifies a student closes their pending ID upload (same as 20261115000000_age_rules.sql).
create or replace function public.apply_school_email_verification(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_campus  uuid := public.campus_for_email(p_email);
  v_require boolean := coalesce((public.setting('require_id_verification', 'false'::jsonb)) #>> '{}', 'false')::boolean;
begin
  if v_campus is null then
    return;
  end if;

  update public.profile_private set school_email = lower(p_email) where user_id = p_user;

  if v_require then
    update public.profiles set campus_id = v_campus where id = p_user and campus_id is null;
  else
    update public.profiles
       set campus_id = v_campus,
           verification_status = 'verified',
           verification_method = 'school_email',
           verified_at = now()
     where id = p_user
       and verification_status <> 'verified'
       and account_status <> 'banned';

    if found then
      update public.verification_requests
         set status = 'approved', reviewed_at = now(),
             reviewer_note_enc = public.moderation_encrypt('Superseded by school email verification')
       where user_id = p_user and status = 'pending';

      insert into public.verification_requests (user_id, method, school_email, status, reviewed_at)
      values (p_user, 'school_email', lower(p_email), 'approved', now());
    end if;
  end if;

  update public.hidden_profiles h
     set hidden_user_id = p_user
   where h.email_hash = public.email_hash(p_email)
     and h.hidden_user_id is null
     and h.owner_id <> p_user
     and not exists (select 1 from public.hidden_profiles x
                     where x.owner_id = h.owner_id and x.hidden_user_id = p_user);
end;
$$;

-- 5d. Closing an under-18 account: the reviewer's free text is encrypted; the audit line says "Under 18".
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

-- The readable columns go. After this, nothing in the database holds this text in clear.
alter table public.reports               drop column details;
alter table public.report_evidence       drop column messages, drop column reported_profile;
alter table public.verification_requests drop column reviewer_note;

-- ---------------------------------------------------------------------
-- 6. get_report_evidence: the ONLY way to read the locked report data
-- Moderators, safety leads and admins. Every call writes an audit line, so opening a report is always on the
-- record, including who opened it.
-- ---------------------------------------------------------------------
create or replace function public.get_report_evidence(p_report uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['moderator', 'safety_lead', 'admin']::public.staff_role[]);
  v_rep   public.reports;
  v_ev    public.report_evidence;
begin
  select * into v_rep from public.reports where id = p_report;
  if not found then raise exception 'Report not found' using errcode = 'P0002'; end if;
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
revoke execute on function public.get_report_evidence(uuid) from public, anon;
grant  execute on function public.get_report_evidence(uuid) to authenticated;
