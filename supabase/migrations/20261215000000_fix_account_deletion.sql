-- Kupeed · let students delete their account even when the other person in a report already left
-- (run after 20261214000000_health_sweep_hardening.sql)
--
-- reports had `check (reporter_id is distinct from reported_id)` to stop someone reporting themselves. Both columns are
-- `on delete set null`, so reports are kept after an account is deleted (CLAUDE.md: reports and evidence are kept).
-- But NULL is not distinct from NULL: once one person in a report has deleted their account, deleting the other one
-- tries to set the second id to NULL too, the check fails, and auth.admin.deleteUser returns "Database error deleting
-- user". The delete-account Edge Function then answers {"error": "failed"} and the student sees "We couldn't delete
-- your account". Anyone who ever reported, or was reported by, someone who deleted first was stuck.
--
-- The new check still refuses a self-report and allows either or both ids to be gone.

alter table public.reports drop constraint if exists reports_check;
alter table public.reports add constraint reports_not_self
  check (reporter_id is null or reported_id is null or reporter_id <> reported_id);
