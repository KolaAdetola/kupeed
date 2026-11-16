-- =====================================================================
-- Duplicate photos: every profile photo carries a SHA-256 of the exact bytes uploaded, and a student can't have two
-- photos with the same hash. The app computes the hash on the phone (packages/shared/src/profile.ts, photoHash) before
-- uploading and says "You've already added this photo." This index is the real guard.
--
-- Older rows have no hash (null never clashes). To remove duplicates that already exist and fill in their hashes,
-- run supabase/scripts/dedupe-photos.mjs once (dry run first). Run this migration before the script.
-- Needs: 20261201000000_unmatch_and_reconnect.sql
-- =====================================================================

alter table public.profile_photos
  add column if not exists content_hash text
  constraint profile_photos_hash_format check (content_hash is null or content_hash ~ '^[0-9a-f]{64}$');

alter table public.profile_photos
  add constraint profile_photos_hash_uq unique (user_id, content_hash);

comment on column public.profile_photos.content_hash is
  'SHA-256 (hex) of the uploaded file, computed on the phone. Unique per student, so the same photo cannot be added twice.';

-- A quick look before running the cleanup script: likely duplicates by the storage file's own checksum (eTag) and size.
-- select ph.user_id, o.metadata->>'eTag' as etag, count(*) as copies
--   from public.profile_photos ph
--   join storage.objects o on o.bucket_id = 'profile-photos' and o.name = ph.storage_path
--  group by 1, 2 having count(*) > 1;
