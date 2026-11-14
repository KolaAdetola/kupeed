-- Kupeed launch check. READ-ONLY: it only looks, it never changes anything.
--
-- The Supabase SQL editor shows only the result of the LAST query you run, so run these one at a time:
-- select one block (from its "-- N." line to its semicolon), then press Run. Each says what a good answer looks like.

-- 1. Are all the migrations applied? Every row should say ok. A MISSING row names the migration to run.
select check_name, case when ok then 'ok' else 'MISSING → run ' || fix end as status
from (values
  ('fair suggestions',   to_regprocedure('public.admin_reach()') is not null,                                   '20261109000000_fair_suggestions.sql'),
  ('consents',           to_regclass('public.consents') is not null,                                            '20261110000000_consents.sql'),
  ('daily question',     to_regclass('public.daily_questions') is not null,                                     '20261111000000_daily_question.sql'),
  ('profile banner',     exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'banner_kind'), '20261112000000_profile_banner.sql'),
  ('age rules',          to_regprocedure('public.get_age_rules()') is not null,                                 '20261115000000_age_rules.sql'),
  ('year levels',        to_regprocedure('public.set_my_year_level(public.year_level)') is not null,            '20261116000000_year_levels.sql'),
  ('safe meetup',        to_regclass('public.meetup_plans') is not null,                                        '20261117000001_safe_meetup.sql'),
  ('campus tab',         to_regclass('public.campus_events') is not null,                                       '20261118000000_campus_tab.sql'),
  ('games',              to_regclass('public.game_sessions') is not null,                                       '20261119000001_games.sql'),
  ('couples',            to_regclass('public.couples') is not null,                                             '20261120000001_couples.sql'),
  ('launch hardening',   not has_function_privilege('anon', 'public.admin_reach()', 'execute'),                 '20261121000000_launch_hardening.sql'),
  ('ID cleanup fix',     exists (select 1 from pg_constraint where conname = 'verification_requests_id_image_present'), '20261121000001_fix_id_image_cleanup.sql'),
  ('waitlist',           to_regclass('public.waitlist') is not null,                                            '20261122000000_waitlist.sql'),
  ('data protection',    to_regprocedure('public.get_report_evidence(uuid)') is not null,                       '20261123000000_data_protection.sql (run supabase/setup_vault_keys.sql first)'),
  ('encrypted messages', to_regprocedure('public.send_message(uuid,public.message_kind,text,text,smallint,uuid)') is not null, '20261124000000_encrypted_messages.sql'),
  ('campus status',      exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'campuses' and column_name = 'status'), '20261125000001_multi_campus.sql (run 20261125000000 first)'),
  ('campus admin',       to_regprocedure('public.redeem_invite_code(text)') is not null,                        '20261125000002_campus_admin.sql'),
  ('waitlist schools',   exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'waitlist' and column_name = 'campus_id'), '20261125000003_waitlist_schools.sql')
) as t(check_name, ok, fix);

-- 2. Are the scheduled jobs set up? You should see all 11 rows, each with active = true. A missing one means that job isn't scheduled:
--    run the matching cron.schedule line from its migration (they're all in supabase/migrations).
select jobname, schedule, active
from cron.job
where jobname in ('daily-suggestions', 'expire-quiet-matches', 'lift-expired-suspensions', 'push-daily-drop', 'push-announcements',
                  'advance-year-levels', 'expire-games', 'couples-maintenance', 'couples-purge-files', 'purge-id-images', 'waitlist-cleanup')
order by jobname;

-- 3. Are the push secrets in the Vault? You should see both names. (Only the names are shown, never the values.)
select name from vault.secrets where name in ('push_function_url', 'push_webhook_secret') order by name;

-- 4. Is anything still a placeholder? This should return NO rows.
select 'hall' as what, name as value from public.halls where name like '[%'
union all select 'meetup spot to review', name from public.meetup_spots
union all select 'campus without a security number', name from public.campuses where is_active and security_phone is null
union all select 'campus with no email domain', name from public.campuses where is_active and cardinality(email_domains) = 0;
-- (The meetup spots listed are the starter ones: rename or switch off any that don't exist at your campus.)

-- 5. Staff: you need at least one admin. Roles and whether they're active.
select role, count(*) filter (where is_active) as active, count(*) as total from public.staff group by role order by role;

-- 6. The launch settings. Read each one and make sure it's what you intend.
select key, value from public.app_settings
where key in ('allowed_year_levels', 'require_id_verification', 'require_id_for_restricted_levels', 'min_age', 'max_age',
              'daily_suggestions', 'min_daily_exposure', 'id_image_retention_days', 'couple_pause_days', 'couple_keep_days',
              'year_advance_date')
order by key;

-- 7. Content for the Campus tab: how many days of questions are scheduled ahead, plus events and votes.
select
  (select count(*) from public.daily_questions where for_date >= public.campus_today(campus_id) ) as question_days_ahead,
  (select count(*) from public.campus_events where status = 'published' and starts_at > now()) as upcoming_events,
  (select count(*) from public.social_polls where is_active and closes_at > now()) as open_votes,
  (select count(*) from public.meetup_spots where is_active) as date_spots
from (select id as campus_id from public.campuses where is_active limit 1) c;

-- 8. Storage: all four buckets should exist and every one should be private (public = false).
select id, public, file_size_limit from storage.buckets order by id;

-- 9. Real people already in the database (so you know whether test accounts are mixed in with real ones).
select verification_status, count(*) from public.profiles group by verification_status order by 1;

-- 10. Are the three Vault keys in place? (Names and a yes/no only: this never shows a key.)
--     Both rows should say true. If one is missing, run supabase/setup_vault_keys.sql.
select k.name, exists (select 1 from vault.secrets s where s.name = k.name) as in_vault
from (values ('email_hash_key'), ('moderation_key'), ('messages_key')) as k(name);

-- 11. Campuses: each should have a status, and at least one should be live. Nile should say live.
select slug, short_name, status, city from public.campuses order by created_at;

-- 12. Who is staff, and which campuses they cover. Every non-admin should have at least one campus, or they see nothing.
select s.display_name, s.role, s.is_active,
       coalesce((select string_agg(c.short_name, ', ' order by c.short_name)
                   from public.staff_campuses sc join public.campuses c on c.id = sc.campus_id
                  where sc.staff_id = s.user_id), case when s.role = 'admin' then '(all)' else 'NONE: assign a campus' end) as campuses
from public.staff s order by s.role, s.display_name;

-- 13. The switches for this phase. Expect: school_email_verifies false, id_verification_enabled false,
--     waitlist_emails_enabled false until you can send email.
select key, value from public.app_settings
 where key in ('school_email_verifies', 'id_verification_enabled', 'waitlist_emails_enabled') order by key;
