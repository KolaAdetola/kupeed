-- In-chat games, part 1 of 2: two new kinds of chat message (a game card and a game result).
-- Run this file on its own FIRST, then 20261119000001_games.sql. Postgres doesn't let a new enum value be
-- used in the same transaction that adds it, so the two can't be one file.

alter type public.message_kind add value if not exists 'game_invite';
alter type public.message_kind add value if not exists 'game_result';
