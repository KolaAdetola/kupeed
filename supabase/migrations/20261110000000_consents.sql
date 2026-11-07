-- =====================================================================
-- Consent records: what each student agreed to, which version, and when.
--
-- Append-only. A student can add rows for themselves and read their own;
-- nobody can edit or delete one (a record of consent is evidence). Withdrawing a
-- consent (for example "Event & partner news") is a NEW row with granted = false.
-- A student's current answer for a document is their most recent row.
--
--   terms / privacy / guidelines   required to use the app
--   id_processing                  ticked on the student ID upload screen
--   marketing                      optional "Event & partner news", off by default
--
-- user_agent is stored on purpose: it is part of showing how consent was given.
-- accepted_at is set by the database, never by the client.
-- =====================================================================

create table public.consents (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  document     text not null check (document in ('terms', 'privacy', 'guidelines', 'id_processing', 'marketing')),
  version      text not null check (length(version) between 1 and 20),
  granted      boolean not null default true,
  accepted_at  timestamptz not null default now(),
  user_agent   text check (length(user_agent) <= 500)
);

create index consents_user_doc_idx on public.consents (user_id, document, accepted_at desc);

alter table public.consents enable row level security;

create policy consents_select_own on public.consents
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy consents_insert_own on public.consents
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Explicit, minimal grants: no update, no delete, and no client-supplied accepted_at.
revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;
grant insert (user_id, document, version, granted, user_agent) on public.consents to authenticated;
