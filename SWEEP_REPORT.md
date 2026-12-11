# Kupeed health sweep

Branch: `chore/health-sweep` (from `main` at `3053d99`). Date: 2026-12-11.

## Phase 0: starting snapshot

### Repo map

| Part | What it is | Notes |
|---|---|---|
| `apps/web` | Landing + waitlist, static export (`out/`), JS stripped after build | Vercel config in `apps/web/vercel.json` (CSP with hash, www → apex redirect) |
| `apps/student` | Student PWA, port 3000 | `proxy.ts`, `app/manifest.ts`, `public/sw.js` (cache `shell-v2`, navigations only), `/offline` page |
| `apps/admin` | Moderation dashboard, port 3001 | `proxy.ts`; no `vercel.json` (framework defaults) |
| `packages/shared` | `@campus/shared`: theme, copy, RPC helpers | no lint script; no `database.types.ts` (see below) |
| `supabase/functions` | `send-push`, `waitlist`, `delete-account` | Deno |
| `supabase/migrations` | 50 files, `20261105000000_init` → `20261213000000_campaign_mailto_button` | applied in filename order |

Routes built: web 21, admin 13, student 46 (all tabs, flow screens, `/p/[token]`, `/u/[handle]`, `/us/*`, `/offline`, legal pages).

### Env vars each part reads

| Part | Variables |
|---|---|
| web | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_TIKTOK_URL`, `NEXT_PUBLIC_SNAPCHAT_URL`, `NEXT_PUBLIC_SUPPORT_EMAIL`, `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` |
| student | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_EMAILS_ENABLED`, `NEXT_PUBLIC_INVITE_CODES_ENABLED`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |
| admin | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Edge Functions | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (all injected by Supabase), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `WEBHOOK_SECRET`, `TURNSTILE_SECRET`, `RESEND_API_KEY`, `WAITLIST_FROM`, `WAITLIST_HASH_SALT`, `SITE_URL`, `APP_URL`, `CAMPAIGN_REPLY_TO` |

All three apps' `.env.example` files list every variable their code reads. The Edge Functions had no `.env.example`.

### Baseline checks

| Check | web | student | admin | shared |
|---|---|---|---|---|
| `pnpm install` | pass | pass | pass | pass |
| typecheck | pass | pass | pass | pass |
| lint | pass | pass | pass | (no lint script) |
| build | pass, 0 warnings | pass, 0 warnings | pass, 0 warnings | n/a |
| tests | none exist | none exist | none exist | none exist |

### Database from zero

No Docker or Supabase CLI on this machine, so `supabase db reset` can't run. Instead I applied every migration and `seed.sql` in order into **PGlite** (in-process Postgres 17, local scratchpad only, never touching any Supabase project) with small stand-ins for Supabase's `auth`, `storage`, `vault`, `cron`, `net` and `realtime` schemas.

- All 50 migrations and the seed apply cleanly **with one manual step**: `supabase/setup_vault_keys.sql` must run before `20261123000000_data_protection.sql`. That is by design (keys are made inside the database, never in code), but it means an unattended `supabase db reset` from zero stops at that migration. See "Needs your decision".

### Features found vs CLAUDE.md

Everything CLAUDE.md lists as built has code: onboarding, edit profile, photos + cropper + viewer, Today batches + caught-up screen + toast/undo, matches, chat (reactions, replies, typing, stickers), games, couples (`/us`), safe meetup + share link, Campus tab, safety centre, handles + connection requests, Activity, past chats, announcements + Team chat, push + guides, install guide, photo gate, vibe questions, interest tags admin, waitlist + campaigns, multi-campus + invite codes, admin dashboard pages. Nothing half-built was found beyond what CLAUDE.md already says is not built (on-call paging, push for notices and for new connection requests, Plans/entitlements).

One mismatch: CLAUDE.md says `pnpm db:types` regenerates `packages/shared/src/database.types.ts`, but **that file does not exist** and every data module uses an untyped `SupabaseClient<any, any, any>` (21 copies).
