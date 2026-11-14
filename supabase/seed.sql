-- =====================================================================
-- Kupeed · Seed data
-- Run after the initial migration (`supabase db reset` runs it locally).
-- =====================================================================

-- Campus --------------------------------------------------------------
-- The school email domain(s) that count as verified. Nile's is below; change it if you add another campus.
insert into public.campuses (slug, name, short_name, city, status, email_domains, timezone)
values ('nile', 'Nile University of Nigeria', 'Nile', 'Abuja', 'live', array['nileuniversity.edu.ng'], 'Africa/Lagos')
on conflict (slug) do nothing;

-- Halls: add the real halls of residence in the Supabase table editor (public.halls) or with an insert like the one below.
-- No placeholder names are seeded, so nothing like "[Hall 1]" can ever reach students. Hall is optional and hidden by default.
--   insert into public.halls (campus_id, name) select id, 'Hall name' from public.campuses where slug = 'nile';
insert into public.halls (campus_id, name)
select c.id, h.name
from public.campuses c,
     (values ('Off-campus')) as h(name)
where c.slug = 'nile'
on conflict do nothing;

insert into public.courses (campus_id, name)
select c.id, x.name
from public.campuses c,
     (values
       ('Chemical Engineering'),
       ('Civil Engineering'),
       ('Computer Engineering'),
       ('Electrical and Electronics Engineering'),
       ('Information and Communication Engineering'),
       ('Mechanical Engineering'),
       ('Mechatronics Engineering'),
       ('Petroleum and Gas Engineering'),
       ('Accounting'),
       ('Architecture'),
       ('Banking and Finance'),
       ('Biochemistry'),
       ('Biology'),
       ('Biotechnology'),
       ('Broadcasting'),
       ('Building'),
       ('Business Administration'),
       ('Computer Science'),
       ('Criminology and Security Studies'),
       ('Cyber Security'),
       ('Data Science'),
       ('Economics'),
       ('Entrepreneurship'),
       ('Estate Management'),
       ('Film and Multimedia Studies'),
       ('Human Anatomy'),
       ('Human Physiology'),
       ('Industrial Chemistry'),
       ('Information Systems'),
       ('Information Technology'),
       ('Logistics and Supply Chain Management'),
       ('Marketing'),
       ('Mass Communication'),
       ('Medical Laboratory Science'),
       ('Microbiology'),
       ('Nursing Sciences'),
       ('Peace Studies and Conflict Resolution'),
       ('Petroleum Economics and Policy Studies'),
       ('Political Science and International Relations'),
       ('Psychology'),
       ('Public Administration'),
       ('Public Health'),
       ('Quantity Surveying'),
       ('Science Laboratory Technology'),
       ('Sociology'),
       ('Software Engineering'),
       ('Surveying and Geoinformatics'),
       ('Urban and Regional Planning'),
       ('Law'),
       ('Medicine and Surgery')
     ) as x(name)
where c.slug = 'nile'
on conflict (campus_id, name) do nothing;

update public.courses c
set faculty = x.faculty
from (values
       ('Medical and Health Sciences', 'Medicine and Surgery'),
       ('Medical and Health Sciences', 'Human Anatomy'),
       ('Medical and Health Sciences', 'Human Physiology'),
       ('Medical and Health Sciences', 'Public Health'),
       ('Medical and Health Sciences', 'Nursing Sciences'),
       ('Medical and Health Sciences', 'Medical Laboratory Science'),
       ('Arts and Social Sciences', 'Economics'),
       ('Arts and Social Sciences', 'Political Science and International Relations'),
       ('Arts and Social Sciences', 'Sociology'),
       ('Arts and Social Sciences', 'Criminology and Security Studies'),
       ('Arts and Social Sciences', 'Psychology'),
       ('Arts and Social Sciences', 'Peace Studies and Conflict Resolution'),
       ('Arts and Social Sciences', 'Mass Communication'),
       ('Engineering', 'Civil Engineering'),
       ('Engineering', 'Computer Engineering'),
       ('Engineering', 'Electrical and Electronics Engineering'),
       ('Engineering', 'Mechanical Engineering'),
       ('Engineering', 'Chemical Engineering'),
       ('Engineering', 'Petroleum and Gas Engineering'),
       ('Engineering', 'Mechatronics Engineering'),
       ('Engineering', 'Information and Communication Engineering'),
       ('Environmental Sciences', 'Architecture'),
       ('Environmental Sciences', 'Estate Management'),
       ('Environmental Sciences', 'Urban and Regional Planning'),
       ('Environmental Sciences', 'Building'),
       ('Environmental Sciences', 'Quantity Surveying'),
       ('Management Sciences', 'Accounting'),
       ('Management Sciences', 'Banking and Finance'),
       ('Management Sciences', 'Business Administration'),
       ('Management Sciences', 'Public Administration'),
       ('Management Sciences', 'Marketing'),
       ('Management Sciences', 'Entrepreneurship'),
       ('Science', 'Biology'),
       ('Science', 'Biotechnology'),
       ('Science', 'Biochemistry'),
       ('Science', 'Microbiology'),
       ('Science', 'Industrial Chemistry'),
       ('Computing Studies', 'Computer Science'),
       ('Computing Studies', 'Software Engineering'),
       ('Computing Studies', 'Cyber Security'),
       ('Computing Studies', 'Information Technology'),
       ('Computing Studies', 'Data Science'),
       ('Law', 'Law')
     ) as x(faculty, name), public.campuses k
where k.slug = 'nile' and c.campus_id = k.id and c.name = x.name;

-- Interest stickers ---------------------------------------------------
insert into public.interest_tags (slug, label, category, sort) values
  ('afrobeats',         'Afrobeats',          'music',     10),
  ('amapiano',          'Amapiano',           'music',     11),
  ('gospel',            'Gospel music',       'music',     12),
  ('choir',             'Choir',              'music',     13),
  ('football',          'Football',           'sport',     20),
  ('basketball',        'Basketball',         'sport',     21),
  ('gym',               'Gym rat',            'sport',     22),
  ('jollof-debates',    'Jollof debates',     'food',      30),
  ('small-chops',       'Small chops',        'food',      31),
  ('cooking',           'Cooking',            'food',      32),
  ('late-night-coding', 'Late-night coding',  'study',     40),
  ('startups',          'Startups',           'study',     41),
  ('debate-club',       'Debate club',        'study',     42),
  ('reading',           'Reading',            'study',     43),
  ('photography',       'Photography',        'creative',  50),
  ('fashion',           'Fashion',            'creative',  51),
  ('art',               'Art & design',       'creative',  52),
  ('anime',             'Anime',              'fun',       60),
  ('gaming',            'Gaming',             'fun',       61),
  ('nollywood',         'Nollywood',          'fun',       62),
  ('movies',            'Movie nights',       'fun',       63),
  ('volunteering',      'Volunteering',       'community', 70),
  ('faith',             'Faith',              'community', 71)
on conflict (slug) do nothing;

-- Campus prompts ------------------------------------------------------
insert into public.prompt_questions (text, sort) values
  ('My favourite study spot is…',              10),
  ('Cafeteria order that never fails…',        20),
  ('The way to win me over is…',               30),
  ('My most controversial campus opinion…',    40),
  ('Exam season survival kit…',                50),
  ('A perfect Saturday on campus looks like…', 60),
  ('The course I''d drop if I could…',          70),
  ('You''ll find me at every…',                 80)
on conflict (text) do nothing;

-- Conversation starters -----------------------------------------------
insert into public.conversation_starters (text, sort) values
  ('Which lecturer would win a dance-off?',            10),
  ('Exam season survival snack, go.',                  20),
  ('Best small chops spot on campus?',                 30),
  ('Library or hostel for studying? Defend your answer.', 40),
  ('What''s the most underrated spot on campus?',      50),
  ('Jollof: party or home-made?',                      60)
on conflict (text) do nothing;

-- Report categories ---------------------------------------------------
insert into public.report_categories (slug, label, default_severity, page_on_call, sort) values
  ('harassment',     'Harassment or threats',               'high',   true,  10),
  ('underage',       'Might be under 18',                   'high',   true,  20),
  ('fake_profile',   'Fake profile or not a student',       'medium', false, 30),
  ('pressure',       'Pressuring me to meet or share info', 'medium', false, 40),
  ('hate',           'Hate speech or discrimination',       'medium', false, 50),
  ('inappropriate',  'Inappropriate photos or messages',    'low',    false, 60),
  ('other',          'Something else',                      'low',    false, 70)
on conflict (slug) do nothing;

-- Settings (admin → Settings → Verification rules) ---------------------
insert into public.app_settings (key, value) values
  ('verification_sla_hours',  '24'),
  ('id_image_retention_days', '7'),
  ('match_expiry_days',       '7'),
  ('daily_suggestions',       '3'),
  ('min_age',                 '18'),   -- fixed: a database trigger refuses to change it
  ('max_age',                 '35'),
  ('require_id_verification', 'false'),
  ('allowed_year_levels',     '["300L","400L","500L","PG"]'),
  ('year_advance_date',       '"2027-09-01"'),
  ('require_id_for_restricted_levels', 'false')
on conflict (key) do nothing;
