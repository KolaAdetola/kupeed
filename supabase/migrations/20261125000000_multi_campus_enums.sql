-- Kupeed · multi-campus, step 1 of 4: two new enum values.
-- They have to be their own migration: a new enum value can't be used until the transaction that adds it is
-- committed. The next three files use them.
--
--   staff_role 'campus_rep'          a campus representative: a limited admin for one school
--   verification_method 'invite'     verified because a campus representative's invite code was used

alter type public.staff_role           add value if not exists 'campus_rep';
alter type public.verification_method  add value if not exists 'invite';
