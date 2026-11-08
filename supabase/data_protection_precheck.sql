-- Kupeed · read-only check to run BEFORE 20261123000000_data_protection.sql. Changes nothing.
--
-- The migration switches email hashing from plain SHA-256 to a keyed hash. A stored hash can't be turned back
-- into an email, so the migration can only re-key the ones it can rebuild from existing accounts:
--   * a ban whose account still exists                       → re-keyed, nothing lost
--   * "hide this email" where the person has since joined    → re-keyed, nothing lost
--   * "hide this email" for someone who hasn't joined yet    → can't be rebuilt, so it is DROPPED
--   * a ban for an account that was deleted                  → can't be rebuilt, so it is DROPPED
-- Run this to see how many of each. Zero in both "dropped" rows means the migration loses nothing.

with
bans as (select identity_hash h from public.banned_identities),
rebuildable_bans as (
  select distinct encode(sha256(convert_to(lower(btrim(e.addr)), 'UTF8')), 'hex') h
  from (
    select u.email addr from public.profiles p join auth.users u on u.id = p.id where p.account_status = 'banned'
    union
    select pp.school_email from public.profiles p join public.profile_private pp on pp.user_id = p.id
     where p.account_status = 'banned'
  ) e where e.addr is not null
)
select 'bans in the table' as what, (select count(*) from bans) as n
union all
select 'bans that can be re-keyed', (select count(*) from bans where h in (select h from rebuildable_bans))
union all
select 'bans that would be DROPPED', (select count(*) from bans where h not in (select h from rebuildable_bans))
union all
select 'hidden-by-email entries that would be DROPPED (person not on Kupeed yet)',
       (select count(*) from public.hidden_profiles where email_hash is not null and hidden_user_id is null);
