-- =====================================================================
-- Replies in chat: a message can quote an earlier message in the same
-- conversation (swipe a bubble, or choose Reply).
--
-- Run AFTER 20261105000000_init.sql, in the SQL editor or with
-- `supabase db push`. Safe to run once; it does not touch existing rows.
--
--   1. messages.reply_to        the message being answered (nullable)
--   2. guard trigger            you can only reply inside the same match
--   3. submit_report()          keeps reply_to in the evidence saved with
--                               a report, so moderators see the context
-- =====================================================================

-- 1. Column ------------------------------------------------------------
-- on delete set null: if the quoted message ever disappears (for example the
-- match is deleted), the reply just becomes a normal message.
alter table public.messages
  add column reply_to uuid references public.messages (id) on delete set null;

create index messages_reply_to_idx on public.messages (reply_to) where reply_to is not null;

-- 2. Same-conversation guard --------------------------------------------
-- RLS already limits who can send; this stops someone pointing a reply at a
-- message from a different match (which would leak that message's text back
-- to them through the quote).
create or replace function public.guard_message_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.reply_to is not null and not exists (
       select 1 from public.messages r
       where r.id = new.reply_to and r.match_id = new.match_id) then
    raise exception 'You can only reply to a message in this conversation' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger messages_guard_reply
  before insert on public.messages
  for each row execute function public.guard_message_reply();

-- 3. Reports keep the reply link -----------------------------------------
-- Same function as in the initial migration, with one addition: each saved
-- message now carries 'reply_to'. Nothing else changes.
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
               'kind', x.kind, 'body', x.body, 'sticker', x.sticker, 'reply_to', x.reply_to,
               'at', x.created_at)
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

-- Replacing a function keeps its existing permissions; this just makes it explicit.
grant execute on function
  public.submit_report(uuid, smallint, public.report_source, uuid, text, boolean, boolean)
to authenticated;
