-- =====================================================================
-- [App Name] · Initial schema (MVP)
-- Campus dating app · first campus: Nile University of Nigeria
--
-- Target: Supabase (Postgres 15+). Run with `supabase db push` or paste
-- into the SQL editor. Seed data lives in supabase/seed.sql.
--
-- Design principles
--   1. Verified students only. Nobody appears in anyone's feed until
--      verified, 18+, onboarded and in good standing (is_eligible()).
--   2. Clients never read other students' rows directly. Every view of
--      another person goes through a SECURITY DEFINER RPC that applies
--      blocks, hides and privacy toggles (hall/year) on the server.
--   3. Moderators see reports and the evidence attached to them, never
--      private chats in bulk.
--   4. Every moderation decision is written to an append-only audit log.
--   5. Data minimisation (NDPA): student ID images are deleted after
--      review, emails are hashed where we only need to compare them.
--
-- Sections
--   0  Extensions & enums
--   1  Campus catalog
--   2  Profiles & private data
--   3  Photos, interests, prompts
--   4  Privacy: hides & blocks
--   5  Staff & verification
--   6  Daily suggestions, decisions, matches
--   7  Chat
--   8  Reports, moderation, notices, announcements, settings
--   9  Helper functions
--  10  Triggers
--  11  Row-level security
--  12  App RPCs (mobile)
--  13  Staff RPCs (admin dashboard)
--  14  Scheduled jobs
--  15  Storage buckets & policies
--  16  Realtime & grants
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. Enums
-- ---------------------------------------------------------------------

create type public.verification_status as enum
  ('unverified', 'pending', 'verified', 'rejected', 'reupload_requested');
create type public.verification_method as enum ('school_email', 'student_id');
create type public.request_status      as enum ('pending', 'approved', 'rejected', 'reupload_requested');
create type public.account_status      as enum ('active', 'suspended', 'banned');
create type public.intent              as enum ('relationship', 'getting_to_know', 'friendship_first');
-- Which gender options to offer is a product + legal decision; extend
-- later with: alter type public.gender add value '...';
create type public.gender              as enum ('woman', 'man');
create type public.year_level          as enum ('100L', '200L', '300L', '400L', '500L', 'PG');
create type public.photo_status        as enum ('pending', 'approved', 'rejected');
create type public.decision            as enum ('interested', 'pass');
create type public.match_end_reason    as enum ('unmatched', 'blocked', 'moderation', 'expired');
create type public.message_kind        as enum ('text', 'sticker', 'starter');
create type public.report_source       as enum ('profile', 'chat');
create type public.report_status       as enum ('open', 'in_review', 'resolved', 'dismissed');
create type public.severity            as enum ('low', 'medium', 'high');
create type public.staff_role          as enum ('admin', 'safety_lead', 'moderator', 'verifier');
create type public.mod_action as enum (
  'note', 'assign', 'dismiss', 'warn', 'suspend', 'unsuspend', 'ban', 'unban',
  'verification_approved', 'verification_rejected', 'verification_reupload_requested',
  'photo_removed'
);


-- ---------------------------------------------------------------------
-- 1. Campus catalog
-- ---------------------------------------------------------------------
create table public.campuses (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  name           text not null,
  -- lower-case domains; subdomains match too (student.x.edu.ng matches x.edu.ng)
  email_domains  text[] not null default '{}',
  timezone       text not null default 'Africa/Lagos',
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

create table public.halls (
  id         uuid primary key default gen_random_uuid(),
  campus_id  uuid not null references public.campuses (id) on delete cascade,
  name       text not null,
  unique (campus_id, name)
);

create table public.courses (
  id         uuid primary key default gen_random_uuid(),
  campus_id  uuid not null references public.campuses (id) on delete cascade,
  name       text not null,
  faculty    text,
  unique (campus_id, name)
);


-- ---------------------------------------------------------------------
-- 2. Profiles & private data
-- ---------------------------------------------------------------------
-- One row per auth user, created by a trigger on auth.users.
-- Users can update only the columns granted in section 16.
create table public.profiles (
  id                       uuid primary key references auth.users (id) on delete cascade,
  campus_id                uuid references public.campuses (id),
  first_name               text check (char_length(btrim(first_name)) between 1 and 40),
  gender                   public.gender,
  show_me                  public.gender[] not null default '{}',
  course_id                uuid references public.courses (id),
  year_level               public.year_level,
  hall_id                  uuid references public.halls (id),
  show_hall                boolean not null default false,   -- hidden by default
  show_year                boolean not null default true,
  intent                   public.intent,
  verification_status      public.verification_status not null default 'unverified',
  verification_method      public.verification_method,
  verified_at              timestamptz,
  account_status           public.account_status not null default 'active',
  suspended_until          timestamptz,
  is_paused                boolean not null default false,  -- "Pause my profile"
  onboarding_completed_at  timestamptz,
  last_active_at           timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index profiles_feed_idx on public.profiles (campus_id, verification_status, account_status)
  where onboarding_completed_at is not null and not is_paused;

-- Data other students must never see. Owner can read; only birth_date is writable.
create table public.profile_private (
  user_id       uuid primary key references public.profiles (id) on delete cascade,
  birth_date    date check (birth_date > date '1940-01-01'),
  school_email  text check (school_email = lower(school_email)),  -- stored lower-case
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.user_settings (
  user_id              uuid primary key references public.profiles (id) on delete cascade,
  notify_daily_drop    boolean not null default true,
  notify_new_match     boolean not null default true,
  notify_messages      boolean not null default true,
  notify_announcements boolean not null default true,
  updated_at           timestamptz not null default now()
);

create table public.push_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  token         text not null unique,                 -- Expo push token
  platform      text not null check (platform in ('android', 'ios', 'web')),
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id);


-- ---------------------------------------------------------------------
-- 3. Photos, interests, prompts
-- ---------------------------------------------------------------------
-- Files live in the private 'profile-photos' bucket at {user_id}/{uuid}.webp.
-- Compress on device before upload (≈1080px long edge, WebP q≈0.7, plus a
-- ≈320px thumb) to keep the feed light on data.
create table public.profile_photos (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  storage_path  text not null unique,
  thumb_path    text,
  position      smallint not null check (position between 0 and 5),  -- 0 = main photo
  width         int check (width > 0),
  height        int check (height > 0),
  status        public.photo_status not null default 'approved',     -- post-moderation for MVP
  created_at    timestamptz not null default now(),
  constraint profile_photos_owner_path check (split_part(storage_path, '/', 1) = user_id::text),
  constraint profile_photos_position_uq unique (user_id, position) deferrable initially deferred
);

create table public.interest_tags (
  id         smallint generated always as identity primary key,
  slug       text not null unique,
  label      text not null,
  category   text,
  sort       smallint not null default 0,
  is_active  boolean not null default true
);

create table public.profile_interests (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  interest_id  smallint not null references public.interest_tags (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (user_id, interest_id)
);
create index profile_interests_interest_idx on public.profile_interests (interest_id);

create table public.prompt_questions (
  id         smallint generated always as identity primary key,
  text       text not null unique,
  sort       smallint not null default 0,
  is_active  boolean not null default true
);

create table public.profile_prompts (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  position     smallint not null check (position between 1 and 3),
  question_id  smallint not null references public.prompt_questions (id),
  answer       text not null check (char_length(btrim(answer)) between 1 and 200),
  updated_at   timestamptz not null default now(),
  primary key (user_id, position),
  unique (user_id, question_id)
);


-- ---------------------------------------------------------------------
-- 4. Privacy: hides & blocks
-- ---------------------------------------------------------------------
-- "Hide my profile from specific people". A user hides someone either by
-- their school email (works even before that person joins: we store only
-- a SHA-256 hash and resolve it at signup) or directly by user id.
-- Hidden in both directions. The hidden person is never told.
create table public.hidden_profiles (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references public.profiles (id) on delete cascade,
  label           text check (char_length(label) <= 60),  -- owner's private note, e.g. "My ex"
  email_hash      text,                                    -- sha256(lower(email)) hex
  hidden_user_id  uuid references public.profiles (id) on delete cascade,
  created_at      timestamptz not null default now(),
  check (email_hash is not null or hidden_user_id is not null),
  check (hidden_user_id is distinct from owner_id)
);
create index hidden_profiles_owner_idx  on public.hidden_profiles (owner_id);
create index hidden_profiles_hidden_idx on public.hidden_profiles (hidden_user_id);
create index hidden_profiles_hash_idx   on public.hidden_profiles (email_hash) where hidden_user_id is null;
create unique index hidden_profiles_owner_user_uq on public.hidden_profiles (owner_id, hidden_user_id)
  where hidden_user_id is not null;

create table public.blocks (
  blocker_id  uuid not null references public.profiles (id) on delete cascade,
  blocked_id  uuid not null references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

-- Hashes of banned emails / student IDs so a banned person can't simply
-- delete the account and sign up again. Hashes only (NDPA minimisation).
create table public.banned_identities (
  identity_hash  text primary key,
  kind           text not null check (kind in ('email', 'student_id')),
  reason         text,
  created_at     timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 5. Staff & verification
-- ---------------------------------------------------------------------
-- Moderators sign in to the admin dashboard with their own auth account.
-- Add the first admin manually:
--   insert into public.staff (user_id, role, display_name) values ('<auth uid>', 'admin', 'Kola');
create table public.staff (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  role          public.staff_role not null,
  display_name  text not null,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.verification_requests (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references public.profiles (id) on delete cascade,
  method               public.verification_method not null,
  school_email         text,
  id_image_path        text,      -- 'student-ids' bucket, {user_id}/{uuid}.jpg
  status               public.request_status not null default 'pending',
  reject_reason        text,
  reviewer_id          uuid references public.staff (user_id) on delete set null,
  reviewer_note        text,
  reviewed_at          timestamptz,
  id_image_deleted_at  timestamptz,
  created_at           timestamptz not null default now(),
  check (method <> 'student_id' or id_image_path is not null),
  check (id_image_path is null or split_part(id_image_path, '/', 1) = user_id::text)
);
create unique index verification_one_pending_uq on public.verification_requests (user_id) where status = 'pending';
create index verification_queue_idx on public.verification_requests (status, created_at);


-- ---------------------------------------------------------------------
-- 6. Daily suggestions, decisions, matches
-- ---------------------------------------------------------------------
-- A few curated people per day, generated by generate_daily_suggestions().
create table public.daily_suggestions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  suggested_id  uuid not null references public.profiles (id) on delete cascade,
  for_date      date not null,
  rank          smallint not null,
  score         numeric not null default 0,
  reasons       jsonb not null default '{}',
  seen_at       timestamptz,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  unique (user_id, suggested_id, for_date),
  check (user_id <> suggested_id)
);
create index daily_suggestions_feed_idx on public.daily_suggestions (user_id, for_date, rank);
create index daily_suggestions_exposure_idx on public.daily_suggestions (suggested_id, for_date);

-- Interested / Pass. Never readable by the target (nobody learns who passed).
create table public.decisions (
  actor_id    uuid not null references public.profiles (id) on delete cascade,
  target_id   uuid not null references public.profiles (id) on delete cascade,
  decision    public.decision not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (actor_id, target_id),
  check (actor_id <> target_id)
);
create index decisions_target_idx on public.decisions (target_id, decision);

-- user_a < user_b keeps one row per pair.
create table public.matches (
  id               uuid primary key default gen_random_uuid(),
  user_a           uuid not null references public.profiles (id) on delete cascade,
  user_b           uuid not null references public.profiles (id) on delete cascade,
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz,
  ended_at         timestamptz,
  ended_by         uuid references public.profiles (id) on delete set null,
  end_reason       public.match_end_reason,
  unique (user_a, user_b),
  check (user_a < user_b),
  check ((ended_at is null) = (end_reason is null))
);
create index matches_user_a_idx on public.matches (user_a) where ended_at is null;
create index matches_user_b_idx on public.matches (user_b) where ended_at is null;


-- ---------------------------------------------------------------------
-- 7. Chat
-- ---------------------------------------------------------------------
create table public.conversation_starters (
  id         smallint generated always as identity primary key,
  text       text not null unique,
  sort       smallint not null default 0,
  is_active  boolean not null default true
);

create table public.messages (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches (id) on delete cascade,
  sender_id   uuid not null references public.profiles (id) on delete cascade,
  kind        public.message_kind not null default 'text',
  body        text,
  sticker     text,       -- sticker slug, e.g. 'heart', 'lol', 'coffee'
  starter_id  smallint references public.conversation_starters (id),
  created_at  timestamptz not null default now(),
  read_at     timestamptz,
  check (
    (kind = 'text'    and body is not null and char_length(btrim(body)) between 1 and 1000 and sticker is null)
 or (kind = 'sticker' and body is null and sticker ~ '^[a-z0-9_-]{1,32}$')
 or (kind = 'starter' and body is not null and starter_id is not null and sticker is null)
  )
);
create index messages_match_idx on public.messages (match_id, created_at desc);
create index messages_unread_idx on public.messages (match_id) where read_at is null;

create table public.message_reactions (
  message_id  uuid not null references public.messages (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  sticker     text not null check (sticker ~ '^[a-z0-9_-]{1,32}$'),
  created_at  timestamptz not null default now(),
  primary key (message_id, user_id)
);


-- ---------------------------------------------------------------------
-- 8. Reports, moderation, notices, announcements, settings
-- ---------------------------------------------------------------------
create table public.report_categories (
  id                smallint generated always as identity primary key,
  slug              text not null unique,
  label             text not null,             -- shown to students
  default_severity  public.severity not null default 'low',
  page_on_call      boolean not null default false,  -- push/email the on-call moderator
  sort              smallint not null default 0,
  is_active         boolean not null default true
);

create table public.reports (
  id                 uuid primary key default gen_random_uuid(),
  ref                bigint generated always as identity unique,   -- shown as #R-1042
  reporter_id        uuid references public.profiles (id) on delete set null,
  reported_id        uuid references public.profiles (id) on delete set null,
  category_id        smallint not null references public.report_categories (id),
  source             public.report_source not null,
  match_id           uuid references public.matches (id) on delete set null,
  details            text check (char_length(details) <= 2000),
  include_chat       boolean not null default true,
  also_block         boolean not null default true,
  severity           public.severity not null default 'low',
  status             public.report_status not null default 'open',
  assigned_to        uuid references public.staff (user_id) on delete set null,
  first_response_at  timestamptz,
  resolved_at        timestamptz,
  resolution         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  check (reporter_id is distinct from reported_id)
);
create index reports_queue_idx    on public.reports (status, severity, created_at);
create index reports_reported_idx on public.reports (reported_id, created_at);

-- Frozen at report time so unmatching/deleting can't destroy evidence.
-- This is the ONLY way moderators see chat content.
create table public.report_evidence (
  report_id         uuid primary key references public.reports (id) on delete cascade,
  messages          jsonb not null default '[]',
  reported_profile  jsonb not null default '{}',
  captured_at       timestamptz not null default now()
);

create table public.report_attachments (
  id            uuid primary key default gen_random_uuid(),
  report_id     uuid not null references public.reports (id) on delete cascade,
  storage_path  text not null,   -- 'report-evidence' bucket, {reporter_id}/{uuid}.jpg
  created_at    timestamptz not null default now()
);

-- Append-only audit trail. Written only by staff RPCs; never updated or deleted.
create table public.moderation_actions (
  id                       bigint generated always as identity primary key,
  actor_id                 uuid references public.staff (user_id) on delete set null,
  actor_name               text,
  action                   public.mod_action not null,
  target_user_id           uuid references public.profiles (id) on delete set null,
  report_id                uuid references public.reports (id) on delete set null,
  verification_request_id  uuid references public.verification_requests (id) on delete set null,
  note                     text not null check (char_length(btrim(note)) >= 3),
  ends_at                  timestamptz,
  metadata                 jsonb not null default '{}',
  created_at               timestamptz not null default now()
);
create index moderation_actions_target_idx on public.moderation_actions (target_user_id, created_at desc);
create index moderation_actions_report_idx on public.moderation_actions (report_id);

-- In-app notices for one user: warnings, "your report was actioned", verification results.
create table public.user_notices (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  kind        text not null check (kind in ('warning', 'report_update', 'verification', 'suspension', 'info')),
  title       text not null,
  body        text not null,
  created_at  timestamptz not null default now(),
  read_at     timestamptz
);
create index user_notices_user_idx on public.user_notices (user_id, created_at desc);

-- Campus-wide safety tips. Pushing happens in an Edge Function that
-- picks up rows where scheduled_for <= now() and sent_at is null.
create table public.announcements (
  id             uuid primary key default gen_random_uuid(),
  campus_id      uuid not null references public.campuses (id) on delete cascade,
  title          text not null check (char_length(title) between 3 and 80),
  body           text not null check (char_length(body) between 3 and 400),
  audience       jsonb not null default '{"type": "all"}',
  scheduled_for  timestamptz not null default now(),
  sent_at        timestamptz,
  created_by     uuid references public.staff (user_id) on delete set null,
  created_at     timestamptz not null default now()
);

-- Tunables for the admin "Verification rules" screen.
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.staff (user_id) on delete set null
);


-- ---------------------------------------------------------------------
-- 9. Helper functions
-- ---------------------------------------------------------------------
-- All SECURITY DEFINER functions pin search_path = '' and fully qualify
-- every object, per Supabase's security guidance.

create or replace function public.email_hash(p_email text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(lower(btrim(p_email)), 'UTF8')), 'hex')
$$;

-- Parses '{uuid}/file.ext' safely (no cast errors on odd paths).
create or replace function public.storage_owner(p_name text)
returns uuid language sql immutable set search_path = '' as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(p_name, '/', 1)::uuid
  end
$$;

create or replace function public.campus_for_email(p_email text)
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id
  from public.campuses c, unnest(c.email_domains) as d(domain)
  where c.is_active
    and p_email is not null
    and (lower(split_part(p_email, '@', 2)) = lower(d.domain)
         or lower(split_part(p_email, '@', 2)) like '%.' || lower(d.domain))
  limit 1
$$;

-- Single-campus pilot: students who sign up with a personal email land here.
create or replace function public.default_campus_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.campuses where is_active order by created_at limit 1
$$;

create or replace function public.campus_today(p_campus uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce(
            (select timezone from public.campuses where id = p_campus), 'Africa/Lagos'))::date
$$;

create or replace function public.setting(p_key text, p_default jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.app_settings where key = p_key), p_default)
$$;

create or replace function public.is_staff(p_roles public.staff_role[] default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s
    where s.user_id = auth.uid() and s.is_active
      and (p_roles is null or s.role = any (p_roles))
  )
$$;

-- Verified, onboarded, 18+, not suspended/banned. Required to chat.
create or replace function public.is_in_good_standing(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.profile_private pp on pp.user_id = p.id
    where p.id = p_user
      and p.verification_status = 'verified'
      and p.onboarding_completed_at is not null
      and (p.account_status = 'active'
           or (p.account_status = 'suspended' and p.suspended_until <= now()))
      and pp.birth_date <= (current_date - interval '18 years')
  )
$$;

-- Good standing AND not paused. Required to appear in anyone's feed.
create or replace function public.is_discoverable(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_in_good_standing(p_user)
     and not coalesce((select is_paused from public.profiles where id = p_user), true)
$$;

create or replace function public.is_blocked_or_hidden(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks
                 where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
      or exists (select 1 from public.hidden_profiles
                 where (owner_id = a and hidden_user_id = b) or (owner_id = b and hidden_user_id = a))
$$;

create or replace function public.active_match_id(a uuid, b uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.matches
  where user_a = least(a, b) and user_b = greatest(a, b) and ended_at is null
$$;

-- Caller belongs to this match and it hasn't ended.
create or replace function public.is_match_member(p_match uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.matches m
    where m.id = p_match and m.ended_at is null and auth.uid() in (m.user_a, m.user_b)
  )
$$;

-- Can the caller see this person's profile and photos?
-- Yes if: self, staff, or both in good standing, not blocked/hidden, and the
-- target was suggested to the caller in the last 30 days or they're matched.
create or replace function public.can_view_profile(p_target uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when auth.uid() is null or p_target is null then false
    when p_target = auth.uid() then true
    when public.is_staff() then true
    else public.is_in_good_standing(auth.uid())
     and public.is_in_good_standing(p_target)
     and not public.is_blocked_or_hidden(auth.uid(), p_target)
     and (exists (select 1 from public.daily_suggestions ds
                  where ds.user_id = auth.uid() and ds.suggested_id = p_target
                    and ds.for_date >= current_date - 30)
          or public.active_match_id(auth.uid(), p_target) is not null)
  end
$$;

-- The only shape in which a student sees another student.
-- Applies hall/year visibility. Never exposes birth date, email or hall when hidden.
create or replace function public.profile_card(p_viewer uuid, p_target uuid, p_full boolean default true)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id',    p.id,
    'first_name', p.first_name,
    'age',        extract(year from age(current_date, pp.birth_date))::int,
    'course',     c.name,
    'year_level', case when p.show_year then p.year_level end,
    'hall',       case when p.show_hall then h.name end,
    'intent',     p.intent,
    'verified',   p.verification_status = 'verified',
    'photos', coalesce((
        select jsonb_agg(jsonb_build_object('path', ph.storage_path, 'thumb', ph.thumb_path,
                                            'w', ph.width, 'h', ph.height) order by ph.position)
        from public.profile_photos ph
        where ph.user_id = p.id and ph.status = 'approved' and (p_full or ph.position = 0)
      ), '[]'::jsonb),
    'interests', case when p_full then coalesce((
        select jsonb_agg(jsonb_build_object('slug', t.slug, 'label', t.label, 'shared', mine.interest_id is not null)
                         order by (mine.interest_id is not null) desc, t.sort)
        from public.profile_interests pi
        join public.interest_tags t on t.id = pi.interest_id
        left join public.profile_interests mine on mine.user_id = p_viewer and mine.interest_id = pi.interest_id
        where pi.user_id = p.id
      ), '[]'::jsonb) end,
    'prompts', case when p_full then coalesce((
        select jsonb_agg(jsonb_build_object('question', q.text, 'answer', pr.answer) order by pr.position)
        from public.profile_prompts pr
        join public.prompt_questions q on q.id = pr.question_id
        where pr.user_id = p.id
      ), '[]'::jsonb) end
  )
  from public.profiles p
  join public.profile_private pp on pp.user_id = p.id
  left join public.courses c on c.id = p.course_id
  left join public.halls h on h.id = p.hall_id
  where p.id = p_target
$$;

-- Marks a student verified via their school email.
create or replace function public.apply_school_email_verification(p_user uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_campus uuid := public.campus_for_email(p_email);
begin
  if v_campus is null then
    return;
  end if;

  update public.profile_private set school_email = lower(p_email) where user_id = p_user;

  update public.profiles
     set campus_id = v_campus,
         verification_status = 'verified',
         verification_method = 'school_email',
         verified_at = now()
   where id = p_user
     and verification_status <> 'verified'
     and account_status <> 'banned';

  if found then
    -- close any pending ID upload; it's no longer needed
    update public.verification_requests
       set status = 'approved', reviewed_at = now(),
           reviewer_note = 'Superseded by school email verification'
     where user_id = p_user and status = 'pending';

    insert into public.verification_requests (user_id, method, school_email, status, reviewed_at)
    values (p_user, 'school_email', lower(p_email), 'approved', now());

    -- resolve "hide me from <school email>" entries made before this person joined
    update public.hidden_profiles h
       set hidden_user_id = p_user
     where h.email_hash = public.email_hash(p_email)
       and h.hidden_user_id is null
       and h.owner_id <> p_user
       and not exists (select 1 from public.hidden_profiles x
                       where x.owner_id = h.owner_id and x.hidden_user_id = p_user);
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 10. Triggers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_updated_at        before update on public.profiles        for each row execute function public.set_updated_at();
create trigger profile_private_updated_at before update on public.profile_private for each row execute function public.set_updated_at();
create trigger user_settings_updated_at   before update on public.user_settings   for each row execute function public.set_updated_at();
create trigger profile_prompts_updated_at before update on public.profile_prompts for each row execute function public.set_updated_at();
create trigger decisions_updated_at       before update on public.decisions       for each row execute function public.set_updated_at();
create trigger reports_updated_at         before update on public.reports         for each row execute function public.set_updated_at();

-- New auth user → profile skeleton; confirmed school email → verified.
create or replace function public.handle_auth_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.profiles (id, campus_id)
    values (new.id, coalesce(public.campus_for_email(new.email), public.default_campus_id()))
    on conflict (id) do nothing;
    insert into public.profile_private (user_id) values (new.id) on conflict do nothing;
    insert into public.user_settings (user_id)   values (new.id) on conflict do nothing;

    if new.email is not null then
      if exists (select 1 from public.banned_identities
                 where identity_hash = public.email_hash(new.email)) then
        update public.profiles set account_status = 'banned' where id = new.id;
      end if;

      update public.hidden_profiles h
         set hidden_user_id = new.id
       where h.email_hash = public.email_hash(new.email)
         and h.hidden_user_id is null
         and h.owner_id <> new.id;
    end if;
  end if;

  if new.email is not null and new.email_confirmed_at is not null
     and (tg_op = 'INSERT' or old.email_confirmed_at is null or old.email is distinct from new.email) then
    perform public.apply_school_email_verification(new.id, new.email);
  end if;

  return new;
end;
$$;

create trigger on_auth_user_change
  after insert or update of email, email_confirmed_at on auth.users
  for each row execute function public.handle_auth_user();

-- 18+ gate, and birth date is locked once onboarding is complete.
create or replace function public.guard_profile_private()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.birth_date is not null and new.birth_date > (current_date - interval '18 years') then
    raise exception 'You need to be 18 or older to use this app.' using errcode = 'P0001', hint = 'age_gate';
  end if;

  if tg_op = 'UPDATE'
     and new.birth_date is distinct from old.birth_date
     and old.birth_date is not null
     and auth.uid() = new.user_id
     and exists (select 1 from public.profiles where id = new.user_id and onboarding_completed_at is not null) then
    raise exception 'Birth date can''t be changed after setup. Contact support.' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger profile_private_guard
  before insert or update on public.profile_private
  for each row execute function public.guard_profile_private();

-- Course and hall must belong to the student's campus.
create or replace function public.guard_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.course_id is not null and not exists (
       select 1 from public.courses where id = new.course_id and campus_id = new.campus_id) then
    raise exception 'Course does not belong to your campus' using errcode = 'P0001';
  end if;
  if new.hall_id is not null and not exists (
       select 1 from public.halls where id = new.hall_id and campus_id = new.campus_id) then
    raise exception 'Hall does not belong to your campus' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger profiles_guard
  before insert or update of course_id, hall_id, campus_id on public.profiles
  for each row execute function public.guard_profile();

-- Up to 8 interest stickers.
create or replace function public.limit_profile_interests()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.profile_interests where user_id = new.user_id) >= 8 then
    raise exception 'Pick up to 8 stickers' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger profile_interests_limit
  before insert on public.profile_interests
  for each row execute function public.limit_profile_interests();

-- Keep matches.last_message_at fresh for sorting the matches list.
create or replace function public.touch_match_on_message()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.matches set last_message_at = new.created_at where id = new.match_id;
  return new;
end;
$$;

create trigger messages_touch_match
  after insert on public.messages
  for each row execute function public.touch_match_on_message();

-- Blocking ends any active match between the two people.
create or replace function public.end_match_on_block()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.matches
     set ended_at = now(), ended_by = new.blocker_id, end_reason = 'blocked'
   where user_a = least(new.blocker_id, new.blocked_id)
     and user_b = greatest(new.blocker_id, new.blocked_id)
     and ended_at is null;
  return new;
end;
$$;

create trigger blocks_end_match
  after insert on public.blocks
  for each row execute function public.end_match_on_block();

-- Hiding someone also ends an active match (they shouldn't keep seeing each other).
create or replace function public.end_match_on_hide()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.hidden_user_id is not null then
    update public.matches
       set ended_at = now(), ended_by = new.owner_id, end_reason = 'unmatched'
     where user_a = least(new.owner_id, new.hidden_user_id)
       and user_b = greatest(new.owner_id, new.hidden_user_id)
       and ended_at is null;
  end if;
  return new;
end;
$$;

create trigger hidden_profiles_end_match
  after insert or update of hidden_user_id on public.hidden_profiles
  for each row execute function public.end_match_on_hide();


-- ---------------------------------------------------------------------
-- 11. Row-level security
-- ---------------------------------------------------------------------
-- RLS is on for every table. Tables with no policy for students are
-- reachable only through the RPCs in sections 12–13.

alter table public.campuses               enable row level security;
alter table public.halls                  enable row level security;
alter table public.courses                enable row level security;
alter table public.profiles               enable row level security;
alter table public.profile_private        enable row level security;
alter table public.user_settings          enable row level security;
alter table public.push_tokens            enable row level security;
alter table public.profile_photos         enable row level security;
alter table public.interest_tags          enable row level security;
alter table public.profile_interests      enable row level security;
alter table public.prompt_questions       enable row level security;
alter table public.profile_prompts        enable row level security;
alter table public.hidden_profiles        enable row level security;
alter table public.blocks                 enable row level security;
alter table public.banned_identities      enable row level security;
alter table public.staff                  enable row level security;
alter table public.verification_requests  enable row level security;
alter table public.daily_suggestions      enable row level security;
alter table public.decisions              enable row level security;
alter table public.matches                enable row level security;
alter table public.conversation_starters  enable row level security;
alter table public.messages               enable row level security;
alter table public.message_reactions      enable row level security;
alter table public.report_categories      enable row level security;
alter table public.reports                enable row level security;
alter table public.report_evidence        enable row level security;
alter table public.report_attachments     enable row level security;
alter table public.moderation_actions     enable row level security;
alter table public.user_notices           enable row level security;
alter table public.announcements          enable row level security;
alter table public.app_settings           enable row level security;

-- Catalog tables: readable by any signed-in user, editable by admins / safety leads.
create policy "catalog read" on public.campuses              for select to authenticated using (true);
create policy "catalog read" on public.halls                 for select to authenticated using (true);
create policy "catalog read" on public.courses               for select to authenticated using (true);
create policy "catalog read" on public.interest_tags         for select to authenticated using (true);
create policy "catalog read" on public.prompt_questions      for select to authenticated using (true);
create policy "catalog read" on public.conversation_starters for select to authenticated using (true);
create policy "catalog read" on public.report_categories     for select to authenticated using (true);

create policy "catalog write" on public.campuses for all to authenticated
  using (public.is_staff(array['admin']::public.staff_role[]))
  with check (public.is_staff(array['admin']::public.staff_role[]));
create policy "catalog write" on public.halls for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "catalog write" on public.courses for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "catalog write" on public.interest_tags for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "catalog write" on public.prompt_questions for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "catalog write" on public.conversation_starters for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "catalog write" on public.report_categories for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));

-- Profiles: you read your own row; staff read all. Other students only via profile_card().
create policy "own or staff read" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_staff());
create policy "own update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own or staff read" on public.profile_private for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
create policy "own update" on public.profile_private for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own read"   on public.user_settings for select to authenticated using (user_id = (select auth.uid()));
create policy "own update" on public.user_settings for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own all" on public.push_tokens for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "own or staff read" on public.profile_photos for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
create policy "own insert" on public.profile_photos for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'approved');
create policy "own update" on public.profile_photos for update to authenticated
  using (user_id = (select auth.uid()) and status <> 'rejected')
  with check (user_id = (select auth.uid()) and status = 'approved');
create policy "own delete" on public.profile_photos for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "own all" on public.profile_interests for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "staff read" on public.profile_interests for select to authenticated using (public.is_staff());

create policy "own all" on public.profile_prompts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "staff read" on public.profile_prompts for select to authenticated using (public.is_staff());

-- hidden_profiles, banned_identities, daily_suggestions, decisions: no
-- student policies at all (RPC only). Staff can read blocks for stats.
create policy "staff read" on public.blocks for select to authenticated using (public.is_staff());

create policy "staff read" on public.staff for select to authenticated using (public.is_staff());
create policy "admin manage" on public.staff for all to authenticated
  using (public.is_staff(array['admin']::public.staff_role[]))
  with check (public.is_staff(array['admin']::public.staff_role[]));

-- Students check their own status via get_my_verification() (hides reviewer notes).
create policy "staff read" on public.verification_requests for select to authenticated using (public.is_staff());

create policy "members or staff read" on public.matches for select to authenticated
  using ((select auth.uid()) in (user_a, user_b) or public.is_staff());

-- Messages: only the two people in an active match. Staff have NO policy here:
-- they see chat only as evidence frozen into a report.
create policy "members read" on public.messages for select to authenticated
  using (public.is_match_member(match_id));
create policy "members send" on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and read_at is null
    and public.is_match_member(match_id)
    and public.is_in_good_standing((select auth.uid()))
  );

create policy "members read" on public.message_reactions for select to authenticated
  using (exists (select 1 from public.messages m where m.id = message_id and public.is_match_member(m.match_id)));
create policy "own react" on public.message_reactions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.messages m where m.id = message_id and public.is_match_member(m.match_id)));

create policy "staff read" on public.reports            for select to authenticated using (public.is_staff());
create policy "staff read" on public.report_evidence    for select to authenticated using (public.is_staff());
create policy "staff read" on public.report_attachments for select to authenticated using (public.is_staff());
create policy "reporter attach" on public.report_attachments for insert to authenticated
  with check (
    public.storage_owner(storage_path) = (select auth.uid())
    and exists (select 1 from public.reports r
                where r.id = report_id and r.reporter_id = (select auth.uid())
                  and r.created_at > now() - interval '1 hour')
  );

create policy "staff read" on public.moderation_actions for select to authenticated using (public.is_staff());

create policy "own read"   on public.user_notices for select to authenticated using (user_id = (select auth.uid()));
create policy "own update" on public.user_notices for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy "campus read sent" on public.announcements for select to authenticated
  using (sent_at is not null
         and campus_id = (select campus_id from public.profiles where id = (select auth.uid())));
create policy "staff manage" on public.announcements for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));
create policy "staff read" on public.announcements for select to authenticated using (public.is_staff());

create policy "staff read"   on public.app_settings for select to authenticated using (public.is_staff());
create policy "admin manage" on public.app_settings for all to authenticated
  using (public.is_staff(array['admin']::public.staff_role[]))
  with check (public.is_staff(array['admin']::public.staff_role[]));


-- ---------------------------------------------------------------------
-- 12. App RPCs (mobile)  ·  call with supabase.rpc('name', { ... })
-- ---------------------------------------------------------------------
-- Errors use SQLSTATE P0001 with a human-readable message the app can
-- show (or map to friendlier microcopy). 28000 = not signed in,
-- 42501 = not allowed, P0002 = not found.

-- Onboarding ----------------------------------------------------------

-- Validates the profile and flips onboarding_completed_at.
-- Returns {ok:false, missing:[...]} instead of raising, so the app can
-- route the student back to the right step.
create or replace function public.complete_onboarding()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me       uuid := auth.uid();
  v_p        public.profiles;
  v_birth    date;
  v_missing  text[] := '{}';
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  select * into v_p from public.profiles where id = v_me;
  select birth_date into v_birth from public.profile_private where user_id = v_me;

  if v_p.first_name is null              then v_missing := array_append(v_missing, 'first_name'); end if;
  if v_birth is null                     then v_missing := array_append(v_missing, 'birth_date'); end if;
  if v_p.gender is null                  then v_missing := array_append(v_missing, 'gender'); end if;
  if cardinality(v_p.show_me) = 0        then v_missing := array_append(v_missing, 'show_me'); end if;
  if v_p.intent is null                  then v_missing := array_append(v_missing, 'intent'); end if;
  if v_p.course_id is null               then v_missing := array_append(v_missing, 'course'); end if;
  if v_p.year_level is null              then v_missing := array_append(v_missing, 'year_level'); end if;
  if (select count(*) from public.profile_photos where user_id = v_me and status = 'approved') < 2 then
    v_missing := array_append(v_missing, 'photos');
  end if;
  if (select count(*) from public.profile_prompts where user_id = v_me) < 2 then
    v_missing := array_append(v_missing, 'prompts');
  end if;
  if (select count(*) from public.profile_interests where user_id = v_me) < 1 then
    v_missing := array_append(v_missing, 'interests');
  end if;

  if cardinality(v_missing) > 0 then
    return jsonb_build_object('ok', false, 'missing', to_jsonb(v_missing));
  end if;

  update public.profiles
     set onboarding_completed_at = coalesce(onboarding_completed_at, now())
   where id = v_me;

  return jsonb_build_object('ok', true, 'verification_status', v_p.verification_status);
end;
$$;

-- Student ID route (for students without a school email).
-- Upload the image to student-ids/{uid}/{uuid}.jpg first, then call this.
create or replace function public.submit_id_verification(p_id_image_path text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_me  uuid := auth.uid();
  v_st  public.verification_status;
  v_id  uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if public.storage_owner(p_id_image_path) is distinct from v_me then
    raise exception 'Upload the ID to your own folder' using errcode = '42501';
  end if;

  select verification_status into v_st from public.profiles where id = v_me;
  if v_st = 'verified' then raise exception 'You''re already verified' using errcode = 'P0001'; end if;
  if v_st = 'pending'  then raise exception 'We''re already reviewing your ID' using errcode = 'P0001'; end if;
  if (select account_status from public.profiles where id = v_me) = 'banned' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  insert into public.verification_requests (user_id, method, id_image_path)
  values (v_me, 'student_id', p_id_image_path)
  returning id into v_id;

  update public.profiles
     set verification_status = 'pending', verification_method = 'student_id'
   where id = v_me;

  return v_id;
end;
$$;

-- Status for the pending / verified screens. Never exposes reviewer notes.
create or replace function public.get_my_verification()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status',      p.verification_status,
    'method',      p.verification_method,
    'verified_at', p.verified_at,
    'latest_request', (
      select jsonb_build_object('status', v.status, 'reject_reason', v.reject_reason,
                                'submitted_at', v.created_at, 'reviewed_at', v.reviewed_at)
      from public.verification_requests v
      where v.user_id = p.id
      order by v.created_at desc limit 1),
    'review_target_hours', public.setting('verification_sla_hours', '24'::jsonb)
  )
  from public.profiles p
  where p.id = auth.uid()
$$;

-- Daily matches -------------------------------------------------------

-- Today's undecided suggestions as ready-to-render cards.
-- cards = [] → show "You're all caught up, go touch grass."
create or replace function public.get_daily_feed()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := auth.uid();
  v_today  date;
  v_cards  jsonb;
  v_total  int;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  if not public.is_in_good_standing(v_me) then
    return jsonb_build_object(
      'state', 'not_eligible',
      'verification_status', (select verification_status from public.profiles where id = v_me),
      'cards', '[]'::jsonb);
  end if;

  v_today := public.campus_today((select campus_id from public.profiles where id = v_me));

  select count(*) into v_total
  from public.daily_suggestions where user_id = v_me and for_date = v_today;

  select coalesce(jsonb_agg(jsonb_build_object(
           'suggestion_id', ds.id,
           'rank',          ds.rank,
           'reasons',       ds.reasons,
           'profile',       public.profile_card(v_me, ds.suggested_id, true)
         ) order by ds.rank), '[]'::jsonb)
    into v_cards
  from public.daily_suggestions ds
  where ds.user_id = v_me
    and ds.for_date = v_today
    and ds.decided_at is null
    and public.is_discoverable(ds.suggested_id)
    and not public.is_blocked_or_hidden(v_me, ds.suggested_id);

  update public.daily_suggestions
     set seen_at = now()
   where user_id = v_me and for_date = v_today and seen_at is null;

  return jsonb_build_object(
    'state',     case when jsonb_array_length(v_cards) = 0 then 'caught_up' else 'ready' end,
    'for_date',  v_today,
    'total',     v_total,
    'remaining', jsonb_array_length(v_cards),
    'cards',     v_cards);
end;
$$;

-- "See more" and the match screen. Raises P0002 if you can't see this person.
create or replace function public.get_profile_card(p_target uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.can_view_profile(p_target) then
    raise exception 'Profile not available' using errcode = 'P0002';
  end if;
  return public.profile_card(auth.uid(), p_target, true);
end;
$$;

-- Interested / Pass. Returns {matched, match_id, other} so the app can
-- fire the confetti screen right away.
create or replace function public.record_decision(p_target uuid, p_decision public.decision)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me     uuid := auth.uid();
  v_match  uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do that right now' using errcode = '42501';
  end if;
  if not exists (select 1 from public.daily_suggestions
                 where user_id = v_me and suggested_id = p_target
                   and for_date >= current_date - 7) then
    raise exception 'This person isn''t in your suggestions' using errcode = '42501';
  end if;
  if public.is_blocked_or_hidden(v_me, p_target) then
    raise exception 'Profile not available' using errcode = 'P0002';
  end if;

  insert into public.decisions (actor_id, target_id, decision)
  values (v_me, p_target, p_decision)
  on conflict (actor_id, target_id) do update set decision = excluded.decision;

  update public.daily_suggestions
     set decided_at = now()
   where user_id = v_me and suggested_id = p_target and decided_at is null;

  if p_decision = 'interested'
     and public.is_in_good_standing(p_target)
     and exists (select 1 from public.decisions
                 where actor_id = p_target and target_id = v_me and decision = 'interested') then
    insert into public.matches (user_a, user_b)
    values (least(v_me, p_target), greatest(v_me, p_target))
    on conflict (user_a, user_b) do nothing      -- never resurrect an ended match
    returning id into v_match;
  end if;

  return jsonb_build_object(
    'matched',  v_match is not null,
    'match_id', v_match,
    'other',    case when v_match is not null then public.profile_card(v_me, p_target, false) end);
end;
$$;

-- Matches & chat ------------------------------------------------------

create or replace function public.get_my_matches()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'match_id',        m.id,
           'created_at',      m.created_at,
           'last_message_at', m.last_message_at,
           'is_new',          m.last_message_at is null,
           'other',           public.profile_card(auth.uid(), o.other_id, false),
           'last_message',    lm.msg,
           'unread',          coalesce(ur.n, 0)
         ) order by coalesce(m.last_message_at, m.created_at) desc), '[]'::jsonb)
  from public.matches m
  cross join lateral (select case when m.user_a = auth.uid() then m.user_b else m.user_a end as other_id) o
  left join lateral (
    select jsonb_build_object('kind', x.kind, 'body', x.body, 'sticker', x.sticker,
                              'from_me', x.sender_id = auth.uid(), 'created_at', x.created_at) as msg
    from public.messages x
    where x.match_id = m.id
    order by x.created_at desc
    limit 1
  ) lm on true
  left join lateral (
    select count(*)::int as n
    from public.messages x
    where x.match_id = m.id and x.sender_id <> auth.uid() and x.read_at is null
  ) ur on true
  where auth.uid() in (m.user_a, m.user_b)
    and m.ended_at is null
$$;

create or replace function public.mark_read(p_match uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not public.is_match_member(p_match) then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
  update public.messages
     set read_at = now()
   where match_id = p_match and sender_id <> auth.uid() and read_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.unmatch(p_match uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.matches
     set ended_at = now(), ended_by = auth.uid(), end_reason = 'unmatched'
   where id = p_match and auth.uid() in (user_a, user_b) and ended_at is null;
  if not found then
    raise exception 'Conversation not available' using errcode = 'P0002';
  end if;
end;
$$;

-- Blocks & hides ------------------------------------------------------

create or replace function public.block_user(p_target uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_target = auth.uid() then raise exception 'You can''t block yourself' using errcode = 'P0001'; end if;
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), p_target)
  on conflict do nothing;
end;
$$;

create or replace function public.unblock_user(p_target uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_target;
$$;

create or replace function public.get_blocked_users()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', b.blocked_id, 'first_name', p.first_name, 'blocked_at', b.created_at)
         order by b.created_at desc), '[]'::jsonb)
  from public.blocks b
  join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid()
$$;

-- Always succeeds and never reveals whether that email has an account.
create or replace function public.hide_by_email(p_email text, p_label text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_hash  text := public.email_hash(p_email);
  v_user  uuid;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'That doesn''t look like an email address' using errcode = 'P0001';
  end if;
  if (select count(*) from public.hidden_profiles where owner_id = v_me) >= 50 then
    raise exception 'You can hide up to 50 people' using errcode = 'P0001';
  end if;

  select u.id into v_user from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  if v_user is null then
    select pp.user_id into v_user from public.profile_private pp
    where pp.school_email = lower(btrim(p_email)) limit 1;
  end if;
  if v_user = v_me then v_user := null; end if;

  if v_user is not null and exists (select 1 from public.hidden_profiles
                                    where owner_id = v_me and hidden_user_id = v_user) then
    return;
  end if;

  insert into public.hidden_profiles (owner_id, label, email_hash, hidden_user_id)
  values (v_me, nullif(btrim(p_label), ''), v_hash, v_user);
end;
$$;

-- Hide someone you've seen (from a card, a match or the chat menu).
create or replace function public.hide_user(p_target uuid, p_label text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_target = auth.uid() then raise exception 'You can''t hide yourself' using errcode = 'P0001'; end if;
  insert into public.hidden_profiles (owner_id, label, hidden_user_id)
  values (auth.uid(), nullif(btrim(p_label), ''), p_target)
  on conflict (owner_id, hidden_user_id) where hidden_user_id is not null do nothing;
end;
$$;

create or replace function public.unhide(p_hidden_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.hidden_profiles where id = p_hidden_id and owner_id = auth.uid();
$$;

-- Labels only: never reveals whether an email resolved to a real account.
create or replace function public.get_my_hidden()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', h.id,
           'label', coalesce(h.label,
                             case when h.email_hash is null
                                  then (select first_name from public.profiles where id = h.hidden_user_id) end,
                             'Hidden contact'),
           'created_at', h.created_at)
         order by h.created_at desc), '[]'::jsonb)
  from public.hidden_profiles h
  where h.owner_id = auth.uid()
$$;

-- Reports -------------------------------------------------------------

-- Files a report, freezes the evidence and (by default) blocks the person.
-- You can only report someone you've been shown or matched with.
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
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;
  if p_reported is null or p_reported = v_me then
    raise exception 'Choose who you''re reporting' using errcode = 'P0001';
  end if;

  select * into v_cat from public.report_categories where id = p_category_id and is_active;
  if not found then raise exception 'Choose a reason' using errcode = 'P0001'; end if;

  -- the match (active or ended) between the two of you, if any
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
                              details, include_chat, also_block, severity)
  values (v_me, p_reported, v_cat.id, p_source, v_match,
          nullif(btrim(p_details), ''), p_include_chat, p_also_block, v_cat.default_severity)
  returning id, ref into v_id, v_ref;

  insert into public.report_evidence (report_id, messages, reported_profile)
  values (
    v_id,
    case when p_include_chat and v_match is not null then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id, 'from', case when x.sender_id = v_me then 'reporter' else 'reported' end,
               'kind', x.kind, 'body', x.body, 'sticker', x.sticker, 'at', x.created_at)
             order by x.created_at)
      from (select * from public.messages where match_id = v_match
            order by created_at desc limit 100) x
    ), '[]'::jsonb) else '[]'::jsonb end,
    public.profile_card(v_me, p_reported, true)
  );

  if p_also_block then
    insert into public.blocks (blocker_id, blocked_id) values (v_me, p_reported)
    on conflict do nothing;
  end if;

  -- High-severity categories: an Edge Function (Database Webhook on
  -- reports INSERT) pages the on-call moderator when page_on_call is true.

  return jsonb_build_object('report_id', v_id, 'ref', v_ref, 'blocked', p_also_block);
end;
$$;

create or replace function public.get_my_reports()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'ref', r.ref, 'reason', c.label, 'status', r.status,
           'submitted_at', r.created_at, 'closed_at', r.resolved_at)
         order by r.created_at desc), '[]'::jsonb)
  from public.reports r
  join public.report_categories c on c.id = r.category_id
  where r.reporter_id = auth.uid()
$$;


-- ---------------------------------------------------------------------
-- 13. Staff RPCs (admin dashboard)
-- ---------------------------------------------------------------------
-- Each one checks the caller's staff role, does the change, writes the
-- audit log and (where useful) leaves the student an in-app notice.
--
-- Role matrix (mirrors the Settings screen):
--   verifier     review verifications
--   moderator    + assign, dismiss, warn, suspend, remove photos
--   safety_lead  + ban / unban, announcements, catalog edits
--   admin        + staff & settings

create or replace function public.require_staff(p_roles public.staff_role[] default null)
returns public.staff language plpgsql stable security definer set search_path = '' as $$
declare v_staff public.staff;
begin
  select * into v_staff from public.staff
  where user_id = auth.uid() and is_active and (p_roles is null or role = any (p_roles));
  if not found then
    raise exception 'You don''t have permission to do that' using errcode = '42501';
  end if;
  return v_staff;
end;
$$;

-- Verification queue ---------------------------------------------------

-- p_decision: 'approve' | 'reject' | 'reupload'. Reject needs p_reason.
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
         reviewer_id = v_staff.user_id, reviewer_note = p_note, reviewed_at = now()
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
          coalesce(nullif(btrim(p_note), ''), nullif(btrim(p_reason), ''), p_decision));

  insert into public.user_notices (user_id, kind, title, body)
  values (v_req.user_id, 'verification', v_title, v_body);

  return jsonb_build_object('ok', true, 'status', v_status);
end;
$$;

-- User sanctions -------------------------------------------------------

-- p_action: 'note' | 'warn' | 'suspend' | 'unsuspend' | 'ban' | 'unban'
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
    v_staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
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

-- Reports queue -------------------------------------------------------

create or replace function public.assign_report(p_report uuid, p_staff uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
  v_to    uuid := coalesce(p_staff, v_staff.user_id);
begin
  if not exists (select 1 from public.staff where user_id = v_to and is_active) then
    raise exception 'That moderator doesn''t exist' using errcode = 'P0002';
  end if;

  update public.reports
     set assigned_to = v_to,
         status = case when status = 'open' then 'in_review'::public.report_status else status end,
         first_response_at = coalesce(first_response_at, now())
   where id = p_report and status in ('open', 'in_review');
  if not found then raise exception 'Report is closed or missing' using errcode = 'P0002'; end if;

  insert into public.moderation_actions (actor_id, actor_name, action, report_id, target_user_id, note)
  select v_staff.user_id, v_staff.display_name, 'assign', r.id, r.reported_id,
         'Assigned to ' || (select display_name from public.staff where user_id = v_to)
  from public.reports r where r.id = p_report;
end;
$$;

-- p_action: 'dismiss' | 'warn' | 'suspend' | 'ban'
create or replace function public.moderate_report(
  p_report           uuid,
  p_action           text,
  p_note             text,
  p_days             int     default null,
  p_notify_reporter  boolean default true
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff  public.staff := public.require_staff(array['admin', 'safety_lead', 'moderator']::public.staff_role[]);
  v_rep    public.reports;
begin
  select * into v_rep from public.reports where id = p_report for update;
  if not found or v_rep.status in ('resolved', 'dismissed') then
    raise exception 'Report is closed or missing' using errcode = 'P0002';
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
  update public.profile_photos set status = 'rejected' where id = p_photo returning user_id into v_user;
  if v_user is null then raise exception 'Photo not found' using errcode = 'P0002'; end if;

  insert into public.moderation_actions (actor_id, actor_name, action, target_user_id, note, metadata)
  values (v_staff.user_id, v_staff.display_name, 'photo_removed', v_user, p_note, jsonb_build_object('photo_id', p_photo));

  insert into public.user_notices (user_id, kind, title, body)
  values (v_user, 'info', 'One of your photos was removed',
          'It didn''t meet our photo guidelines. Clear, recent photos of just you work best.');
end;
$$;

-- Dashboard data ------------------------------------------------------

-- 3+ reports from 3+ different people in 30 days.
create view public.repeat_offenders with (security_invoker = true) as
select r.reported_id                                   as user_id,
       count(*)::int                                   as reports_30d,
       count(distinct r.reporter_id)::int              as distinct_reporters,
       max(r.created_at)                               as last_report_at,
       mode() within group (order by r.category_id)    as top_category_id
from public.reports r
where r.created_at > now() - interval '30 days'
  and r.reported_id is not null
group by r.reported_id
having count(distinct r.reporter_id) >= 3;

-- Overview page: KPIs, charts, needs-attention counts.
create or replace function public.admin_overview(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_sla int;
begin
  perform public.require_staff();
  v_sla := (public.setting('verification_sla_hours', '24'::jsonb))::int;

  return jsonb_build_object(
    'verified_users',        (select count(*) from public.profiles where verification_status = 'verified' and account_status <> 'banned'),
    'verified_last_7d',      (select count(*) from public.profiles where verified_at > now() - interval '7 days'),
    'pending_verifications', (select count(*) from public.verification_requests where status = 'pending'),
    'pending_over_sla',      (select count(*) from public.verification_requests
                              where status = 'pending' and created_at < now() - make_interval(hours => v_sla)),
    'reports_24h',           (select count(*) from public.reports where created_at > now() - interval '24 hours'),
    'open_reports',          (select count(*) from public.reports where status in ('open', 'in_review')),
    'high_open',             (select count(*) from public.reports where status in ('open', 'in_review') and severity = 'high'),
    'high_unassigned',       (select count(*) from public.reports where status = 'open' and severity = 'high' and assigned_to is null),
    'oldest_high_unassigned_at', (select min(created_at) from public.reports where status = 'open' and severity = 'high' and assigned_to is null),
    'repeat_offenders',      (select count(*) from public.repeat_offenders),
    'active_chats_7d',       (select count(distinct match_id) from public.messages where created_at > now() - interval '7 days'),
    'matches_per_day',       round((select count(*) from public.matches where created_at > now() - make_interval(days => p_days))::numeric / p_days, 1),
    'signups_series', (
      select jsonb_agg(jsonb_build_object(
               'date', d::date,
               'signups',  (select count(*) from public.profiles p where p.created_at::date = d::date),
               'verified', (select count(*) from public.profiles p where p.verified_at::date = d::date))
             order by d)
      from generate_series(current_date - (p_days - 1), current_date, interval '1 day') d),
    'reports_weekly', (
      select jsonb_agg(jsonb_build_object(
               'week', w::date,
               'high',   (select count(*) from public.reports r where r.severity = 'high'   and r.created_at >= w and r.created_at < w + interval '7 days'),
               'medium', (select count(*) from public.reports r where r.severity = 'medium' and r.created_at >= w and r.created_at < w + interval '7 days'),
               'low',    (select count(*) from public.reports r where r.severity = 'low'    and r.created_at >= w and r.created_at < w + interval '7 days'))
             order by w)
      from generate_series(date_trunc('week', now()) - interval '5 weeks', date_trunc('week', now()), interval '1 week') w)
  );
end;
$$;

-- Safety insights page.
create or replace function public.admin_safety_insights(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_from  timestamptz := now() - make_interval(days => p_days);
  v_prev  timestamptz := now() - make_interval(days => p_days * 2);
begin
  perform public.require_staff();

  return jsonb_build_object(
    'median_first_response_hours', (
      select round((percentile_cont(0.5) within group (
               order by extract(epoch from first_response_at - created_at) / 3600))::numeric, 1)
      from public.reports where created_at > v_from and first_response_at is not null),
    'resolved_within_24h_pct', (
      select round(100.0 * count(*) filter (where resolved_at <= created_at + interval '24 hours')
                   / nullif(count(*), 0), 0)
      from public.reports where created_at > v_from and created_at < now() - interval '24 hours'),
    'reports_per_100_active', (
      select round(100.0 * (select count(*) from public.reports where created_at > v_from)
                   / nullif((select count(*) from public.profiles where last_active_at > v_from), 0), 1)),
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
                            where r.category_id = c.id and r.created_at > v_from) cur
        cross join lateral (select count(*)::int as n from public.reports r
                            where r.category_id = c.id and r.created_at > v_prev and r.created_at <= v_from) prev
      ) t),
    'response_weekly', (
      select jsonb_agg(jsonb_build_object(
               'week', w::date,
               'median_hours', (select round((percentile_cont(0.5) within group (
                                         order by extract(epoch from r.first_response_at - r.created_at) / 3600))::numeric, 1)
                                from public.reports r
                                where r.first_response_at is not null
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
      join public.profiles p on p.id = o.user_id
      left join public.courses c on c.id = p.course_id
      left join public.report_categories rc on rc.id = o.top_category_id)
  );
end;
$$;

-- Users page: search + filters. p_filter: all | has_reports | suspended | banned | unverified | pending
create or replace function public.admin_search_users(
  p_query   text default null,
  p_filter  text default 'all',
  p_limit   int  default 50,
  p_offset  int  default 0
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();

  return (
    select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.joined_at desc), '[]'::jsonb)
    from (
      select p.id as user_id, p.first_name, c.name as course, p.year_level,
             p.verification_status, p.account_status, p.suspended_until,
             (select count(*) from public.reports r where r.reported_id = p.id)::int as reports,
             u.email, pp.school_email, p.created_at as joined_at, p.last_active_at
      from public.profiles p
      join auth.users u on u.id = p.id
      left join public.profile_private pp on pp.user_id = p.id
      left join public.courses c on c.id = p.course_id
      where (p_query is null or btrim(p_query) = ''
             or p.first_name ilike '%' || p_query || '%'
             or u.email ilike '%' || p_query || '%'
             or pp.school_email ilike '%' || p_query || '%'
             or p.id::text = p_query)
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

-- User detail page.
create or replace function public.admin_user_detail(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff();

  return (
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
end;
$$;


-- ---------------------------------------------------------------------
-- 14. Scheduled jobs
-- ---------------------------------------------------------------------

-- Builds today's suggestions for every eligible student who has none yet.
-- Safe to re-run (it skips students who already have today's batch).
--
-- Rules (v1, deliberately simple):
--   hard filters  same campus · both discoverable · gender/show_me match both ways ·
--                 not blocked/hidden · never decided on before · not already matched ·
--                 not suggested in the last 14 days · exposure cap per day
--   score         +3 per shared interest · +4 same intent · +1 same course ·
--                 +2 active in last 3 days · +5 they already said Interested in you
--                 (never shown to the client, it just makes mutual matches likelier)
--   fairness      p_max_exposure caps how often one person is suggested per day,
--                 and users are processed in random order, so popular profiles
--                 don't soak up every slot.
create or replace function public.generate_daily_suggestions(
  p_per_user      int  default null,   -- null → app_settings.daily_suggestions (3)
  p_max_exposure  int  default 8,
  p_campus        uuid default null
)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_campus  record;
  v_user    record;
  v_today   date;
  v_n       int;
  v_total   int := 0;
  v_per     int := coalesce(p_per_user, (public.setting('daily_suggestions', '3'::jsonb))::int);
begin
  create temp table if not exists _exposure (user_id uuid primary key, n int not null) on commit drop;

  for v_campus in
    select id, timezone from public.campuses where is_active and (p_campus is null or id = p_campus)
  loop
    v_today := (now() at time zone v_campus.timezone)::date;

    truncate pg_temp._exposure;
    insert into pg_temp._exposure (user_id, n)
    select suggested_id, count(*) from public.daily_suggestions
    where for_date = v_today group by suggested_id;

    for v_user in
      select p.id, p.gender, p.show_me, p.intent, p.course_id
      from public.profiles p
      where p.campus_id = v_campus.id
        and public.is_discoverable(p.id)
        and not exists (select 1 from public.daily_suggestions d where d.user_id = p.id and d.for_date = v_today)
      order by random()
    loop
      insert into public.daily_suggestions (user_id, suggested_id, for_date, rank, score, reasons)
      select v_user.id, s.id, v_today,
             row_number() over (order by s.score desc, s.tiebreak),
             s.score, s.reasons
      from (
        select c.id, sc.score, sc.reasons, random() as tiebreak
        from public.profiles c
        cross join lateral (
          select count(*)::int as shared
          from public.profile_interests a
          join public.profile_interests b on b.interest_id = a.interest_id
          where a.user_id = v_user.id and b.user_id = c.id
        ) si
        cross join lateral (
          select (si.shared * 3
                  + case when c.intent = v_user.intent then 4 else 0 end
                  + case when c.course_id = v_user.course_id then 1 else 0 end
                  + case when c.last_active_at > now() - interval '3 days' then 2 else 0 end
                  + case when exists (select 1 from public.decisions d
                                      where d.actor_id = c.id and d.target_id = v_user.id
                                        and d.decision = 'interested') then 5 else 0 end
                 )::numeric as score,
                 jsonb_build_object('shared_interests', si.shared,
                                    'same_intent', c.intent = v_user.intent,
                                    'same_course', c.course_id = v_user.course_id) as reasons
        ) sc
        where c.campus_id = v_campus.id
          and c.id <> v_user.id
          and public.is_discoverable(c.id)
          and c.gender = any (v_user.show_me)
          and v_user.gender = any (c.show_me)
          and not public.is_blocked_or_hidden(v_user.id, c.id)
          and not exists (select 1 from public.decisions d where d.actor_id = v_user.id and d.target_id = c.id)
          and not exists (select 1 from public.matches m
                          where m.user_a = least(v_user.id, c.id) and m.user_b = greatest(v_user.id, c.id))
          and not exists (select 1 from public.daily_suggestions ds
                          where ds.user_id = v_user.id and ds.suggested_id = c.id
                            and ds.for_date > v_today - 14)
          and coalesce((select e.n from pg_temp._exposure e where e.user_id = c.id), 0) < p_max_exposure
        order by sc.score desc, tiebreak
        limit v_per
      ) s;

      get diagnostics v_n = row_count;
      v_total := v_total + v_n;

      insert into pg_temp._exposure (user_id, n)
      select suggested_id, 1 from public.daily_suggestions
      where user_id = v_user.id and for_date = v_today
      on conflict (user_id) do update set n = pg_temp._exposure.n + 1;
    end loop;
  end loop;

  return v_total;
end;
$$;

-- "Matches fade after 7 quiet days" — only matches where nobody ever said hi.
create or replace function public.expire_quiet_matches()
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  update public.matches
     set ended_at = now(), end_reason = 'expired'
   where ended_at is null
     and last_message_at is null
     and created_at < now() - make_interval(days => (public.setting('match_expiry_days', '7'::jsonb))::int);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.lift_expired_suspensions()
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  with lifted as (
    update public.profiles
       set account_status = 'active', suspended_until = null
     where account_status = 'suspended' and suspended_until <= now()
    returning id
  )
  insert into public.moderation_actions (actor_name, action, target_user_id, note)
  select 'system', 'unsuspend', id, 'Suspension ended automatically' from lifted;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- NDPA data minimisation: student ID images are deleted N days after a decision.
-- Storage files can't be removed from SQL, so a daily Edge Function (service
-- role) reads this view, deletes each file with the Storage API, then calls
-- mark_id_image_deleted(). Not exposed to students or staff.
create view public.id_images_due_for_deletion with (security_invoker = true) as
select v.id as request_id, v.id_image_path
from public.verification_requests v
where v.id_image_path is not null
  and v.id_image_deleted_at is null
  and v.status <> 'pending'
  and v.reviewed_at < now() - make_interval(days => (public.setting('id_image_retention_days', '7'::jsonb))::int);

create or replace function public.mark_id_image_deleted(p_request uuid)
returns void language sql security definer set search_path = '' as $$
  update public.verification_requests
     set id_image_deleted_at = now(), id_image_path = null
   where id = p_request;
$$;

-- pg_cron (Dashboard → Database → Extensions → pg_cron). Times are UTC;
-- 05:00 UTC = 06:00 in Lagos, so the new batch is waiting at breakfast.
do $outer$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron unavailable here (%). Enable it, then run the cron.schedule calls below.', sqlerrm;
    return;
  end;

  perform cron.schedule('daily-suggestions',        '0 5 * * *',    'select public.generate_daily_suggestions()');
  perform cron.schedule('expire-quiet-matches',     '15 * * * *',   'select public.expire_quiet_matches()');
  perform cron.schedule('lift-expired-suspensions', '*/10 * * * *', 'select public.lift_expired_suspensions()');
end
$outer$;


-- ---------------------------------------------------------------------
-- 15. Storage buckets & policies
-- ---------------------------------------------------------------------
-- All private. The app gets short-lived signed URLs (createSignedUrls in
-- one batch per feed) and the policies below decide who may sign what.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('profile-photos',  'profile-photos',  false, 1048576, array['image/webp', 'image/jpeg']),             -- 1 MB, compress on device
  ('student-ids',     'student-ids',     false, 5242880, array['image/jpeg', 'image/png', 'image/webp']), -- 5 MB
  ('report-evidence', 'report-evidence', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- profile-photos/{user_id}/{uuid}.webp
create policy "profile photos: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-photos' and public.storage_owner(name) = (select auth.uid()));
create policy "profile photos: owner update" on storage.objects for update to authenticated
  using (bucket_id = 'profile-photos' and public.storage_owner(name) = (select auth.uid()));
create policy "profile photos: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-photos' and public.storage_owner(name) = (select auth.uid()));
create policy "profile photos: allowed viewers read" on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and public.can_view_profile(public.storage_owner(name)));

-- student-ids/{user_id}/{uuid}.jpg — owner uploads, only staff can view.
create policy "student ids: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'student-ids' and public.storage_owner(name) = (select auth.uid()));
create policy "student ids: owner or staff read" on storage.objects for select to authenticated
  using (bucket_id = 'student-ids'
         and (public.storage_owner(name) = (select auth.uid()) or public.is_staff()));

-- report-evidence/{reporter_id}/{uuid}.jpg — reporter uploads, staff view.
create policy "report evidence: reporter upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'report-evidence' and public.storage_owner(name) = (select auth.uid()));
create policy "report evidence: staff read" on storage.objects for select to authenticated
  using (bucket_id = 'report-evidence' and public.is_staff());


-- ---------------------------------------------------------------------
-- 16. Realtime & grants
-- ---------------------------------------------------------------------
-- Realtime postgres_changes respects RLS, so each student only receives
-- messages for their own active matches.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages, public.message_reactions, public.matches;
  end if;
end
$$;

-- Students never use the anon role for data.
revoke all on all tables    in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Functions: nothing is callable unless granted below. Also stop future
-- functions from being auto-exposed (remember to grant new RPCs explicitly).
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Column-scoped writes: students can't touch verification, status or timestamps.
revoke insert, update, delete on public.profiles from authenticated;
grant  update (first_name, gender, show_me, course_id, year_level, hall_id,
               show_hall, show_year, intent, is_paused, last_active_at)
  on public.profiles to authenticated;

revoke insert, update, delete on public.profile_private from authenticated;
grant  update (birth_date) on public.profile_private to authenticated;

revoke insert, delete on public.user_settings from authenticated;

revoke insert, update, delete on public.user_notices from authenticated;
grant  update (read_at) on public.user_notices to authenticated;

revoke update, delete on public.messages from authenticated;

-- RPC-only tables.
revoke all on public.hidden_profiles, public.banned_identities,
              public.daily_suggestions, public.decisions
  from authenticated;
revoke insert, update, delete on public.blocks, public.matches, public.reports,
                                 public.report_evidence, public.verification_requests
  from authenticated;
revoke all on public.id_images_due_for_deletion from authenticated;

-- The audit log is append-only for everyone except the database owner.
revoke insert, update, delete, truncate on public.moderation_actions from authenticated;
revoke update, delete, truncate on public.moderation_actions from service_role;

-- Helpers used inside RLS / storage policies.
grant execute on function
  public.is_staff(public.staff_role[]),
  public.is_match_member(uuid),
  public.can_view_profile(uuid),
  public.storage_owner(text),
  public.is_in_good_standing(uuid)
to authenticated;

-- Mobile app RPCs.
grant execute on function
  public.complete_onboarding(),
  public.submit_id_verification(text),
  public.get_my_verification(),
  public.get_daily_feed(),
  public.get_profile_card(uuid),
  public.record_decision(uuid, public.decision),
  public.get_my_matches(),
  public.mark_read(uuid),
  public.unmatch(uuid),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.get_blocked_users(),
  public.hide_by_email(text, text),
  public.hide_user(uuid, text),
  public.unhide(uuid),
  public.get_my_hidden(),
  public.submit_report(uuid, smallint, public.report_source, uuid, text, boolean, boolean),
  public.get_my_reports()
to authenticated;

-- Admin RPCs (each checks the caller's staff role itself).
grant execute on function
  public.review_verification(uuid, text, text, text),
  public.moderate_user(uuid, text, text, int, uuid),
  public.assign_report(uuid, uuid),
  public.moderate_report(uuid, text, text, int, boolean),
  public.remove_photo(uuid, text),
  public.admin_overview(int),
  public.admin_safety_insights(int),
  public.admin_search_users(text, text, int, int),
  public.admin_user_detail(uuid)
to authenticated;

-- Jobs / Edge Functions run as service_role.
grant execute on function
  public.generate_daily_suggestions(int, int, uuid),
  public.expire_quiet_matches(),
  public.lift_expired_suspensions(),
  public.mark_id_image_deleted(uuid)
to service_role;
grant select on public.id_images_due_for_deletion to service_role;
