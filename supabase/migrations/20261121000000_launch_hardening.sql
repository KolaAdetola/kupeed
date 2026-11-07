-- Launch hardening. Nothing here changes what the app does; it closes doors that were open a crack.
-- Run last, after 20261120000001_couples.sql.

-- 1. Functions that anyone could call --------------------------------------------------------------------------
-- Postgres lets everyone run a new function unless it's revoked. The init migration revoked the ones that
-- existed then; four later ones were missed. None leaked anything (three are trigger functions, and admin_reach()
-- checks the staff role inside), but there's no reason to expose them.
revoke execute on function public.admin_reach() from public, anon;
grant  execute on function public.admin_reach() to authenticated;

revoke execute on function public.audit_year_levels()   from public, anon, authenticated;
revoke execute on function public.guard_app_settings()  from public, anon, authenticated;
revoke execute on function public.guard_message_reply() from public, anon, authenticated;

-- From now on a new function is closed to everyone until a migration grants it (the same rule the init
-- migration set up, but this one also covers the "public" pseudo-role that the schema-level rule can't reach).
do $$
begin
  alter default privileges for role postgres revoke execute on functions from public;
exception when others then
  raise notice 'Could not change default privileges (%). Revoke execute from public on each new function instead.', sqlerrm;
end
$$;

-- 2. Table privileges nobody needs -------------------------------------------------------------------------------
-- Row-level security protects reads and writes, but TRUNCATE, REFERENCES and TRIGGER are not covered by it. The
-- Data API doesn't offer them, yet there's no reason for signed-in or anonymous users to hold them.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- 3. Daily clean-up jobs -------------------------------------------------------------------------------------------
-- Student ID photos are deleted a few days after review (app_settings.id_image_retention_days, default 7). SQL can't
-- remove storage files, so the send-push Edge Function does it: it reads id_images_due_for_deletion, deletes each
-- file through the Storage API and calls mark_id_image_deleted(). This schedules it. Redeploy send-push for it to work.
do $outer$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise notice 'pg_cron unavailable here (%). Enable it, then schedule the job below by hand.', sqlerrm;
    return;
  end;
  perform cron.schedule('purge-id-images', '25 3 * * *', $$select public.push_call('{"job": "purge_id_images"}'::jsonb)$$);
end
$outer$;
