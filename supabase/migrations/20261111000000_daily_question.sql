-- =====================================================================
-- Campus question of the day.
--
--   daily_questions   one question per campus per day, with 2 to 4 options. Staff write them
--                     (Table Editor, or the admin policies below); students never read the table,
--                     they call get_daily_question().
--   question_answers  one answer per student per question. NO client access at all (not even to
--                     read your own row): answers are only ever turned into percentages by the
--                     RPCs below.
--
-- Privacy rules this keeps:
--   • Results are percentages only, never counts and never who answered what.
--   • They are hidden until at least 20 students have answered, so a handful of people can't be
--     picked out, and until the viewer has answered themselves (answer first, then see).
--   • An answer is final. Changing it would let someone probe how the numbers move.
--   • The question must be today's, for the student's own campus.
-- =====================================================================

create table public.daily_questions (
  id         uuid primary key default gen_random_uuid(),
  campus_id  uuid not null references public.campuses (id) on delete cascade,
  for_date   date not null,
  question   text not null check (length(btrim(question)) between 5 and 140),
  options    text[] not null check (cardinality(options) between 2 and 4),
  created_at timestamptz not null default now(),
  unique (campus_id, for_date)
);

create table public.question_answers (
  question_id uuid not null references public.daily_questions (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  option      smallint not null check (option >= 0),
  answered_at timestamptz not null default now(),
  primary key (question_id, user_id)
);

create index question_answers_question_idx on public.question_answers (question_id);

alter table public.daily_questions  enable row level security;
alter table public.question_answers enable row level security;

-- Staff manage the questions (same roles that manage halls and courses). Students get no policy: RPC only.
create policy "staff manage questions" on public.daily_questions for all to authenticated
  using (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]))
  with check (public.is_staff(array['admin', 'safety_lead']::public.staff_role[]));

revoke all on public.daily_questions, public.question_answers from anon, authenticated;
grant select, insert, update, delete on public.daily_questions to authenticated; -- RLS limits this to staff

-- Results below this many answers are never shown.
insert into public.app_settings (key, value) values ('question_min_answers', '20') on conflict (key) do nothing;


-- ---------------------------------------------------------------------
-- What the student sees: today's question, whether they answered, and (only then) the results
-- ---------------------------------------------------------------------
create or replace function public.daily_question_payload(p_user uuid, p_question public.daily_questions)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mine    smallint;
  v_total   int;
  v_min     int := (public.setting('question_min_answers', '20'::jsonb))::int;
  v_results jsonb := null;
begin
  select a.option into v_mine from public.question_answers a
   where a.question_id = p_question.id and a.user_id = p_user;

  select count(*) into v_total from public.question_answers where question_id = p_question.id;

  if v_mine is not null and v_total >= v_min then
    select jsonb_agg(round(100.0 * coalesce(c.n, 0) / v_total)::int order by o.i)
      into v_results
      from generate_series(0, cardinality(p_question.options) - 1) as o(i)
      left join (select option, count(*) n from public.question_answers
                  where question_id = p_question.id group by option) c on c.option = o.i;
  end if;

  return jsonb_build_object(
    'id',        p_question.id,
    'question',  p_question.question,
    'options',   to_jsonb(p_question.options),
    'my_option', v_mine,
    'results',   v_results   -- null until the viewer has answered AND enough people have
  );
end;
$$;

revoke execute on function public.daily_question_payload(uuid, public.daily_questions) from public, anon, authenticated;


create or replace function public.get_daily_question()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_q   public.daily_questions;
begin
  if v_uid is null then raise exception 'Please sign in again' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_uid) then return null; end if;

  select q.* into v_q
    from public.daily_questions q
    join public.profiles p on p.campus_id = q.campus_id and p.id = v_uid
   where q.for_date = public.campus_today(p.campus_id);

  if v_q.id is null then return null; end if;
  return public.daily_question_payload(v_uid, v_q);
end;
$$;

create or replace function public.answer_daily_question(p_question uuid, p_option int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_q   public.daily_questions;
begin
  if v_uid is null then raise exception 'Please sign in again' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_uid) then
    raise exception 'Finish verifying and setting up your profile first' using errcode = '42501';
  end if;

  select q.* into v_q
    from public.daily_questions q
    join public.profiles p on p.campus_id = q.campus_id and p.id = v_uid
   where q.id = p_question and q.for_date = public.campus_today(p.campus_id);
  if v_q.id is null then
    raise exception 'That question is no longer open' using errcode = 'P0002';
  end if;

  if p_option is null or p_option < 0 or p_option >= cardinality(v_q.options) then
    raise exception 'Pick one of the options' using errcode = 'P0001';
  end if;

  -- Final: a second answer is ignored, so the results can't be probed by flipping.
  insert into public.question_answers (question_id, user_id, option)
  values (v_q.id, v_uid, p_option)
  on conflict (question_id, user_id) do nothing;

  return public.daily_question_payload(v_uid, v_q);
end;
$$;

revoke execute on function public.get_daily_question()              from public, anon;
revoke execute on function public.answer_daily_question(uuid, int)  from public, anon;
grant  execute on function public.get_daily_question()              to authenticated;
grant  execute on function public.answer_daily_question(uuid, int)  to authenticated;


-- ---------------------------------------------------------------------
-- Two weeks of questions to start with (edit or add more in the Table Editor).
-- Light and safe: no politics, religion, sex or anything a student could feel judged for.
-- ---------------------------------------------------------------------
insert into public.daily_questions (campus_id, for_date, question, options)
select c.id, public.campus_today(c.id) + q.d, q.question, q.options
from public.campuses c,
     (values
       (0,  'Ideal Saturday?',                          array['Sleep till noon', 'Football match', 'Hanging with friends', 'Library, please']),
       (1,  'Jollof or fried rice?',                    array['Jollof', 'Fried rice']),
       (2,  'How early are you for an 8am class?',      array['Early bird', 'Just in time', 'Late but present', 'Not today']),
       (3,  'Best late-night snack?',                   array['Indomie', 'Suya', 'Small chops', 'Just water']),
       (4,  'Where do you study best?',                 array['Library', 'My room', 'Cafeteria', 'Anywhere with Wi-Fi']),
       (5,  'Group project role?',                      array['The leader', 'The ideas person', 'The finisher', 'The one who vanishes']),
       (6,  'Perfect first meetup?',                    array['Coffee or zobo', 'A walk on campus', 'Food', 'A game or an event']),
       (7,  'Music while you work?',                    array['Afrobeats', 'Amapiano', 'Gospel', 'Silence']),
       (8,  'Exam week mood?',                          array['Calm and prepared', 'Powered by caffeine', 'Praying', 'It’s fine']),
       (9,  'Texting style?',                           array['Instant replies', 'Replies by evening', 'Voice notes only', 'Reply in 3 business days']),
       (10, 'Best way to spend a free afternoon?',      array['Nap', 'Sports', 'Movie', 'Side project']),
       (11, 'Dream campus event?',                      array['Concert', 'Talent show', 'Game night', 'Food festival']),
       (12, 'How do you take your tea?',                array['Milk and sugar', 'Plain', 'I prefer coffee', 'None of the above']),
       (13, 'Weekend plans are…',                       array['Planned', 'Last-minute', 'Whatever happens', 'Staying in'])
     ) as q(d, question, options)
where c.is_active
on conflict (campus_id, for_date) do nothing;
