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
4. Deploy the `waitlist` function (Dashboard → Edge Functions) with **Verify JWT off**, and set its secrets: `TURNSTILE_SECRET`, `RESEND_API_KEY`, `WAITLIST_FROM`, `SITE_URL`, `WAITLIST_HASH_SALT`, and optionally `APP_URL` (the student app, linked from the welcome email). Sign-ups get a thank-you + confirm email, then a welcome email once they confirm (`20261126000001_waitlist_welcome.sql`). Admin → Waitlist lists the people (filter by status, school, year; search; 50 a page; opening it is audited with counts, never addresses: `20261126000003_waitlist_list.sql`). Admin → Waitlist → "Send an email to the waitlist" sends a customised email (subject, message with {school} and {year}, optional https button) to confirmed people, filtered by school and year level: a test to yourself first, then batches of 40, nobody twice, unsubscribers skipped, each campaign in the audit log (`20261126000002_waitlist_campaigns.sql`; the `waitlist` function must be redeployed). Admin → Waitlist can send the confirmation to people who signed up while emails were paused (40 at a time; Resend's free plan allows about 100 emails a day).
5. Set the `apps/web` environment variables above in Vercel, and redeploy after changing any of them (they are baked in at build time).

## Security checklist

Do these before real students sign up. The ticks are yours to give; none of them can be done from the code.

**Accounts**
- [ ] Two-factor login on **Supabase**, **Vercel** and **GitHub** (an authenticator app, not SMS), for everyone with access. Also on **Cloudflare** and **Resend**.
- [ ] Every admin and safety lead on Kupeed's own admin dashboard uses two-factor login too.
- [ ] Nobody shares a login. Remove people's access the day they stop working on Kupeed.

**Keys and secrets**
- [ ] The Supabase **service_role** key lives only inside Edge Functions (Supabase injects it there for you). It is never in Vercel, never in a `NEXT_PUBLIC_` variable, never in the repository and never in chat. The apps use only the publishable key.
- [ ] The three Vault keys exist (`email_hash_key`, `moderation_key`, `messages_key`): run `supabase/setup_vault_keys.sql` once, before `20261123000000_data_protection.sql` and `20261124000000_encrypted_messages.sql` (running it again later only adds a missing key), and check with `supabase/launch_check.sql` (query 10). Nobody, including you, needs to see them.
- [ ] Other secrets (VAPID private key, `WEBHOOK_SECRET`, Turnstile secret, Resend key, `WAITLIST_HASH_SALT`) are only in Supabase secrets or Vercel's environment settings.

**Backups**
- [ ] **Point-in-time recovery** is on (Supabase → Project Settings → Add-ons → Point in Time Recovery; it is a paid add-on and needs the Pro plan). Do a test restore into a scratch project once, so you know it works before you need it.

**What the Vault keys protect, and what they don't**

`email_hash_key` scrambles emails where we only compare them (the ban list, "hide this email"). `moderation_key` locks report details, frozen chats, frozen profiles, a couple's frozen notes and captions, and verification reviewer notes. `messages_key` locks the words of every chat message. Chats are encrypted at rest, not end to end: the server decrypts a message to show it to the two people in the chat, and no staff screen shows chat text. If someone gets a copy of the database or a backup, they get unreadable data. The keys live in the same database, so anyone who can already run SQL as the database owner could still read them. That is why the dashboard role list matters, and why every opening of a report's evidence is written to the audit log (`get_report_evidence`).

### Rotating the keys

Rotate on a schedule you can keep (once a year is plenty), and **straight away** if you think a key or a database backup has leaked, or when someone with SQL access leaves.

**`moderation_key`** (clean, nothing is lost). Run this in the SQL editor as ONE script. It makes a new key, re-encrypts everything with it, then swaps it in. If anything fails, nothing changes:

```sql
do $$
declare
  v_old text := public.data_key('moderation_key');
  v_new text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  update public.reports
     set details_enc = extensions.pgp_sym_encrypt(extensions.pgp_sym_decrypt(details_enc, v_old), v_new, 'cipher-algo=aes256')
   where details_enc is not null;
  update public.report_evidence set
    messages_enc         = case when messages_enc is null then null
      else extensions.pgp_sym_encrypt(extensions.pgp_sym_decrypt(messages_enc, v_old), v_new, 'cipher-algo=aes256') end,
    reported_profile_enc = case when reported_profile_enc is null then null
      else extensions.pgp_sym_encrypt(extensions.pgp_sym_decrypt(reported_profile_enc, v_old), v_new, 'cipher-algo=aes256') end,
    couple_enc           = case when couple_enc is null then null
      else extensions.pgp_sym_encrypt(extensions.pgp_sym_decrypt(couple_enc, v_old), v_new, 'cipher-algo=aes256') end;
  update public.verification_requests
     set reviewer_note_enc = extensions.pgp_sym_encrypt(extensions.pgp_sym_decrypt(reviewer_note_enc, v_old), v_new, 'cipher-algo=aes256')
   where reviewer_note_enc is not null;
  perform vault.update_secret((select id from vault.secrets where name = 'moderation_key'), v_new);
end $$;
```

Then open a report in the admin dashboard and confirm its evidence still shows. Never delete and re-create the Vault secret by hand: everything already locked would become unreadable.

**`messages_key`** (clean, nothing is lost, but it touches every message, so do it when the app is quiet). Run it as ONE script. It makes a new key, re-encrypts every message with it, then swaps it in. If anything fails, nothing changes. For a very large table, run it overnight:

```sql
do $$
declare
  v_old text := public.data_key('messages_key');
  v_new text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  update public.messages
     set body_enc = extensions.pgp_sym_encrypt(extensions.pgp_sym_decrypt(body_enc, v_old), v_new, 'cipher-algo=aes256')
   where body_enc is not null;
  perform vault.update_secret((select id from vault.secrets where name = 'messages_key'), v_new);
end $$;
```

Then open a chat in the student app and confirm the messages still show. As with the other keys, never delete and re-create the secret by hand.

**`email_hash_key`** (a hash can't be turned back into an email, so rotating has a cost). After a new key, the ban list and "hide this email" entries made with the old key stop matching. Only the ones whose account still exists can be rebuilt. People you banned whose accounts were deleted, and hide-by-email entries for people who haven't joined, are lost. So rotate it only when you must. To do it, update the secret:

```sql
select vault.update_secret((select id from vault.secrets where name = 'email_hash_key'), encode(extensions.gen_random_bytes(32), 'hex'));
```

then rebuild what can be rebuilt using section 3 ("Re-key what already exists") of `supabase/migrations/20261123000000_data_protection.sql` as a model.

**The other keys:** if the service_role or publishable key leaks, roll it in Supabase → Project Settings → API, then redeploy every Edge Function and Vercel project. Rotate the Turnstile secret and the Resend key in their own dashboards and update the Supabase secrets.

## Campuses, campus representatives and invite codes

Kupeed runs school by school. Each school is a **campus** with a status: *requested* and *setting up* (nobody can sign up; they use the waitlist), *pre-launch* (invite codes work, students finish their profiles and stay hidden), *live*, or *paused* (everyone there is hidden and chats are on hold, with a calm notice). Run these four migrations in order after the earlier ones, then check with `supabase/launch_check.sql`:

1. `20261125000000_multi_campus_enums.sql` (run on its own first: it adds two enum values)
2. `20261125000001_multi_campus.sql`
3. `20261125000002_campus_admin.sql`
4. `20261125000003_waitlist_schools.sql`

Run `supabase/seed.sql` only on a brand-new project (it now creates Nile as a live campus).

**How students get in for now (no ID upload, no emailed code):**
1. In Supabase → Authentication → Sign In / Providers → Email, switch **Confirm email** off. Sign-up then needs no emailed code.
2. In the student app's Vercel project set `NEXT_PUBLIC_EMAILS_ENABLED=false` (password reset says it is paused) and `NEXT_PUBLIC_SITE_URL` to the marketing site, then redeploy.
3. A student signs up with their email, a password and an **invite code** from their campus representative. The code puts them at that campus and marks them verified.

**Adding a campus and its representative:**
1. A would-be ambassador fills in `/ambassadors` on the website, or you add the campus yourself in Admin → Campuses.
2. Admin → Campuses → Applications → **Create campus** (it starts as *Setting up*, with the halls and courses they listed). Fill in its details, courses and halls, then set it to *Pre-launch* or *Live*.
3. Create the representative's login: Supabase → Authentication → Users → **Add user** (email and password, tick "Auto Confirm"; no email is sent). Then Admin → Settings → Team → add them by that email as a **Campus rep**, and tick their campus.
4. They sign in to the admin dashboard and make invite codes under Campuses → Invite codes.

A campus representative can edit their campus's details, halls, courses, spots, events and questions, make and revoke invite codes, see counts and a limited student view, and see their campus's reports (opening evidence is logged). They can assign a report to themselves, warn, dismiss or escalate; suspending, banning and removing photos are for the safety team. Ask each representative to use two-factor login and to agree to keep what they see confidential.

**When you can send email again:** switch **Confirm email** back on, set `NEXT_PUBLIC_EMAILS_ENABLED=true`, and in Admin → Waitlist turn **confirmation emails** on. Waitlist sign-ups saved while it was paused stay as pending (they are not deleted).

**Ambassador form and waitlist school list:** both talk to the `waitlist` Edge Function. Redeploy it (Verify JWT off), because it gained `GET ?action=schools` and `action: "apply"`.
