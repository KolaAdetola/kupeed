-- Safe meetup, part 1 of 2: a new kind of chat message, the meetup invite card.
-- Run this file on its own FIRST, then 20261117000001_safe_meetup.sql. Postgres doesn't let a new
-- enum value be used in the same transaction that adds it, so the two can't be one file.

alter type public.message_kind add value if not exists 'meetup';
