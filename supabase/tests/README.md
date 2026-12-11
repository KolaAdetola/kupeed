# Local database checks

Runs every migration and `seed.sql` from zero in PGlite (Postgres compiled to WebAssembly, in-process), then checks the
security catalog and the product rules as real users. It never connects to a Supabase project and needs no Docker.

```
cd supabase/tests
npm install
npm test          # reset + audit + rules
```

- `prelude.sql` stands in for the parts of Supabase the migrations use (`auth`, `storage`, `vault`, `cron`, `net`,
  `realtime`, the `anon` / `authenticated` / `service_role` roles). `pg_cron` and `pg_net` are stubbed: cron jobs are
  recorded in `cron.job`, HTTP calls in `net.calls`.
- `reset.mjs` runs `setup_vault_keys.sql` just before `20261123000000_data_protection.sql`, the same order the
  README asks for on a real project, and saves `snapshot.tar.gz` for the other two scripts.
- `audit.mjs` prints tables without RLS, broad policies, SECURITY DEFINER functions without a pinned `search_path`,
  functions anon can call, foreign keys without an index, storage policies and cron jobs.
- `rules.mjs` creates two women, two men and a moderator and checks the rules in CLAUDE.md through the RPCs: 18+,
  locked birth date and gender, no direct reads of other students, women-with-men only, blocks, the photo gate,
  photo storage, no "liked you" data, unmatch → read-only past chat, silent requests after an unmatch, batch limits.
  Exit code 1 if anything fails.
