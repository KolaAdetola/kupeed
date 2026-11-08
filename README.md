# Kupeed

Kupeed is a campus dating app (web-first pilot), starting at Nile University of Nigeria.

There are two Next.js apps and one shared package. Both apps use the same Supabase backend.

```
apps/
  student/     installable web app (PWA) for students        → localhost:3000
  admin/       moderation dashboard for the safety team      → localhost:3001
  web/         the marketing site and waitlist (static HTML)  → localhost:3002
packages/
  shared/      design tokens, RPC helpers, types, microcopy, image compression
supabase/
  migrations/  schema, row-level security, RPCs, storage, cron
  seed.sql     campus, stickers, prompts, report reasons
```

Stack: Next.js 16 (App Router, Turbopack), React 19, Tailwind CSS 4, Supabase, pnpm workspaces and Turborepo.

## First-time setup

1. **Install:** `pnpm install` (you need Node 20+ and pnpm 10).
2. **Supabase project:** follow `supabase/README.md`. In short:
   - turn on pg_cron
   - run `supabase db push`, then run `seed.sql`
   - put the real school email domain, halls and courses into `seed.sql`
3. **Sign-in and emails:** students sign up with an email and a password, confirm the email once with a 6-digit code, then log in with the password (no code). In Auth → Providers → Email, keep **Confirm email** on and set the minimum password length to 8. In Auth → Email Templates, put `{{ .Token }}` (and remove `{{ .ConfirmationURL }}`) in **Confirm signup** and **Reset password**, so students get a code, not a link. Also in **Magic Link**, because the admin dashboard still signs moderators in with a code. Emails need your own SMTP (Auth → SMTP) before real students sign up.
4. **Redirect URLs:** go to Auth → URL Configuration and add `http://localhost:3000`, `http://localhost:3001` and your Vercel URLs.
5. **Environment:** copy `apps/student/.env.example` to `apps/student/.env.local`, and do the same for `apps/admin`. Fill in the project URL and the publishable key.
6. **Make yourself an admin:** sign in once on the admin app, then run this in the SQL editor:
   `insert into public.staff (user_id, role, display_name) values ('<your auth uid>', 'admin', 'Kola');`
7. **Run it:** `pnpm dev` starts both apps. To run just one, use `pnpm dev:student` or `pnpm dev:admin`.

To test on your phone, open `http://<your-laptop-ip>:3000` on the same Wi-Fi. Installing the app and push notifications need HTTPS, so test those on the Vercel preview URL.

## What works now

| | Student app | Admin dashboard |
|---|---|---|
| Sign in | Email code (OTP). A school email is verified automatically. | Email code. Only staff accounts get past the gate. |
| Verification | Upload a student ID (compressed in the browser) and see pending / verified status | Verification queue: approve, reject with a reason, or request a re-upload |
| Main screens | **Today** feed with Interested / Pass / See more, the confetti match screen and the "all caught up" state. **Matches** list. **Me** (pause profile, sign out). Safety centre. | **Overview**: KPIs, signup and report charts, "needs attention" list |
| Install | Manifest, icons, service worker with an offline page, push notification handler | — |

**Placeholders** (the screens exist, and the RPCs they need are already in the database):

- student app: onboarding screens (build step 2) and chat (step 4)
- admin dashboard: Reports, Users, Insights and Settings (step 5)

## How it fits together

- **Most screens fetch data in the browser.** They are client components that call Supabase RPCs, for example `getDailyFeed(getSupabase())` from `@campus/shared`. Row-level security in the database decides what each person can see, so there's no separate API layer to keep secure.
- **`proxy.ts`** (Next 16's new name for middleware) refreshes the session cookie on every request and sends signed-out visitors to `/welcome` or `/login`.
- **Design tokens** live in `packages/shared/src/theme.css`. Use the semantic classes such as `bg-surface`, `bg-card`, `text-ink` and `text-muted`, and dark mode works without extra code. Brand classes include `bg-coral`, `bg-sunny`, `bg-indigo`, `bg-mint`, `font-display` (Fredoka), `shadow-chunky-coral` and `animate-badge-bounce`.
- **Microcopy** is all in `packages/shared/src/copy.ts`.
- **Admin UI** uses shadcn/ui-style components in `apps/admin/components/ui`. Their CSS variables are mapped to the brand colours, so `pnpm dlx shadcn@latest add dialog` (or any other component) matches automatically.
- **Next 16 is configured with Cache Components on** (the new default). A client component that reads the URL (`usePathname`, `useSearchParams`) must sit inside `<Suspense>`, or the build fails. `TabBar` shows the pattern. Next 16 ships its docs in `node_modules/next/dist/docs/`, and they're worth reading because some APIs have changed.

## Deploying to Vercel

Create **three Vercel projects** from the same repo:

| Project | Root Directory | Environment variables |
|---|---|---|
| student | `apps/student` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (the public key only: without it, notifications can't be turned on) |
| admin | `apps/admin` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| web | `apps/web` | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_APP_URL`, and (once they exist) `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_TIKTOK_URL` |

Suggested addresses: the marketing site at `kupeed.<your domain>`, the student app at `app.kupeed.<your domain>`, the admin dashboard on its own address. The student app also serves the Terms, Privacy and Guidelines pages, and the marketing site links to them there.

These are `NEXT_PUBLIC_` values baked in at build time, so redeploy after changing one. Never put a service-role key or the VAPID private key in Vercel: the private key and `WEBHOOK_SECRET` belong in the `send-push` Edge Function's secrets.

Vercel detects pnpm and Turborepo automatically. Give the admin app its own domain, and consider Vercel's password protection on top of the staff login.

## Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | all apps in dev mode |
| `pnpm dev:web` | just the marketing site (localhost:3002) |
| `pnpm build` | production build of everything |
| `pnpm lint` / `pnpm typecheck` | lint and type checks |
| `pnpm db:types` | generates full Supabase types into `packages/shared/src/database.types.ts` (needs `supabase link`) |

## Next build steps

1. ~~Database schema and auth~~ ✓
2. **Profile setup screens:** photos → `profile-photos/{uid}/…` using `compressImage`, then basics, intent, stickers, prompts and privacy, then call `complete_onboarding()`
3. ~~Daily feed~~ ✓ (wired; it fills up once the daily cron runs)
4. **Chat:** the `messages` table, Supabase Realtime, conversation starters, sticker reactions and the safety menu (`unmatch`, `block_user`, `submit_report`)
5. **Admin:** the reports queue, users and insights
6. ~~Web push~~ ✓ (setup steps in `supabase/README.md`: keys, the `send-push` Edge Function, the migration and two Vault secrets). Then run the pilot.

## The marketing site and the waitlist (`apps/web`)

A static site: `pnpm --filter web build` exports plain HTML into `apps/web/out/`, then `scripts/strip-next-runtime.mjs` removes the framework's JavaScript from it. The page needs none: the FAQ is native `<details>` and the one interactive part, the waitlist form, is `apps/web/public/waitlist.js` (plain JavaScript, about 3 KB). Check it locally with `pnpm --filter web build && pnpm --filter web start`. All the wording lives in `packages/shared/src/landing-copy.ts`.

How a sign-up flows: the form posts to the **`waitlist` Edge Function**, which checks Cloudflare Turnstile, calls the database (`join_waitlist`, which only the service role can run, so the bot check can't be skipped) and sends the confirmation email with Resend. The link in that email opens `/confirm` on the marketing site, which confirms in the browser. Staff see counts and export the launch list in **Admin → Waitlist** (admins only; each export is audited).

Setup (details in `supabase/functions/waitlist/.env.example`):

1. Run `supabase/migrations/20261122000000_waitlist.sql`.
2. Create a **Cloudflare Turnstile** widget (it gives a site key and a secret key). Cloudflare's test keys work for local development.
3. Create a **Resend** account, verify your sending domain (SPF and DKIM), and make an API key.
4. Deploy the `waitlist` function (Dashboard → Edge Functions) with **Verify JWT off**, and set its secrets: `TURNSTILE_SECRET`, `RESEND_API_KEY`, `WAITLIST_FROM`, `SITE_URL`, `WAITLIST_HASH_SALT`.
5. Set the `apps/web` environment variables above in Vercel, and redeploy after changing any of them (they are baked in at build time).
