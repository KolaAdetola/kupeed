# Kupeed health sweep

Branch: `chore/health-sweep` (from `main` at `3053d99`). Date: 2026-12-11. Nothing was pushed, and no Supabase project
was touched: all database work ran in a local, in-process Postgres (PGlite).

## 1. Summary

| Check | web | student | admin | shared | Edge Functions |
|---|---|---|---|---|---|
| typecheck | pass → pass | pass → pass | pass → pass | pass → pass | not run → pass (Deno 2.9) |
| lint | pass → pass | pass → pass | pass → pass | no lint script | n/a |
| build | pass, 0 warnings → same | pass, 0 warnings → same | pass, 0 warnings → same | n/a | n/a |
| `pnpm audit` | 5 advisories (1 critical, 2 high, 2 moderate, all in the dev-only ESLint toolchain) → **0** | | | | |
| DB from zero | 50 migrations + seed apply (with the documented Vault key step) → 51 apply | | | | |
| DB rule tests | none → **39 checks, all pass** (`supabase/tests`) | | | | |

The codebase was already in good shape: no type, lint or build problems, every table has RLS, every SECURITY DEFINER
function pins `search_path`, only two functions are callable signed-out (both on purpose), message decryption is
limited to exactly the four functions rule 24 allows, and every product rule I tested holds on the server.

**One real security fix:** removed photos could still be fetched from storage by other students (details below).

## 2. Fixed

| Phase | Fix | Commit |
|---|---|---|
| 0 | Inventory and baseline written to this file | `a1333d8` |
| 1 | `supabase/functions/.env.example` lists every Edge Function secret (names only) | `95c4e11` |
| 2 | Minor/patch updates: next 16.5.1, react 19.3.1, supabase-js 2.120, tailwind 4.3.5, lucide 1.90, motion 14.14, turbo 2.11.14 | `449703f` |
| 2 | All 5 `pnpm audit` advisories cleared (cross-spawn, minimatch, via the updates) | `449703f` |
| 2 | Removed the unused root-level `@vercel/analytics` dependency | `449703f` |
| 3 | **Photo storage:** other students could `list()` someone's folder and sign URLs for photos the safety team removed, pending photos and old banners, because the read rule only checked "may you see this person". Now they get only approved photos, their thumbnails and the current banner; the owner and staff keep full access. Verified: the test fails before the migration and passes after. | `eb2e1c5` |
| 3 | Revoked leftover `anon` grants on `profile_answers`, `vibe_questions`, `vibe_options`, `interest_categories` (RLS already blocked anon) | `eb2e1c5` |
| 3 | Indexed 49 foreign keys that had none (account deletion cascades through most of them; a few are read on every request) | `eb2e1c5` |
| 3 | `waitlist` function: email addresses are redacted from Resend error logs | `eb2e1c5` |
| 3 | New local DB test suite `supabase/tests` (reset from zero, catalog audit, 39 rule checks with 2 women, 2 men, 1 moderator) | `eb2e1c5` |
| 4 | Onboarding and Edit profile could show raw Postgres text (e.g. a constraint error) on a failed save; both now go through `friendlyError`, which also learned the `duplicate_photo` hint | `d52bddb` |
| 5 | Student proxy redirected `/_vercel/insights/script.js` to `/welcome` for signed-out visitors (console error on every public page) | `6a37254` |
| 5 | `favicon.ico` was a 404 on every student and admin page | `6a37254` |
| 5 | Offline page and manifest description strings moved into `copy.ts` (rule 4) | `6a37254` |
| 5 | Six hex literals replaced by the identical theme tokens (no visual change) | `6a37254` |

**To deploy these:** run `20261214000000_health_sweep_hardening.sql` on Supabase (after `20261213000000`), redeploy the
`waitlist` Edge Function, and deploy student and admin.

## 3. Still open

| Severity | Item | Suggested fix |
|---|---|---|
| high | `apps/admin/.env.local` (not committed, local only) starts with a raw Resend API key glued onto the `NEXT_PUBLIC_SUPABASE_URL` line, so locally the admin app has no Supabase URL. A server secret also doesn't belong in an app env file. | Remove that line, re-add `NEXT_PUBLIC_SUPABASE_URL=` on its own line, and rotate the Resend key in the Resend dashboard to be safe. I didn't edit the file since it holds secrets. |
| medium | No generated DB types: `database.types.ts` doesn't exist (CLAUDE.md says it does), and 21 modules use `SupabaseClient<any, any, any>`. `pnpm db:types` uses `--linked`, i.e. the production project. | Add a `db:types:local` script (`supabase gen types typescript --local`), generate once, then type the shared `Client` in one place. It's a larger refactor, so it's not in this sweep. |
| medium | Sign-in page performance is borderline: 85–92 locally after the fixes (was 79–89). Most of the cost is React hydration plus supabase-js and the `motion` config provider loaded in the root layout. | Measure on Vercel first. If it's still under 85, move `MotionProvider` from the root layout into the `(app)` and `(flow)` layouts, after checking that `/u` and `/p` don't use motion (rule 11 needs reduced motion handled wherever motion runs). |
| medium | End-to-end UI flows (sign-up, photos, chat realtime, push, games, couples, admin queues) were **not** run: that needs the full Supabase stack (auth, storage, realtime), and this machine has no Docker. Server rules were tested in SQL; UI code was read, not clicked. | Install Docker Desktop + Supabase CLI and run `supabase start`, or use the manual checklist in section 6. |
| low | Off-palette hex values remain in about 30 places: SVG art, confetti colours, the manifest/theme colour, OG images (these must stay literal) and a few one-off shades (`#c3bfe5`, `#a9a6d6`, `#f2563f`, `#27b096`, `#ffd3ca`, `#d6d3f2`, `#c9c6f0`, `#0e0c2a`, `#c68b5e`) in admin buttons, sidebar, charts and the default avatar. | Add tokens for the one-off shades in `theme.css` if you want rule 4 to be strict. |
| low | 35 `react-hooks/set-state-in-effect` suppressions (data loading in effects). Not bugs. | Leave as is, or move loading into a small `useRpc` hook over time. |
| low | `packages/shared` has no lint script. | Add `eslint` with the same config. |
| low | `delete-account` logs the user id on failure. It's pseudonymous, not a name or email. | Fine for support; drop it if you want zero ids in logs. |
| low | `WAITLIST_HASH_SALT` falls back to the start of the service key if unset. | Always set the secret (it's in `.env.example` now). |
| low | Edge Functions answer CORS with `*`. Safe because they use Turnstile, a JWT or a shared secret, never cookies. | Optionally narrow to the three domains. |
| info | The "not run or endorsed by Nile University" line is on the landing site footer but not in the student app. | Decide whether `/welcome` or the Terms should carry it too. |

## 4. Needs your decision

**Major upgrades available (not applied):**

| Package | Now → available | Risk |
|---|---|---|
| `typescript` | 5.9 → 7.0 | High: the new Go-based compiler; Next 16 and typescript-eslint support should be confirmed first. |
| `eslint` | 9 → 10 | Medium: `eslint-config-next` 16.5 must support it; config format changes possible. |
| `motion` | 14 → 15 | Medium: animation API changes could affect the feed card, toasts and celebrations (rule 11). |
| `@types/node` | 20 → 26 | Low on its own, but **Node 20 reached end of life in April 2026**. Pick Node 22 or 24 in the Vercel projects and set `@types/node` to match. CLAUDE.md says "Node 20+". |

**Other decisions:**

1. **Unattended `supabase db reset`** stops at `20261123000000_data_protection.sql` unless `setup_vault_keys.sql` ran first. That's by design (keys are made in the database, never in code). Options: (a) keep the manual step and document it for local resets (the test suite already does this); (b) add an idempotent key-creating step to a local-only seed. I'd do (a). An older-dated migration would break `supabase db push` on production.
2. **CLAUDE.md vs code:** CLAUDE.md says `pnpm db:types` regenerates `database.types.ts`, but the file doesn't exist and nothing imports it. Update CLAUDE.md, or generate the types (see section 3).
3. **`supabase/tests`** is a new, separate `npm` package (not in the pnpm workspace), so it doesn't slow app installs. Keep it there, or wire it into Turborepo as a `test` task?

## 5. Lighthouse (mobile, local production build, Edge headless)

Scores are the spread over 3 runs (local runs vary by ±5). The student app ran with Supabase pointed at a dead local
address, so no production calls were made.

| Page | Performance before → after | Accessibility | Best practices before → after | SEO |
|---|---|---|---|---|
| Landing `/` | 89–95 → 90–95 (no change made) | 100 | 96* | 100 |
| Student `/sign-in` | 79–89 → **85–92** | 100 | 96 → 96* | 54† |
| Student `/welcome` | 88 → 87–93 | 100 | 96 → 96* | 54† |
| Student Today | not measured: needs a signed-in session and a running backend | | | |

\* The remaining best-practices point is a local-only artefact: before the fix it was the analytics script being redirected to `/welcome`; now it's that script 404ing (it only exists on Vercel) and, on the landing page, the dead local Supabase URL.
† Intentional: the student app sends `noindex`.

No image in any app is over 150 KB.

## 6. Manual test checklist (real iPhone and Android before launch)

Do each on **iPhone Safari (and installed to Home Screen)** and **Android Chrome (and installed)**, light and dark mode.

- [ ] Sign up with an invite code; close the app; reopen the next day: still signed in, no code asked
- [ ] Onboarding end to end; the age confirm; gender and birth date can't be changed afterwards
- [ ] Add, crop and adjust photos; add the same photo twice ("You've already added this photo.")
- [ ] Edit profile: each section saves without re-running onboarding
- [ ] Today: a batch appears; Interested shows the toast; Undo brings the card back; Pass is silent; caught-up countdown runs
- [ ] Two test accounts (woman + man) say Interested: match celebration, then chat on both phones, messages arrive live
- [ ] Reactions, reply, typing dots, a game invite, a meetup plan + share link opened signed out
- [ ] Unmatch: the chat becomes read-only for both; the unmatched person's Connect does nothing visible
- [ ] Block and hide: the other person disappears from feed, handle search and Activity
- [ ] Report from a chat; the moderator sees it in Admin → Reports and opens the evidence (logged)
- [ ] **New:** have a moderator remove one of a test account's photos, then check from the other account that the photo is gone everywhere (profile, chat header, photo viewer)
- [ ] Handle: set, find by exact handle, send and withdraw a request
- [ ] Announcement: banner on Today and Matches, Team chat entry, the dot on Matches
- [ ] Push: allow notifications (iPhone: only after Add to Home Screen), send the test notification, receive a match and message push with the app closed, nothing during quiet hours
- [ ] Add to Home Screen guide on iPhone Safari, iPhone Chrome ("Open in Safari"), Android Chrome (install button)
- [ ] Airplane mode: the offline page shows; back online, the app resumes
- [ ] Landing page: join the waitlist, get the email, confirm, unsubscribe; turn on Reduce Motion: no animation, everything visible
- [ ] Admin on a phone-width window: verification queue, Users, Settings, Waitlist export

---

## Phase 0: starting snapshot (as found)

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
