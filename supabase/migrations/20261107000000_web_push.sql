-- =====================================================================
-- Web push: the database side.
--
-- Run AFTER 20261105000000_init.sql (and the replies migration).
-- The notifications themselves are sent by the `send-push` Edge Function
-- (supabase/functions/send-push); this file only tells it when to run.
--
--   1. push_call()          one place that calls the function, safely
--   2. triggers             a new message or a new match → one notification
--   3. cron jobs            daily drop, and announcements when they're due
--
-- Two Vault secrets must exist before anything is sent (see the setup steps
-- in supabase/README.md). Until they do, every call below does nothing and
-- never gets in the way of chat or matching.
-- =====================================================================

-- pg_net lets the database make an HTTP request without waiting for the answer.
do $$
begin
  create extension if not exists pg_net with schema extensions;
exception when others then
  raise notice 'pg_net unavailable here (%). Enable it under Database → Extensions, then run this file again.', sqlerrm;
end
$$;

-- 1. The one place that calls the Edge Function ---------------------------
-- Secrets come from Vault, never from a table staff can read:
--   push_function_url     https://<project-ref>.supabase.co/functions/v1/send-push
--   push_webhook_secret   a long random string, also set as WEBHOOK_SECRET on the function
-- Any failure is swallowed (with a warning) so a broken push setup can never
-- block someone from sending a message.
create or replace function public.push_call(p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_url    text;
  v_secret text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'push_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_webhook_secret';
  if v_url is null or v_secret is null then
    return; -- not set up yet
  end if;

  perform net.http_post(
    url     := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', v_secret),
    body    := p_payload,
    timeout_milliseconds := 5000
  );
exception when others then
  raise warning 'push_call failed: %', sqlerrm;
end;
$$;

-- Nobody calls this from the app: only triggers and cron, which run as the database owner.
revoke execute on function public.push_call(jsonb) from public, anon, authenticated;

-- 2. Triggers ---------------------------------------------------------------
-- Only the row's id is sent. The function looks up what it needs, so message
-- text never travels in this request.
create or replace function public.push_on_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.push_call(jsonb_build_object('table', tg_table_name, 'type', tg_op, 'id', new.id));
  return null; -- AFTER trigger: the return value is ignored
exception when others then
  return null;
end;
$$;

revoke execute on function public.push_on_insert() from public, anon, authenticated;

create trigger messages_push after insert on public.messages
  for each row execute function public.push_on_insert();

create trigger matches_push after insert on public.matches
  for each row execute function public.push_on_insert();

-- 3. Scheduled jobs (pg_cron, UTC) -------------------------------------------
-- Only calls the function when there is something to do, so a quiet day costs nothing.
create or replace function public.push_announcements_if_due()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.announcements where sent_at is null and scheduled_for <= now()) then
    perform public.push_call(jsonb_build_object('job', 'announcements'));
  end if;
end;
$$;

revoke execute on function public.push_announcements_if_due() from public, anon, authenticated;

do $outer$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron unavailable here (%). Enable it, then run the cron.schedule calls below.', sqlerrm;
    return;
  end;

  -- 05:10 UTC = 06:10 in Lagos, ten minutes after generate_daily_suggestions() runs at 05:00.
  perform cron.schedule('push-daily-drop',    '10 5 * * *',  $$select public.push_call('{"job": "daily_drop"}'::jsonb)$$);
  perform cron.schedule('push-announcements', '*/5 * * * *', 'select public.push_announcements_if_due()');
end
$outer$;
