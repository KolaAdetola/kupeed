-- =====================================================================
-- "Your vibe": an optional short questionnaire that nudges matching.
--
--   * vibe_questions / vibe_options: the questions and their choices. Admins edit them (Admin -> Vibe questions) through
--     the admin_* functions below, each written to moderation_actions. Students read the active ones.
--   * profile_answers: one answer per question per student. Only the owner can read or change their raw answers (RLS);
--     nobody else, staff included, has a read path. They're deleted with the account.
--   * "What are you looking for right now?" is the existing intent (profiles.intent): the app shows it as the last question
--     and saves it there, so it isn't duplicated here. Same intent already scores +4.
--   * Matching: suggestion_score() adds +2 for each question both people answered the same way, at most +8. Everything
--     else is unchanged.
--   * A feed card can show ONE answer you both picked (reasons.shared_answer: {question, answer}), worked out when the feed
--     is read, so it always reflects current answers. Never the full list, never on any other screen.
--   * take_vibe_nudge(): the one gentle reminder, for someone who has no answers, after their first batch. Shown once, ever.
-- Needs: 20261205000000_interest_tags_admin.sql
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Questions, options, answers
-- ---------------------------------------------------------------------
create table if not exists public.vibe_questions (
  id          smallint generated always as identity primary key,
  prompt      text not null check (char_length(btrim(prompt)) between 3 and 80),
  sort_order  smallint not null default 0,
  status      text not null default 'active' check (status in ('active', 'archived')),
  created_at  timestamptz not null default now()
);

create table if not exists public.vibe_options (
  id           smallint generated always as identity primary key,
  question_id  smallint not null references public.vibe_questions (id) on delete cascade,
  label        text not null check (char_length(btrim(label)) between 1 and 48),
  sort_order   smallint not null default 0,
  status       text not null default 'active' check (status in ('active', 'archived')),
  unique (question_id, id)
);

create table if not exists public.profile_answers (
  user_id      uuid not null references public.profiles (id) on delete cascade,
  question_id  smallint not null,
  answer_id    smallint not null,
  answered_at  timestamptz not null default now(),
  primary key (user_id, question_id),
  -- the answer must be one of THIS question's options
  foreign key (question_id, answer_id) references public.vibe_options (question_id, id) on delete cascade
);
create index if not exists profile_answers_match_idx on public.profile_answers (question_id, answer_id);

alter table public.vibe_questions  enable row level security;
alter table public.vibe_options    enable row level security;
alter table public.profile_answers enable row level security;

drop policy if exists "read active" on public.vibe_questions;
create policy "read active" on public.vibe_questions for select to authenticated
  using (status = 'active' or public.is_staff());
drop policy if exists "read active" on public.vibe_options;
create policy "read active" on public.vibe_options for select to authenticated
  using (status = 'active' or public.is_staff());
revoke insert, update, delete, truncate on public.vibe_questions, public.vibe_options from anon, authenticated;

-- Owner only, for everything. No staff policy on purpose.
drop policy if exists "own answers" on public.profile_answers;
create policy "own answers" on public.profile_answers for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.vibe_options o
                            join public.vibe_questions q on q.id = o.question_id
                           where o.id = answer_id and o.question_id = profile_answers.question_id
                             and o.status = 'active' and q.status = 'active'));
revoke truncate, references, trigger on public.profile_answers from anon, authenticated;

-- The first set. Admins can change the wording, add options and archive any of it.
do $$
declare q smallint;
begin
  if exists (select 1 from public.vibe_questions) then return; end if;

  insert into public.vibe_questions (prompt, sort_order) values ('Ideal first hangout?', 10) returning id into q;
  insert into public.vibe_options (question_id, label, sort_order) values
    (q, 'Suya and a walk around campus', 10), (q, 'Coffee and a long chat', 20), (q, 'Movie night', 30),
    (q, 'Trying a new food spot', 40), (q, 'A study date, with snacks', 50);

  insert into public.vibe_questions (prompt, sort_order) values ('Your weekend vibe?', 20) returning id into q;
  insert into public.vibe_options (question_id, label, sort_order) values
    (q, 'Owambe ready', 10), (q, 'Out with the squad', 20), (q, 'Chilling indoors', 30),
    (q, 'Church, then rest', 40), (q, 'Catching up on sleep', 50);

  insert into public.vibe_questions (prompt, sort_order) values ('How do you text?', 30) returning id into q;
  insert into public.vibe_options (question_id, label, sort_order) values
    (q, 'Constantly, all day', 10), (q, 'Now and then', 20), (q, 'Voice notes all the way', 30), (q, 'Slow but thoughtful', 40);

  insert into public.vibe_questions (prompt, sort_order) values ('Your love language?', 40) returning id into q;
  insert into public.vibe_options (question_id, label, sort_order) values
    (q, 'Kind words', 10), (q, 'Quality time', 20), (q, 'Thoughtful gifts', 30), (q, 'Acts of service', 40), (q, 'Hugs', 50);

  insert into public.vibe_questions (prompt, sort_order) values ('How social are you?', 50) returning id into q;
  insert into public.vibe_options (question_id, label, sort_order) values
    (q, 'Life of the party', 10), (q, 'Small circle, big love', 20), (q, 'Depends on the day', 30), (q, 'Introvert, but warm', 40);

  insert into public.vibe_questions (prompt, sort_order) values ('What do you value most in a partner?', 60) returning id into q;
  insert into public.vibe_options (question_id, label, sort_order) values
    (q, 'Honesty', 10), (q, 'A good sense of humour', 20), (q, 'Ambition', 30), (q, 'Kindness', 40), (q, 'Loyalty', 50);
end $$;

-- ---------------------------------------------------------------------
-- 2. Matching: +2 per shared answer, at most +8 (everything else exactly as before)
-- ---------------------------------------------------------------------
-- Internal: how many active questions two people answered the same way.
create or replace function public.shared_answer_count(p_a uuid, p_b uuid)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int
    from public.profile_answers a
    join public.profile_answers b on b.question_id = a.question_id and b.answer_id = a.answer_id
    join public.vibe_questions q on q.id = a.question_id and q.status = 'active'
    join public.vibe_options o on o.id = a.answer_id and o.status = 'active'
   where a.user_id = p_a and b.user_id = p_b
$$;
revoke execute on function public.shared_answer_count(uuid, uuid) from public, anon, authenticated;

create or replace function public.suggestion_score(p_viewer uuid, p_cand uuid)
returns table (score numeric, reasons jsonb) language sql stable security definer set search_path = '' as $$
  select (least(si.shared, 5) * 4
          + case when c.intent = v.intent then 4 else 0 end
          + case when c.course_id = v.course_id then 1 else 0 end
          + case when c.last_active_at > now() - interval '3 days' then 2 else 0 end
          + least(public.shared_answer_count(v.id, c.id) * 2, 8)
          + case when exists (select 1 from public.decisions d
                              where d.actor_id = c.id and d.target_id = v.id
                                and d.decision = 'interested') then 5 else 0 end
         )::numeric,
         jsonb_build_object('shared_interests', si.shared,
                            'same_intent',      c.intent = v.intent,
                            'same_course',      c.course_id = v.course_id)
  from public.profiles v
  join public.profiles c on c.id = p_cand
  cross join lateral (
    select count(*)::int as shared
    from public.profile_interests a
    join public.profile_interests b on b.interest_id = a.interest_id
    where a.user_id = v.id and b.user_id = c.id
  ) si
  where v.id = p_viewer
$$;
revoke execute on function public.suggestion_score(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. The feed card: at most ONE answer you both picked
-- ---------------------------------------------------------------------
create or replace function public.shared_vibe_answer(p_viewer uuid, p_cand uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('question', q.prompt, 'answer', o.label)
    from public.profile_answers a
    join public.profile_answers b on b.question_id = a.question_id and b.answer_id = a.answer_id
    join public.vibe_questions q on q.id = a.question_id and q.status = 'active'
    join public.vibe_options o on o.id = a.answer_id and o.status = 'active'
   where a.user_id = p_viewer and b.user_id = p_cand
   order by q.sort_order, q.id
   limit 1
$$;
revoke execute on function public.shared_vibe_answer(uuid, uuid) from public, anon, authenticated;

create or replace function public.feed_cards(p_user uuid, p_today date)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'suggestion_id', ds.id,
           'rank',          ds.rank,
           'reasons',       case when sv.answer is null then coalesce(ds.reasons, '{}'::jsonb)
                                 else coalesce(ds.reasons, '{}'::jsonb) || jsonb_build_object('shared_answer', sv.answer) end,
           'profile',       public.profile_card(p_user, ds.suggested_id, true)
         ) order by ds.rank), '[]'::jsonb)
    from public.daily_suggestions ds
    cross join lateral (select public.shared_vibe_answer(p_user, ds.suggested_id) as answer) sv
   where ds.user_id = p_user
     and ds.for_date = p_today
     and ds.decided_at is null
     and public.is_opposite_gender(p_user, ds.suggested_id)
     and public.is_discoverable(ds.suggested_id)
     and not public.is_blocked_or_hidden(p_user, ds.suggested_id)
$$;
revoke execute on function public.feed_cards(uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. The one reminder
-- ---------------------------------------------------------------------
alter table public.user_settings add column if not exists vibe_nudge_shown_at timestamptz;

-- True (and recorded, so it never comes back) only for someone with no answers who has had at least one batch with
-- someone in it and has never been reminded. Returns how many questions there are, for the wording.
create or replace function public.take_vibe_nudge()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me uuid := auth.uid();
        v_show boolean;
begin
  if v_me is null then return jsonb_build_object('show', false); end if;
  v_show := not exists (select 1 from public.profile_answers where user_id = v_me)
        and exists (select 1 from public.suggestion_batches where user_id = v_me and picks > 0)
        and exists (select 1 from public.vibe_questions where status = 'active');
  if v_show then
    update public.user_settings set vibe_nudge_shown_at = now() where user_id = v_me and vibe_nudge_shown_at is null;
    v_show := found;
  end if;
  return jsonb_build_object('show', v_show, 'questions', (select count(*) from public.vibe_questions where status = 'active'));
end;
$$;
revoke execute on function public.take_vibe_nudge() from public, anon;
grant  execute on function public.take_vibe_nudge() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Admin: edit questions and options (admins only, audited)
-- ---------------------------------------------------------------------
create or replace function public.admin_vibe_questions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_staff(array['admin']::public.staff_role[]);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', q.id, 'prompt', q.prompt, 'status', q.status, 'sort_order', q.sort_order,
             'answered', (select count(*) from public.profile_answers a where a.question_id = q.id),
             'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label, 'status', o.status, 'sort_order', o.sort_order)
                                                   order by o.sort_order, o.id)
                                    from public.vibe_options o where o.question_id = q.id), '[]'::jsonb))
           order by q.sort_order, q.id)
      from public.vibe_questions q), '[]'::jsonb);
end;
$$;

-- Add (p_id null) or reword a question.
create or replace function public.admin_save_vibe_question(p_id smallint, p_prompt text)
returns smallint language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
        v_text text := btrim(coalesce(p_prompt, ''));
        v_old text;
        v_id smallint;
begin
  if char_length(v_text) not between 3 and 80 then
    raise exception 'A question is 3 to 80 characters' using errcode = 'P0001', hint = 'length';
  end if;
  if p_id is null then
    insert into public.vibe_questions (prompt, sort_order)
    values (v_text, coalesce((select max(sort_order) from public.vibe_questions), 0) + 10) returning id into v_id;
    perform public.interest_tags_audit(v_staff, 'Added vibe question: ' || v_text, jsonb_build_object('area', 'vibe', 'op', 'add_question', 'id', v_id));
  else
    select prompt into v_old from public.vibe_questions where id = p_id for update;
    if not found then raise exception 'That question no longer exists' using errcode = 'P0002'; end if;
    update public.vibe_questions set prompt = v_text where id = p_id;
    v_id := p_id;
    perform public.interest_tags_audit(v_staff, 'Changed vibe question: ' || v_text,
      jsonb_build_object('area', 'vibe', 'op', 'edit_question', 'id', p_id, 'before', v_old, 'after', v_text));
  end if;
  return v_id;
end;
$$;

-- Add (p_id null) or reword an option of a question.
create or replace function public.admin_save_vibe_option(p_id smallint, p_question smallint, p_label text)
returns smallint language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
        v_text text := btrim(coalesce(p_label, ''));
        v_old text;
        v_id smallint;
begin
  if char_length(v_text) not between 1 and 48 then
    raise exception 'An answer is 1 to 48 characters' using errcode = 'P0001', hint = 'length';
  end if;
  if p_id is null then
    if not exists (select 1 from public.vibe_questions where id = p_question) then
      raise exception 'That question no longer exists' using errcode = 'P0002';
    end if;
    insert into public.vibe_options (question_id, label, sort_order)
    values (p_question, v_text, coalesce((select max(sort_order) from public.vibe_options where question_id = p_question), 0) + 10)
    returning id into v_id;
    perform public.interest_tags_audit(v_staff, 'Added vibe answer: ' || v_text,
      jsonb_build_object('area', 'vibe', 'op', 'add_option', 'id', v_id, 'question_id', p_question));
  else
    select label into v_old from public.vibe_options where id = p_id for update;
    if not found then raise exception 'That answer no longer exists' using errcode = 'P0002'; end if;
    update public.vibe_options set label = v_text where id = p_id;
    v_id := p_id;
    perform public.interest_tags_audit(v_staff, 'Changed vibe answer: ' || v_text,
      jsonb_build_object('area', 'vibe', 'op', 'edit_option', 'id', p_id, 'before', v_old, 'after', v_text));
  end if;
  return v_id;
end;
$$;

-- Archive or restore a question or an option. Archived ones leave the questionnaire and stop counting in matching; nobody's
-- answers are deleted, so restoring brings them back.
create or replace function public.admin_set_vibe_status(p_kind text, p_id smallint, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
        v_text text;
begin
  if p_status not in ('active', 'archived') or p_kind not in ('question', 'option') then
    raise exception 'Unknown change' using errcode = 'P0001';
  end if;
  if p_kind = 'question' then
    update public.vibe_questions set status = p_status where id = p_id returning prompt into v_text;
  else
    update public.vibe_options set status = p_status where id = p_id returning label into v_text;
  end if;
  if v_text is null then raise exception 'That no longer exists' using errcode = 'P0002'; end if;
  perform public.interest_tags_audit(v_staff,
    case when p_status = 'archived' then 'Archived vibe ' else 'Restored vibe ' end || p_kind || ': ' || v_text,
    jsonb_build_object('area', 'vibe', 'op', p_status, 'kind', p_kind, 'id', p_id));
end;
$$;

-- Order of questions (p_question null) or of one question's options.
create or replace function public.admin_reorder_vibe(p_question smallint, p_ids smallint[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_staff public.staff := public.require_staff(array['admin']::public.staff_role[]);
begin
  if p_ids is null or (select count(distinct i) from unnest(p_ids) i) <> cardinality(p_ids) then
    raise exception 'Send each one once' using errcode = 'P0001';
  end if;
  if p_question is null then
    if cardinality(p_ids) <> (select count(*) from public.vibe_questions)
       or exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.vibe_questions q where q.id = i)) then
      raise exception 'Send every question once' using errcode = 'P0001';
    end if;
    update public.vibe_questions q set sort_order = (o.n * 10)::smallint from unnest(p_ids) with ordinality o(id, n) where q.id = o.id;
  else
    if cardinality(p_ids) <> (select count(*) from public.vibe_options where question_id = p_question)
       or exists (select 1 from unnest(p_ids) i where not exists (select 1 from public.vibe_options x where x.id = i and x.question_id = p_question)) then
      raise exception 'Send every answer of that question once' using errcode = 'P0001';
    end if;
    update public.vibe_options x set sort_order = (o.n * 10)::smallint from unnest(p_ids) with ordinality o(id, n) where x.id = o.id;
  end if;
  perform public.interest_tags_audit(v_staff, 'Reordered vibe ' || case when p_question is null then 'questions' else 'answers' end,
    jsonb_build_object('area', 'vibe', 'op', 'reorder', 'question_id', p_question, 'order', to_jsonb(p_ids)));
end;
$$;

revoke execute on function public.admin_vibe_questions(), public.admin_save_vibe_question(smallint, text),
  public.admin_save_vibe_option(smallint, smallint, text), public.admin_set_vibe_status(text, smallint, text),
  public.admin_reorder_vibe(smallint, smallint[]) from public, anon;
grant execute on function public.admin_vibe_questions(), public.admin_save_vibe_question(smallint, text),
  public.admin_save_vibe_option(smallint, smallint, text), public.admin_set_vibe_status(text, smallint, text),
  public.admin_reorder_vibe(smallint, smallint[]) to authenticated;
