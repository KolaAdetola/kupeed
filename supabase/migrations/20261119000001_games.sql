-- In-chat games, part 2 of 2 (run 20261119000000_game_message_kinds.sql first, and everything before it).
--
-- Games: This or That, Two Truths and a Lie, Tic-tac-toe. Both people must say yes before a game starts, and
-- either can quit any time. Nothing here has stakes, scores kept over time, or a "loser".
--
-- Secrets: what a player has answered or written but not yet revealed lives in game_secrets, which has no
-- policy at all. game_sessions only holds what BOTH people may already see, so reading it (or hearing about
-- it on Realtime) can never leak the other person's hidden answers.
-- Every game posts chat messages (an invite card and a result), so a game is reportable like any message.

-- 1. Questions for This or That ------------------------------------------------------------------------
create table public.this_or_that_questions (
  id         smallint generated always as identity primary key,
  question   text not null check (char_length(btrim(question)) between 3 and 80),
  option_a   text not null check (char_length(btrim(option_a)) between 1 and 30),
  option_b   text not null check (char_length(btrim(option_b)) between 1 and 30),
  icon       text not null default 'sparkle'
             check (icon in ('book', 'moon', 'sun', 'music', 'food', 'home', 'coffee', 'shirt', 'game', 'sparkle', 'phone', 'film')),
  is_active  boolean not null default true
);
alter table public.this_or_that_questions enable row level security;
revoke all on public.this_or_that_questions from anon, authenticated;
-- No policy: students never read the table. start of a game picks 5 through a function. Staff can edit it in the
-- Supabase table editor.

insert into public.this_or_that_questions (question, option_a, option_b, icon) values
  ('Jollof: party or home-made?', 'Party', 'Home-made', 'food'),
  ('Library or hostel?', 'Library', 'Hostel', 'book'),
  ('8am or 6pm lecture?', '8am', '6pm', 'moon'),
  ('Afrobeats or Amapiano?', 'Afrobeats', 'Amapiano', 'music'),
  ('Small chops or suya?', 'Small chops', 'Suya', 'food'),
  ('Cafeteria or cook in the hostel?', 'Cafeteria', 'Cook', 'food'),
  ('Early bird or night owl?', 'Early bird', 'Night owl', 'sun'),
  ('Group study or solo study?', 'Group', 'Solo', 'book'),
  ('Exam in the morning or afternoon?', 'Morning', 'Afternoon', 'sun'),
  ('Pounded yam or eba?', 'Pounded yam', 'Eba', 'food'),
  ('Moi moi or akara?', 'Moi moi', 'Akara', 'food'),
  ('Shawarma or burger?', 'Shawarma', 'Burger', 'food'),
  ('Football or basketball?', 'Football', 'Basketball', 'game'),
  ('Movie night or game night?', 'Movie', 'Game', 'film'),
  ('Stay in or go out on a Friday?', 'Stay in', 'Go out', 'home'),
  ('Calls or texts?', 'Calls', 'Texts', 'phone'),
  ('Voice notes or typing?', 'Voice notes', 'Typing', 'phone'),
  ('Sunrise or sunset?', 'Sunrise', 'Sunset', 'sun'),
  ('Harmattan or rainy season?', 'Harmattan', 'Rainy', 'sparkle'),
  ('Beach or mountain?', 'Beach', 'Mountain', 'sun'),
  ('Road trip or flight?', 'Road trip', 'Flight', 'sparkle'),
  ('Coffee or tea?', 'Coffee', 'Tea', 'coffee'),
  ('Sweet or savoury?', 'Sweet', 'Savoury', 'food'),
  ('Netflix or YouTube?', 'Netflix', 'YouTube', 'film'),
  ('Nollywood or Hollywood?', 'Nollywood', 'Hollywood', 'film'),
  ('Dance floor or chill corner?', 'Dance floor', 'Chill corner', 'music'),
  ('Plan everything or go with the flow?', 'Plan it', 'Go with it', 'sparkle'),
  ('Reply fast or take your time?', 'Fast', 'Take time', 'phone'),
  ('Notes on paper or on your phone?', 'Paper', 'Phone', 'book'),
  ('Front row or back row?', 'Front row', 'Back row', 'book'),
  ('Assignments early or at the deadline?', 'Early', 'Deadline', 'book'),
  ('Sneakers or slides?', 'Sneakers', 'Slides', 'shirt'),
  ('Spicy or mild?', 'Spicy', 'Mild', 'food'),
  ('Chin chin or plantain chips?', 'Chin chin', 'Plantain chips', 'food'),
  ('Sleep in or early workout?', 'Sleep in', 'Workout', 'moon'),
  ('Big party or small gathering?', 'Big party', 'Small gathering', 'music'),
  ('Pineapple on pizza?', 'Yes', 'No', 'food'),
  ('Rice and stew or beans?', 'Rice and stew', 'Beans', 'food'),
  ('Karaoke or quiz night?', 'Karaoke', 'Quiz night', 'music'),
  ('Rooftop view or garden bench?', 'Rooftop', 'Garden', 'sun');

-- 2. Game sessions and secrets ------------------------------------------------------------------------
create table public.game_sessions (
  id            uuid primary key default gen_random_uuid(),
  match_id      uuid not null references public.matches (id) on delete cascade,
  game_type     text not null check (game_type in ('this_or_that', 'two_truths', 'tic_tac_toe')),
  status        text not null default 'invited'
                check (status in ('invited', 'active', 'finished', 'declined', 'quit', 'expired')),
  invited_by    uuid not null references public.profiles (id) on delete cascade,
  state         jsonb not null default '{}'::jsonb,   -- only what both people may see
  turn_user_id  uuid references public.profiles (id) on delete set null,  -- null for simultaneous games
  winner_id     uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz
);
-- One open game of each type per chat.
create unique index game_sessions_one_open on public.game_sessions (match_id, game_type)
  where status in ('invited', 'active');
create index game_sessions_match_idx on public.game_sessions (match_id, created_at desc);

create table public.game_secrets (
  session_id  uuid not null references public.game_sessions (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  data        jsonb not null default '{}'::jsonb,
  primary key (session_id, user_id)
);

alter table public.game_sessions enable row level security;
alter table public.game_secrets enable row level security;
revoke all on public.game_sessions, public.game_secrets from anon, authenticated;
grant select on public.game_sessions to authenticated;

-- Only the two people in an active match read a session. Nobody writes it directly.
create policy "members read games" on public.game_sessions for select to authenticated
  using (public.is_match_member(match_id));
-- game_secrets: no policy, so only the functions below can touch it.

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.game_sessions;
  end if;
exception when duplicate_object then null;
end $$;

-- 3. Chat: game cards are messages -----------------------------------------------------------------------
alter table public.messages add column game_session_id uuid references public.game_sessions (id) on delete cascade;

alter table public.messages drop constraint messages_content_check;
alter table public.messages add constraint messages_content_check check (
     (kind = 'text'    and body is not null and char_length(btrim(body)) between 1 and 1000 and sticker is null)
  or (kind = 'sticker' and body is null and sticker ~ '^[a-z0-9_-]{1,32}$')
  or (kind = 'starter' and body is not null and starter_id is not null and sticker is null)
  or (kind = 'meetup'  and body is null and sticker is null and starter_id is null and plan_id is not null)
  or (kind in ('game_invite', 'game_result') and body is not null and char_length(btrim(body)) between 1 and 1000
      and sticker is null and starter_id is null and game_session_id is not null)
);
alter table public.messages add constraint messages_game_only check (game_session_id is null or kind in ('game_invite', 'game_result'));

-- A student can't post a game card by hand: only the game functions do, for a real session.
drop policy "members send" on public.messages;
create policy "members send" on public.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and kind not in ('meetup', 'game_invite', 'game_result')
    and read_at is null
    and public.is_match_member(match_id)
    and public.is_in_good_standing((select auth.uid()))
  );

-- 4. Helpers ---------------------------------------------------------------------------------------------

create or replace function public.game_post(p_match uuid, p_sender uuid, p_kind public.message_kind, p_body text, p_session uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.messages (match_id, sender_id, kind, body, game_session_id)
  values (p_match, p_sender, p_kind, p_body, p_session)
$$;
revoke execute on function public.game_post(uuid, uuid, public.message_kind, text, uuid) from public, anon, authenticated;

create or replace function public.game_title(p_type text)
returns text language sql immutable set search_path = '' as $$
  select case p_type when 'this_or_that' then 'This or That'
                     when 'two_truths'   then 'Two Truths and a Lie'
                     else 'Tic-tac-toe' end
$$;
revoke execute on function public.game_title(text) from public, anon, authenticated;

-- What one of the two players sees: the public state, plus their OWN hidden bits. Never the other person's.
create or replace function public.game_payload(p_s public.game_sessions, p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_sec  jsonb;
  v_mine jsonb := '{}'::jsonb;
begin
  select g.data into v_sec from public.game_secrets g where g.session_id = p_s.id and g.user_id = p_user;
  if p_s.game_type = 'this_or_that' then
    v_mine := jsonb_build_object('answers', coalesce(v_sec -> 'answers', '[]'::jsonb));
  elsif p_s.game_type = 'two_truths' and v_sec is not null and (p_s.state ->> 'writer') = p_user::text then
    v_mine := jsonb_build_object('lie', v_sec -> 'lie');
  end if;
  return jsonb_build_object(
    'id', p_s.id, 'match_id', p_s.match_id, 'game_type', p_s.game_type, 'status', p_s.status,
    'invited_by', p_s.invited_by, 'turn_user_id', p_s.turn_user_id, 'winner_id', p_s.winner_id,
    'created_at', p_s.created_at, 'updated_at', p_s.updated_at, 'finished_at', p_s.finished_at,
    'state', p_s.state, 'mine', v_mine
  );
end;
$$;
revoke execute on function public.game_payload(public.game_sessions, uuid) from public, anon, authenticated;

-- 5. Functions -------------------------------------------------------------------------------------------

create or replace function public.invite_game(p_match uuid, p_type text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_s  public.game_sessions;
  v_state jsonb;
begin
  if v_me is null then raise exception 'Please sign in again' using errcode = '28000'; end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do this right now' using errcode = '42501';
  end if;
  if not public.is_match_member(p_match) then
    raise exception 'This conversation has ended' using errcode = 'P0002';
  end if;
  if p_type not in ('this_or_that', 'two_truths', 'tic_tac_toe') then
    raise exception 'That game isn''t available' using errcode = 'P0001', hint = 'bad_game';
  end if;

  begin
    insert into public.game_sessions (match_id, game_type, invited_by)
    values (p_match, p_type, v_me) returning * into v_s;
  exception when unique_violation then
    raise exception 'There''s already a game of this in the chat' using errcode = 'P0001', hint = 'game_open';
  end;

  perform public.game_post(p_match, v_me, 'game_invite',
    'Invited you to play ' || public.game_title(p_type), v_s.id);
  return public.game_payload(v_s, v_me);
end;
$$;

create or replace function public.respond_game(p_session uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_s  public.game_sessions;
  v_m  public.matches;
  v_other uuid;
  v_questions jsonb;
begin
  select * into v_s from public.game_sessions where id = p_session for update;
  if not found or not public.is_match_member(v_s.match_id) then
    raise exception 'This game isn''t available' using errcode = 'P0002';
  end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do this right now' using errcode = '42501';
  end if;
  if v_s.invited_by = v_me then
    raise exception 'The other person answers this invite' using errcode = 'P0001', hint = 'game_closed';
  end if;
  if v_s.status <> 'invited' or v_s.created_at < now() - interval '24 hours' then
    raise exception 'This invite is no longer open' using errcode = 'P0001', hint = 'game_closed';
  end if;

  if not p_accept then
    update public.game_sessions set status = 'declined', updated_at = now(), finished_at = now() where id = p_session
    returning * into v_s;
    return public.game_payload(v_s, v_me);
  end if;

  if v_s.game_type = 'tic_tac_toe' then
    update public.game_sessions set status = 'active', updated_at = now(), turn_user_id = v_s.invited_by,
      state = jsonb_build_object(
        'board', jsonb_build_array(null, null, null, null, null, null, null, null, null),
        'marks', jsonb_build_object(v_s.invited_by::text, 'x', v_me::text, 'o'))
    where id = p_session returning * into v_s;
  elsif v_s.game_type = 'this_or_that' then
    select jsonb_agg(jsonb_build_object('id', q.id, 'question', q.question, 'a', q.option_a, 'b', q.option_b, 'icon', q.icon))
      into v_questions
      from (select * from public.this_or_that_questions where is_active order by random() limit 5) q;
    if v_questions is null or jsonb_array_length(v_questions) < 5 then
      raise exception 'This game isn''t ready yet' using errcode = 'P0001', hint = 'game_unavailable';
    end if;
    update public.game_sessions set status = 'active', updated_at = now(),
      state = jsonb_build_object('questions', v_questions,
                                 'counts', jsonb_build_object(v_s.invited_by::text, 0, v_me::text, 0))
    where id = p_session returning * into v_s;
  else
    update public.game_sessions set status = 'active', updated_at = now(), turn_user_id = v_s.invited_by,
      state = jsonb_build_object('phase', 'writing', 'writer', v_s.invited_by, 'round', 1,
                                 'writers_done', jsonb_build_array(v_s.invited_by))
    where id = p_session returning * into v_s;
  end if;
  return public.game_payload(v_s, v_me);
end;
$$;

create or replace function public.make_move(p_session uuid, p_move jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me    uuid := auth.uid();
  v_s     public.game_sessions;
  v_m     public.matches;
  v_other uuid;
  v_name  text;
  v_board jsonb;
  v_mark  text;
  v_cell  int;
  v_lines int[] := array[0,1,2, 3,4,5, 6,7,8, 0,3,6, 1,4,7, 2,5,8, 0,4,8, 2,4,6];
  v_i     int;
  v_won   boolean := false;
  v_q     int;
  v_c     int;
  v_mine  jsonb;
  v_theirs jsonb;
  v_n     int;
  v_matches int;
  v_type  text;
  v_stmts jsonb;
  v_lie   int;
  v_idx   int;
  v_writer uuid;
  v_done  jsonb;
begin
  select * into v_s from public.game_sessions where id = p_session for update;
  if not found or not public.is_match_member(v_s.match_id) then
    raise exception 'This game isn''t available' using errcode = 'P0002';
  end if;
  if not public.is_in_good_standing(v_me) then
    raise exception 'Your account can''t do this right now' using errcode = '42501';
  end if;
  if v_s.status <> 'active' then
    raise exception 'This game has ended' using errcode = 'P0001', hint = 'game_closed';
  end if;
  select * into v_m from public.matches where id = v_s.match_id;
  v_other := case when v_m.user_a = v_me then v_m.user_b else v_m.user_a end;
  select first_name into v_name from public.profiles where id = v_me;

  -- ---- Tic-tac-toe -------------------------------------------------------------------------------
  if v_s.game_type = 'tic_tac_toe' then
    if v_s.turn_user_id is distinct from v_me then
      raise exception 'It''s not your turn' using errcode = 'P0001', hint = 'not_your_turn';
    end if;
    if (p_move ->> 'cell') is null or (p_move ->> 'cell') !~ '^[0-8]$' then
      raise exception 'Pick a square on the board' using errcode = 'P0001', hint = 'bad_move';
    end if;
    v_cell := (p_move ->> 'cell')::int;
    v_board := v_s.state -> 'board';
    if (v_board -> v_cell) <> 'null'::jsonb then
      raise exception 'That square is taken' using errcode = 'P0001', hint = 'bad_move';
    end if;
    v_mark := v_s.state -> 'marks' ->> v_me::text;
    v_board := jsonb_set(v_board, array[v_cell::text], to_jsonb(v_mark));
    for v_i in 0..7 loop
      if (v_board ->> v_lines[v_i * 3 + 1]) = v_mark and (v_board ->> v_lines[v_i * 3 + 2]) = v_mark
         and (v_board ->> v_lines[v_i * 3 + 3]) = v_mark then
        v_won := true;
      end if;
    end loop;

    if v_won then
      update public.game_sessions set status = 'finished', winner_id = v_me, turn_user_id = null,
        state = jsonb_set(v_s.state, '{board}', v_board), updated_at = now(), finished_at = now()
      where id = p_session returning * into v_s;
      perform public.game_post(v_s.match_id, v_me, 'game_result', 'Tic-tac-toe finished: ' || v_name || ' won this round', v_s.id);
    elsif not exists (select 1 from jsonb_array_elements(v_board) e where e = 'null'::jsonb) then
      update public.game_sessions set status = 'finished', turn_user_id = null,
        state = jsonb_set(v_s.state, '{board}', v_board), updated_at = now(), finished_at = now()
      where id = p_session returning * into v_s;
      perform public.game_post(v_s.match_id, v_me, 'game_result', 'Tic-tac-toe finished: a draw', v_s.id);
    else
      update public.game_sessions set turn_user_id = v_other,
        state = jsonb_set(v_s.state, '{board}', v_board), updated_at = now()
      where id = p_session returning * into v_s;
    end if;

  -- ---- This or That ------------------------------------------------------------------------------
  elsif v_s.game_type = 'this_or_that' then
    if (p_move ->> 'q') is null or (p_move ->> 'q') !~ '^[0-4]$' or (p_move ->> 'choice') is null or (p_move ->> 'choice') !~ '^[01]$' then
      raise exception 'Pick one of the two' using errcode = 'P0001', hint = 'bad_move';
    end if;
    v_q := (p_move ->> 'q')::int;
    v_c := (p_move ->> 'choice')::int;
    select coalesce(g.data -> 'answers', '[]'::jsonb) into v_mine
      from (select 1) x left join public.game_secrets g on g.session_id = p_session and g.user_id = v_me;
    v_n := jsonb_array_length(v_mine);
    if v_q <> v_n then
      raise exception 'Answer the questions in order' using errcode = 'P0001', hint = 'bad_move';
    end if;
    v_mine := v_mine || to_jsonb(v_c);
    insert into public.game_secrets (session_id, user_id, data)
    values (p_session, v_me, jsonb_build_object('answers', v_mine))
    on conflict (session_id, user_id) do update set data = excluded.data;

    update public.game_sessions
       set state = jsonb_set(v_s.state, '{counts}', (v_s.state -> 'counts') || jsonb_build_object(v_me::text, v_n + 1)),
           updated_at = now()
     where id = p_session returning * into v_s;

    if (v_s.state -> 'counts' ->> v_me::text)::int = 5 and (v_s.state -> 'counts' ->> v_other::text)::int = 5 then
      select g.data -> 'answers' into v_theirs from public.game_secrets g where g.session_id = p_session and g.user_id = v_other;
      select count(*) into v_matches from generate_series(0, 4) i where (v_mine -> i) = (v_theirs -> i);
      update public.game_sessions set status = 'finished', finished_at = now(), updated_at = now(),
        state = v_s.state || jsonb_build_object('reveal', jsonb_build_object(
                  'answers', jsonb_build_object(v_me::text, v_mine, v_other::text, v_theirs),
                  'matches', v_matches))
      where id = p_session returning * into v_s;
      perform public.game_post(v_s.match_id, v_me, 'game_result',
        'This or That finished: ' || v_matches || ' out of 5 match', v_s.id);
    end if;

  -- ---- Two Truths and a Lie ----------------------------------------------------------------------
  else
    v_type := p_move ->> 'type';
    v_writer := (v_s.state ->> 'writer')::uuid;

    if v_type = 'write' then
      if v_writer <> v_me or v_s.state ->> 'phase' <> 'writing' then
        raise exception 'It''s not your turn' using errcode = 'P0001', hint = 'not_your_turn';
      end if;
      v_stmts := p_move -> 'statements';
      if jsonb_typeof(v_stmts) <> 'array' or jsonb_array_length(v_stmts) <> 3
         or (p_move ->> 'lie') is null or (p_move ->> 'lie') !~ '^[0-2]$' then
        raise exception 'Write three statements and mark the lie' using errcode = 'P0001', hint = 'bad_move';
      end if;
      select jsonb_agg(btrim(e)) into v_stmts from jsonb_array_elements_text(v_stmts) e;
      if exists (select 1 from jsonb_array_elements_text(v_stmts) e where char_length(e) not between 1 and 120) then
        raise exception 'Each statement can be up to 120 characters' using errcode = 'P0001', hint = 'bad_move';
      end if;
      v_lie := (p_move ->> 'lie')::int;
      insert into public.game_secrets (session_id, user_id, data)
      values (p_session, v_me, jsonb_build_object('lie', v_lie))
      on conflict (session_id, user_id) do update set data = excluded.data;
      update public.game_sessions set turn_user_id = v_other, updated_at = now(),
        state = v_s.state || jsonb_build_object('phase', 'guessing', 'statements', v_stmts, 'guess', null, 'lie', null)
      where id = p_session returning * into v_s;
      -- The statements (never the lie) go in the chat so they can be reported like any message.
      perform public.game_post(v_s.match_id, v_me, 'game_result',
        'Two Truths and a Lie, from ' || v_name || ': 1) ' || (v_stmts ->> 0) || ' 2) ' || (v_stmts ->> 1) || ' 3) ' || (v_stmts ->> 2),
        v_s.id);

    elsif v_type = 'guess' then
      if v_writer = v_me or v_s.state ->> 'phase' <> 'guessing' then
        raise exception 'It''s not your turn' using errcode = 'P0001', hint = 'not_your_turn';
      end if;
      if (p_move ->> 'index') is null or (p_move ->> 'index') !~ '^[0-2]$' then
        raise exception 'Pick one of the three' using errcode = 'P0001', hint = 'bad_move';
      end if;
      v_idx := (p_move ->> 'index')::int;
      select (g.data ->> 'lie')::int into v_lie from public.game_secrets g where g.session_id = p_session and g.user_id = v_writer;
      v_done := v_s.state -> 'writers_done';
      update public.game_sessions set turn_user_id = null, updated_at = now(),
        state = v_s.state || jsonb_build_object('phase', 'revealed', 'guess', v_idx, 'lie', v_lie)
      where id = p_session returning * into v_s;
      if jsonb_array_length(v_done) >= 2 then
        update public.game_sessions set status = 'finished', finished_at = now() where id = p_session returning * into v_s;
      end if;
      perform public.game_post(v_s.match_id, v_me, 'game_result',
        'Two Truths and a Lie: the lie was "' || (v_s.state -> 'statements' ->> v_lie) || '". '
        || v_name || case when v_idx = v_lie then ' guessed it.' else ' guessed statement ' || (v_idx + 1) || '.' end,
        v_s.id);

    elsif v_type = 'swap' then
      if v_s.state ->> 'phase' <> 'revealed' then
        raise exception 'Wait for the reveal first' using errcode = 'P0001', hint = 'bad_move';
      end if;
      v_done := v_s.state -> 'writers_done';
      if v_done @> to_jsonb(v_other::text) then
        raise exception 'You''ve both had a turn' using errcode = 'P0001', hint = 'bad_move';
      end if;
      update public.game_sessions set turn_user_id = v_other, updated_at = now(),
        state = jsonb_build_object('phase', 'writing', 'writer', v_other, 'round', (v_s.state ->> 'round')::int + 1,
                                   'writers_done', v_done || to_jsonb(v_other::text))
      where id = p_session returning * into v_s;
    else
      raise exception 'That isn''t a move in this game' using errcode = 'P0001', hint = 'bad_move';
    end if;
  end if;

  return public.game_payload(v_s, v_me);
end;
$$;

create or replace function public.quit_game(p_session uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_s  public.game_sessions;
begin
  select * into v_s from public.game_sessions where id = p_session for update;
  if not found or not exists (
       select 1 from public.matches m where m.id = v_s.match_id and v_me in (m.user_a, m.user_b)) then
    raise exception 'This game isn''t available' using errcode = 'P0002';
  end if;
  if v_s.status in ('invited', 'active') then
    update public.game_sessions set status = 'quit', turn_user_id = null, updated_at = now(), finished_at = now()
    where id = p_session returning * into v_s;
  end if;
  return public.game_payload(v_s, v_me);
end;
$$;

create or replace function public.get_game(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.game_payload(s, auth.uid())
  from public.game_sessions s
  where s.id = p_session and public.is_match_member(s.match_id)
$$;

create or replace function public.get_match_games(p_match uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.game_payload(s, auth.uid()) order by s.created_at), '[]'::jsonb)
  from (select * from public.game_sessions where match_id = p_match and public.is_match_member(p_match)
        order by created_at desc limit 30) s
$$;

-- 6. Expiry --------------------------------------------------------------------------------------------------
-- Invites older than 24 hours, and games with no move for 7 days, close so they don't block a new game.
create or replace function public.expire_games()
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  update public.game_sessions set status = 'expired', turn_user_id = null, updated_at = now(), finished_at = now()
   where (status = 'invited' and created_at < now() - interval '24 hours')
      or (status = 'active' and updated_at < now() - interval '7 days');
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.expire_games() from public, anon, authenticated;

-- When a match ends (unmatch, block, expiry), its open games close too.
create or replace function public.expire_games_on_match_end()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.game_sessions set status = 'expired', turn_user_id = null, updated_at = now(), finished_at = now()
   where match_id = new.id and status in ('invited', 'active');
  return null;
end;
$$;
revoke execute on function public.expire_games_on_match_end() from public, anon, authenticated;

create trigger matches_expire_games after update of ended_at on public.matches
  for each row when (old.ended_at is null and new.ended_at is not null)
  execute function public.expire_games_on_match_end();

do $outer$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron unavailable here (%). Enable it, then schedule expire_games() hourly.', sqlerrm;
    return;
  end;
  perform cron.schedule('expire-games', '20 * * * *', 'select public.expire_games()');
end
$outer$;

revoke execute on function
  public.invite_game(uuid, text), public.respond_game(uuid, boolean), public.make_move(uuid, jsonb),
  public.quit_game(uuid), public.get_game(uuid), public.get_match_games(uuid)
from public, anon, authenticated;
grant execute on function
  public.invite_game(uuid, text), public.respond_game(uuid, boolean), public.make_move(uuid, jsonb),
  public.quit_game(uuid), public.get_game(uuid), public.get_match_games(uuid)
to authenticated;
