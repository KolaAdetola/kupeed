# Kupeed · Supabase backend

These files set up the database for the MVP: tables, privacy rules (row-level security), server functions (RPCs) for the app and admin dashboard, storage buckets and scheduled jobs.

```
supabase/
  migrations/20261105000000_init.sql   ← schema, RLS, RPCs, storage, cron
  seed.sql                             ← campus, stickers, prompts, report reasons, settings
```

## Set up

1. Create the Supabase project and turn on **pg_cron** (Database → Extensions).
2. `supabase link --project-ref <ref>` then `supabase db push`, and run `seed.sql` once.
3. In `seed.sql`, replace the placeholders: the school email domain, the halls and the courses.
4. Auth → Providers → Email: keep **Confirm email** on and set the minimum password length to 8. Then put `{{ .Token }}` in the **Confirm signup**, **Reset password** and **Magic Link** email templates so people get a 6-digit code instead of a link. (Students use a password; the code is only for confirming a new account and for resetting a password. Moderators sign in to the admin dashboard with a code.) Ready-made plain templates, with the subject line for each, are in `supabase/email-templates/`: paste each into its template. Short, link-free emails are far less likely to land in spam.
5. Sign up with your own account, then make yourself the first admin:
   `insert into public.staff (user_id, role, display_name) values ('<your auth uid>', 'admin', 'Kola');`
6. Generate types for the app and dashboard: `supabase gen types typescript --linked > types/supabase.ts`.

## How verification works

| Route | What happens |
|---|---|
| School email | Student signs in with an OTP to their school email. When the address is confirmed, a trigger marks them **verified** (subdomains count too). |
| Student ID | Student signs in with any email, uploads to `student-ids/{uid}/…`, then calls `submit_id_verification(path)`. Status becomes **pending** until a moderator calls `review_verification`. |

Nobody shows up in a feed until they are **verified, 18+, onboarded, not paused and in good standing**.

## What the app calls

Students can read and write their own rows directly: `profiles` (only the editable columns), `profile_private.birth_date`, `profile_photos`, `profile_interests`, `profile_prompts`, `user_settings`, `push_tokens`, `messages` (insert), `message_reactions` and `user_notices.read_at`. Everything else goes through an RPC:

| Screen | RPC |
|---|---|
| Finish profile | `complete_onboarding()` → `{ok, missing[]}` |
| Verification status | `submit_id_verification(path)`, `get_my_verification()` |
| Today | `get_daily_feed()` → `{state: ready \| caught_up \| not_eligible, cards[]}` |
| See more | `get_profile_card(user_id)` |
| Interested / Pass | `record_decision(user_id, 'interested' \| 'pass')` → `{matched, match_id, other}` (confetti when `matched`) |
| Matches | `get_my_matches()`, `mark_read(match_id)`, `unmatch(match_id)` |
| Safety | `block_user`, `unblock_user`, `get_blocked_users`, `hide_by_email`, `hide_user`, `unhide`, `get_my_hidden` |
| Report | `submit_report(...)` → `{ref}` (freezes the chat as evidence and blocks by default), `get_my_reports()` |

Chat uses Realtime: subscribe to `postgres_changes` on `messages` filtered by `match_id`. RLS makes sure each student only receives their own conversations.

**Photos:** compress on the phone before uploading (about 1080px wide, WebP at roughly 70% quality, plus a 320px thumbnail). Upload to `profile-photos/{uid}/{uuid}.webp`, then insert a `profile_photos` row. The feed returns storage paths, so request signed URLs for a whole batch at once with `createSignedUrls`. The storage rules only let you view photos of people you're allowed to see.

## What the admin dashboard calls

`admin_overview`, `admin_safety_insights`, `admin_search_users`, `admin_user_detail`, `review_verification`, `assign_report`, `moderate_report`, `moderate_user`, `remove_photo`. Staff can also read reports, report evidence, the verification queue and the audit log directly. Each RPC checks the moderator's role and writes to `moderation_actions`, which nobody can edit afterwards (append-only).

Moderators **cannot** read chats. They only see the messages saved with a report at the moment it was filed.

## Still to build outside SQL (Edge Functions)

- **Paging the on-call moderator:** a webhook on new `reports` where the category has `page_on_call` set. Send email with Resend and a push.
- **ID image cleanup** is built: the `send-push` function's `purge_id_images` job (scheduled daily by `20261121000000_launch_hardening.sql`) deletes the files and records it. Redeploy `send-push` after pulling this.
- **Account deletion:** call `auth.admin.deleteUser` with the service role. The user's data cascades away; reports and the audit log are kept with the user removed.
- **Adding a school email after signing up with a personal one:** update the auth email so Supabase sends a confirmation, and the trigger verifies them once it's confirmed.

## Web push (notifications)

Students get a notification for a new match, a new message, new picks (one morning push at 07:30 Lagos, and one when the next batch unlocks for students waiting on it), a connection request, a verification result and a report result. It's standard web push (VAPID), sent by the `send-push` Edge Function and triggered by the database. No notification carries what anyone wrote. By default nothing personal is on a lock screen ("New message from a match"); with **Show message previews** on, only the other person's first name is added. Match, message, connection and daily-picks notifications are **dropped** during the student's quiet hours (default 23:00 to 07:00 Lagos, adjustable); verification and report results still go. Suspended and banned students get nothing. Wording lives in the function (`wording()` in `supabase/functions/send-push/index.ts`).

**One-time setup** (no CLI needed):

1. **Make the keys.** In a terminal, in any folder: `npx web-push generate-vapid-keys`. It prints a public key and a private key. Keep that window open for steps 3 and 6.
2. **Deploy the function.** Dashboard → Edge Functions → *Deploy a new function* → *Via Editor*. Name it `send-push` and paste the contents of `supabase/functions/send-push/index.ts`. Open the function's settings and switch **Verify JWT off**: the function checks its own secret (for the database) or the student's sign-in (for the test button).
3. **Add its secrets** (Edge Functions → Secrets). These live ONLY here, never in Vercel, a `.env` file or the code:
   - `VAPID_PUBLIC_KEY`: the public key from step 1
   - `VAPID_PRIVATE_KEY`: the private key from step 1
   - `VAPID_SUBJECT`: `mailto:support@kupeed.com.ng` (use an address that really receives mail; push services may use it to contact you)
   - `WEBHOOK_SECRET`: a long random string, for example `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
4. **Run the migrations** in the SQL editor, in order: `20261107000000_web_push.sql`, then `20261128000000_push_subscriptions.sql` (it needs `20261127000001_connection_requests.sql` first).
5. **Give the database the function's address and the same secret.** In the SQL editor (your own project ref, and the `WEBHOOK_SECRET` value from step 3):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-push', 'push_function_url');
   select vault.create_secret('<the WEBHOOK_SECRET value>', 'push_webhook_secret');
   ```
6. **Tell the student app the public key.** Vercel → the **student** project → Settings → Environment Variables: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` = the **public** key from step 1, for Production (and Preview if you test there). Redeploy: `NEXT_PUBLIC_` values are baked in at build time. For local use, put it in `apps/student/.env.local` and restart `pnpm dev`.

| Value | Where it goes |
|---|---|
| Public key | Supabase Edge secret `VAPID_PUBLIC_KEY` **and** Vercel (student project) `NEXT_PUBLIC_VAPID_PUBLIC_KEY` |
| Private key | Supabase Edge secret `VAPID_PRIVATE_KEY` only |
| `mailto:support@kupeed.com.ng` | Supabase Edge secret `VAPID_SUBJECT` |
| Webhook secret | Supabase Edge secret `WEBHOOK_SECRET` **and** Vault secret `push_webhook_secret` |
| Function address | Vault secret `push_function_url` |

If you ever change the VAPID keys, update both places and redeploy the student app. Devices saved under the old key are replaced the next time the app opens.

Until step 5 is done, the database does nothing about notifications and chat is unaffected. To change a Vault secret later, use Dashboard → Vault.

**Is the library working?** The function checks that `npm:web-push` can encrypt and sign a notification in the Edge runtime the first time it answers a request, and logs `library check OK` or `LIBRARY CHECK FAILED`. You can also run it on demand: `curl -X POST <function url> -H "x-webhook-secret: <WEBHOOK_SECRET>" -H "content-type: application/json" -d '{"job":"selftest"}'` and read `{"ok":true}`. When a send fails, the logs (Edge Functions → send-push → Logs) say whose fault it is:
- `PUSH SERVICE REJECTED ... HTTP <status>`: the browser vendor's push service answered, so the library works. 401 or 403 means the VAPID keys don't match (check step 3 against step 6); 404 and 410 just remove the dead device.
- `LIBRARY OR NETWORK ERROR ...`: no HTTP answer came back. If **every** send logs this, the library isn't working in this runtime (run the selftest); if only some do, it's the network.
- Logs never contain names, message text or full push addresses.

**Testing:** Me → Settings → Notifications → turn on (allow the prompt), then **Send me a test notification**. For the real thing, send yourself a message from a second account. Browsers only allow push on `localhost` or HTTPS. On iPhone the app must be added to the Home Screen first (iOS 16.4 or newer).

**What reaches who:** the toggles in Me → Notifications decide each kind per student (`user_settings`: daily picks, matches, messages, connection requests, updates and safety), plus quiet hours and previews. The database (`push_recipients`) applies them, so the rules are tested in one place. A device the push service reports as gone (404 or 410) is deleted from `push_tokens` automatically. Devices are saved and removed only through `register_push_subscription` and `remove_push_subscription`; a phone that changes hands moves to whoever is signed in.

## Suggestion batches

Picks are built when a student needs them, in paced batches, instead of one build at 05:00 UTC. Three settings in **Admin → Settings → Rules** control it: *People per batch* (default 5), *Hours between batches* (4) and *Most batches per student per day* (4, counted per Lagos day), so nobody sees more than their product per day. Run `migrations/20261129000000_suggestion_batches.sql` (after the push migration), then redeploy `send-push`. The migration removes the `daily-suggestions` and `push-daily-drop` cron jobs and adds `push-morning-picks` (07:30 Lagos), `push-new-picks` (every 15 minutes) and `suggestion-housekeeping`. **Admin → Insights → Suggestion pacing** shows the average batches used per active student per day, how many reach the cap (raise the cap if many do), and how often feeds come back empty and why (if "nobody new was available" is high, the pool is too small for these numbers: you need more students, not more batches).

## Typing indicator

The chat's three-dot "typing" indicator travels on a **private Realtime broadcast channel** named `typing:<match id>`: nothing is stored and no message text is ever sent on it. Run `migrations/20261108000000_typing_realtime.sql` to allow it. The policies let only the two people in an active match join their own channel, using the same `is_match_member()` check the chat already relies on.

It is optional. Without the migration, joining the channel is refused, the dots never appear, and chat works exactly as before.

## Scheduled jobs (pg_cron, UTC)

| Job | When | What it does |
|---|---|---|
| *(none: suggestions are built on demand)* | when a student opens Today | `get_my_feed()` builds a paced batch (see Suggestion batches below) |
| `expire_quiet_matches()` | hourly | Ends matches where nobody said hi within 7 days |
| `lift_expired_suspensions()` | every 10 min | Restores suspended accounts when the suspension ends |
| `push_call({job: morning_picks})` | 06:30 (07:30 Lagos) | One push for students with no batch yet today (outside the default quiet hours) |
| `push_call({job: new_picks})` | every 15 min | "Your new picks are ready", only to students who finished a batch whose next one just unlocked (once per batch, at most 2 a day) |
| `suggestion_housekeeping()` | 03:10 | Trims the batch ledger and push log |
| `push_announcements_if_due()` | every 5 min | Sends announcements whose time has come (and marks them sent) |

## When you add new functions

Function permissions are switched off by default for new functions. After creating one, run `grant execute on function … to authenticated` explicitly (and check its role inside the function if it's admin-only).
