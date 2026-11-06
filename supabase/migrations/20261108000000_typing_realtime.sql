-- =====================================================================
-- Realtime Authorization for the "typing…" indicator.
--
-- Run AFTER 20261105000000_init.sql, in the SQL editor or with `supabase db push`.
-- Safe to skip: without it the chat works exactly as before, the other person
-- just never sees the three dots.
--
-- How it works: the app joins a PRIVATE broadcast channel named  typing:<match id>
-- and sends a tiny "I'm typing" event on it. Nothing is stored and no message text
-- travels on it. Supabase only lets someone use a private channel if a policy on
-- realtime.messages allows it, and these policies allow exactly the two people in
-- an active match (is_match_member() already checks both: you're one of the two,
-- and the match hasn't ended). Everyone else is refused.
-- =====================================================================

-- Only topics shaped exactly like  typing:<uuid>  can match; anything else is denied.
-- The case expression stops a malformed topic from ever reaching the uuid cast.

create policy "match members can hear typing"
  on realtime.messages
  for select
  to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and case
      when (select realtime.topic()) ~ '^typing:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_match_member(substring((select realtime.topic()) from 8)::uuid)
      else false
    end
  );

create policy "match members can send typing"
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and case
      when (select realtime.topic()) ~ '^typing:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then public.is_match_member(substring((select realtime.topic()) from 8)::uuid)
      else false
    end
  );
