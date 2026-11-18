-- =====================================================================
-- Undo an Interested (or Pass) for a few seconds.
--
-- The feed shows "Sent 💘 … Undo" for 5 seconds after Interested. undo_decision() takes the decision back on the server:
--   • only your own decision, and only within 10 seconds of making it (a little slack over the 5-second toast)
--   • never once it made a match (the match celebration already showed; that is ended with Unmatch, not undo)
--   • the card goes back into today's feed (daily_suggestions.decided_at is cleared again)
-- Nothing is sent to the other person when you decide, so there is nothing to call back.
-- =====================================================================

create or replace function public.undo_decision(p_target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_me  uuid := auth.uid();
  v_dec public.decisions;
begin
  if v_me is null then raise exception 'Not signed in' using errcode = '28000'; end if;

  select * into v_dec from public.decisions
   where actor_id = v_me and target_id = p_target
   for update;
  if not found or v_dec.updated_at < now() - interval '10 seconds' then
    raise exception 'Too late to undo that one.' using errcode = 'P0001', hint = 'undo_expired';
  end if;

  if public.active_match_id(v_me, p_target) is not null
     or exists (select 1 from public.matches m
                 where m.user_a = least(v_me, p_target) and m.user_b = greatest(v_me, p_target)
                   and coalesce(m.reopened_at, m.created_at) >= v_dec.updated_at - interval '1 second') then
    raise exception 'You already matched, so there''s nothing to undo.' using errcode = 'P0001', hint = 'undo_matched';
  end if;

  delete from public.decisions where actor_id = v_me and target_id = p_target;

  -- Put the card back: the most recent suggestion of this person that the decision closed.
  update public.daily_suggestions
     set decided_at = null
   where id = (select id from public.daily_suggestions
                where user_id = v_me and suggested_id = p_target and decided_at is not null
                order by for_date desc, created_at desc limit 1)
     and decided_at >= v_dec.updated_at - interval '1 second';

  return jsonb_build_object('undone', true);
end;
$$;

revoke execute on function public.undo_decision(uuid) from public, anon;
grant execute on function public.undo_decision(uuid) to authenticated;
