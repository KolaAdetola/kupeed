-- Fix: deleting a student's ID photo after review was impossible to record.
-- The table said a "student_id" verification must always have an image path, but mark_id_image_deleted() clears that
-- path once the file is gone, so the update was refused every time. The rule now also allows a request whose image has
-- been deleted (id_image_deleted_at is set). Nothing else changes.

do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.verification_requests'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%student_id%' and pg_get_constraintdef(oid) like '%id_image_path IS NOT NULL%'
  loop
    execute format('alter table public.verification_requests drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.verification_requests
  add constraint verification_requests_id_image_present
  check (method <> 'student_id' or id_image_path is not null or id_image_deleted_at is not null);
