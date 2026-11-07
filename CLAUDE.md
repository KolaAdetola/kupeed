# Campus dating app

Web-first pilot at Nile University of Nigeria. The app is called **Kupeed**; the name lives in `APP_NAME` in `packages/shared/src/copy.ts`, which titles, the manifest and the admin header all read.

## Product

- **Trust within the campus community.** Verified students only: nobody appears in a feed until they are verified, 18+, onboarded, not paused and in good standing (`is_eligible` / `is_in_good_standing` / `is_discoverable` in the DB).
- **Real relationships, not endless swiping.** A few curated suggestions per day (`generate_daily_suggestions()`), Interested / Pass, a match, then chat. There is an "all caught up" state on purpose. Don't add infinite feeds or streak or engagement-bait mechanics.
- Safety is a core feature, not an add-on: block, hide, report, unmatch, an admin moderation queue and an append-only audit log.
- **No like counts, pass signals or "someone likes you" teasers anywhere**, including the admin dashboard. Fairness is measured by how often someone is *shown* and by matches, never by who liked or passed whom. The under-seen boost lives only in `daily_suggestions.score` and the feed's `reasons` holds only shared_interests / same_intent / same_course. The +5 "they said Interested" in `suggestion_score()` is ranking-only and is never returned.
- Fairness: `generate_daily_suggestions()` boosts under-seen students (aim: 3+ feeds a day where possible) and a Pass resurfaces after 60 days (`app_settings`: `min_daily_exposure`, `pass_resurface_days`, `under_seen_boost`). Profile strength (Me page, `profile-strength.ts`) is private to the student and does not affect how often they are shown.
- Privacy by default: hall is hidden by default, nobody learns who passed on or hid them, and moderators never read chats except the evidence frozen into a report.
- Data minimisation (NDPA): student ID images are deleted after review, and emails are hashed where we only compare them.

## Stack and layout

Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, Supabase, pnpm workspaces and Turborepo. Node 20+, pnpm 10.

```
apps/student/     installable PWA for students       → localhost:3000
apps/admin/       moderation dashboard (shadcn-style UI in components/ui) → localhost:3001
packages/shared/  @campus/shared: theme.css, copy.ts, rpc.ts, storage.ts, types.ts
supabase/         migrations/ (schema, RLS, RPCs, storage, cron) and seed.sql
```

Commands: `pnpm dev`, `pnpm dev:student`, `pnpm dev:admin`, `pnpm build`, `pnpm lint`, `pnpm typecheck`, `pnpm db:types` (regenerates `packages/shared/src/database.types.ts`).

## Rules

1. **Other students are only ever read through RPCs.** Never query `profiles`, `profile_photos`, `matches` and so on to look at someone else. Use `get_daily_feed`, `get_profile_card`, `record_decision`, `get_my_matches` and the rest. They apply blocks, hides and the hall/year privacy toggles on the server. Clients read and write only their own rows (see `supabase/README.md` for the exact list). Wrap RPC calls in typed helpers in `packages/shared/src/rpc.ts`.
2. **RLS stays on for every table.** New tables get RLS and explicit policies. New functions need an explicit `grant execute ... to authenticated`, and `security definer` functions pin `search_path = ''`. Admin-only functions must check the staff role inside the function.
3. **Never expose** birth date, school email, reviewer notes or hidden or blocked relationships to other students. Moderators must never gain a direct read path to `messages`.
4. **Design tokens and microcopy live in `packages/shared`.** Colours and fonts go in `theme.css`, with semantic classes (`bg-surface`, `bg-card`, `text-ink`, `text-muted`) and brand classes (`bg-coral`, `bg-sunny`, `bg-indigo`, `bg-mint`, `font-display`). Every user-facing string goes in `copy.ts`. Don't hard-code hex values or inline strings in the apps.
5. **Next 16 is not the Next you remember.** It uses `proxy.ts`, not `middleware.ts`. Cache Components are on, so a client component that reads the URL (`usePathname`, `useSearchParams`) must sit inside `<Suspense>` or the build fails (see `TabBar`). Each app has an `AGENTS.md`. Before using any unfamiliar API, read `node_modules/next/dist/docs/`.
6. Most student screens are client components that call RPCs through `getSupabase()`. Keep it that way unless there is a reason not to. There is no separate API layer, and RLS is the security boundary.
7. Photos are compressed in the browser before upload (`compressImage`, about 1080px WebP at about 70% quality, plus a 320px thumbnail). The feed returns storage paths, so batch them with `createSignedUrls`.
8. Schema changes go in a new file under `supabase/migrations/`, never an edit to an applied one. Regenerate types afterwards with `pnpm db:types`.
9. **Student sign-in:** email + password. A 6-digit email code is asked for only when confirming a new account and when resetting a password; the admin dashboard signs moderators in with email + password, or an emailed code as a fallback. Screens never say whether an email has an account (it's a privacy rule: someone could use that to check whether an ex is on the app).
10. **Colour and dark mode:** text colour follows the background. On `bg-card`, `bg-surface` and `bg-sunk` (they flip in dark mode) use `text-ink` or `text-muted`; use `text-ink-fixed` and `text-indigo` only on backgrounds that never change (coral, sunny, mint, the tints, lilac, indigo). Never put `text-ink` and `text-ink-fixed` on one element. Unselected options, off switches and unfilled progress use `ring-outline` / `bg-outline` (3:1 in both themes); `border-line` is for dividers only, it's too faint to mark a control. Mint as text is `text-mint-text`, coral as text is `text-coral-text`.
11. **Motion** (`apps/student`): `motion` for gestures and enter/exit, `canvas-confetti` for celebrations, plain CSS for ambient loops (shimmer, sparkle, typing dots), React `<ViewTransition>` for tabs. Animate only transform and opacity; keep UI transitions under 300ms (the match celebration, about 1.4s, is the one exception). `MotionProvider` makes reduced motion fade instead of move, but it still applies end positions instantly, so every entrance starts from its resting pose via `usePose()` in `lib/motion.ts`, otherwise things teleport while visible. View transitions are keyed to transition types (`tab-forward`, `tab-back`) with `default: none`, and only the Today, Matches and Me tabs are tagged: nothing may animate on Safety, report or verification-rejected screens. The `(app)` layout is `overflow-clip` on purpose: a card flying past the edge must not make the page scrollable.
12. **Auth cookies:** each app has its own session cookie name (`lib/supabase/cookie.ts`), used by both the browser client and `proxy.ts`. Sharing a name lets the apps overwrite each other's session on one host. `proxy.ts` must copy the refreshed cookies *and* the cache headers onto every redirect, and must not treat a retryable network error from `getClaims()` as "signed out" (use `isAuthRetryableFetchError`).

13. **Legal consent:** the text of `/terms`, `/privacy` and `/guidelines` is markdown in `apps/student/content/legal/`; versions and dates live in `packages/shared/src/legal.ts` (bump there, add a line to `copy.legal.changes`, and students see the "We've updated our terms" screen via `ConsentGate` in both signed-in layouts). Consent is append-only in `public.consents` (insert/read own only; withdrawing is a new row with `granted = false`): required docs are recorded after the sign-up code is verified, `id_processing` on the ID upload screen, `marketing` from the Me toggle (off by default). Fill in `LEGAL_TOKENS` (operator name, support email) before launch.

14. **Today "all caught up" screen** (`apps/student/components/caught-up/`): time-of-day scene (`partOfDay` in `packages/shared/src/drop.ts`, Lagos time), countdown to the 6am drop (matches the 05:00 UTC cron), campus question of the day (`daily_questions` / `question_answers`, RPC only: `get_daily_question`, `answer_daily_question`; percentages only, hidden until you've answered and 20+ students have, answers are final, no client access to either table), and ONE contextual card (unread chats, then a profile tip; events don't exist yet). No extra profiles, no "someone likes you", no streaks.

15. **Profile banner and the profile view** (`apps/student/components/profile-view/`): the Me tab and a match's profile (`/matches/[id]/profile`, opened from the chat header) are one `ProfileView` that draws a `ProfileCard`, so it can only show what the card carries. `profiles.banner_kind/banner_value` is a built-in theme (campus_doodles, night_sky, sunset_grass, sticker_wall; default campus_doodles) or the student's own photo at `profile-photos/{uid}/banner-*.webp`; `profile_card()` returns it for full profiles, which also puts it in a report's saved evidence, and staff take a photo down with `remove_banner()`. "Share" makes an image with the logo and first name only, never a profile link. There is no online or last-seen indicator anywhere. Pause, notifications, verification and log out moved to `/me/settings`.

## Voice

- **Playful and warm** in everyday screens: friendly, a little cheeky, with campus-aware humour ("You're all caught up, go touch grass."), chunky coral and sunny visuals, confetti on a match.
- **Calm and serious on safety screens**: report, block, unmatch, verification rejection, suspension and warning notices, and the safety centre. No jokes, emoji, confetti or exclamation marks. Use plain, short, reassuring sentences that say what happens next and who sees what. Never blame the reporter.
- Error messages from the DB (SQLSTATE `P0001`, `28000`, `42501`, `P0002`) are human-readable. Map them to friendlier copy in `copy.ts` rather than showing raw text.

## Status

Built: schema and auth, verification, onboarding (6-step wizard in `apps/student/app/(flow)/onboarding`, only for profiles not yet finished; data helpers in `packages/shared/src/profile.ts`), Edit profile at `/me/edit` (sections edited one at a time in bottom sheets, reusing the onboarding step components, plus a read-only card preview), daily feed, matches, chat (`apps/student/app/(flow)/matches/[id]`: Realtime messages, stickers, starters, long-press reactions, a typing indicator (private broadcast channel; needs migration `20261108000000_typing_realtime.sql`, otherwise the dots simply never show), swipe-to-reply (needs migration `20261106000000_message_replies.sql`), safety menu and report flow; data helpers in `packages/shared/src/chat.ts`), the safety centre and the admin overview, verification queue, Reports, Users, Settings and Insights (`apps/admin/app/(dash)/reports`, `/users`, `/settings`, `/insights`, staff wording in `adminCopy` in `packages/shared`). web push (browser side in `packages/shared/src/push.ts` and Me → Notifications; the `send-push` Edge Function in `supabase/functions/send-push`, wired up by migration `20261107000000_web_push.sql`, setup in `supabase/README.md`; its wording lives in the function, not in `packages/shared`). Not built yet: a screen where students read `user_notices` (warnings, report updates and suspension notices are saved but nothing displays them), and push for those. Don't assume these exist.
