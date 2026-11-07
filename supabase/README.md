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

Students get a notification for a new message, a new match, their daily people, and announcements. It's standard web push (VAPID), sent by the `send-push` Edge Function and triggered by the database. Message notifications carry the sender's first name and never the message text.

**One-time setup** (no CLI needed):

1. **Make the keys.** Run `npx web-push generate-vapid-keys` in a terminal. The *public* key goes in the student app; the *private* key goes only into the function's secrets below. Never commit or paste the private key anywhere else.
2. **Deploy the function.** Dashboard → Edge Functions → *Deploy a new function* → *Via Editor*. Name it `send-push` and paste the contents of `supabase/functions/send-push/index.ts`. Then open the function's settings and switch **Verify JWT off**: the function checks its own shared secret instead.
3. **Add its secrets.** Edge Functions → Secrets:
   - `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` from step 1
   - `VAPID_SUBJECT`: `mailto:` plus a real contact email
   - `WEBHOOK_SECRET`: a long random string, for example `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
4. **Run the migration** `migrations/20261107000000_web_push.sql` in the SQL editor.
5. **Give the database the function's address and the same secret.** In the SQL editor (use your own project ref and the `WEBHOOK_SECRET` value from step 3):
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-push', 'push_function_url');
   select vault.create_secret('<the WEBHOOK_SECRET value>', 'push_webhook_secret');
   ```
6. **Tell the student app the public key.** In `apps/student/.env.local` add `NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key>` and restart `pnpm dev`.

Until step 5 is done, the database does nothing about notifications and chat is unaffected. To change a Vault secret later, use Dashboard → Vault.

**Testing:** open the student app, go to **Me → Notifications → Turn on notifications** and allow the prompt, then send yourself a message from a second account. Browsers only allow push on `localhost` or HTTPS. On iPhone the app must be added to the Home Screen first.

**What reaches who:** a switch in Me → Notifications decides each kind per student (`user_settings`). Banned accounts get nothing. A device the browser reports as gone (uninstalled, permission removed) is deleted from `push_tokens` automatically.

## Typing indicator

The chat's three-dot "typing" indicator travels on a **private Realtime broadcast channel** named `typing:<match id>`: nothing is stored and no message text is ever sent on it. Run `migrations/20261108000000_typing_realtime.sql` to allow it. The policies let only the two people in an active match join their own channel, using the same `is_match_member()` check the chat already relies on.

It is optional. Without the migration, joining the channel is refused, the dots never appear, and chat works exactly as before.

## Scheduled jobs (pg_cron, UTC)

| Job | When | What it does |
|---|---|---|
| `generate_daily_suggestions()` | 05:00 (06:00 Lagos) | Picks 3 suggestions per student using shared interests, intent, course and recent activity, with a cap on how often one person is shown per day |
| `expire_quiet_matches()` | hourly | Ends matches where nobody said hi within 7 days |
| `lift_expired_suspensions()` | every 10 min | Restores suspended accounts when the suspension ends |
| `push_call({job: daily_drop})` | 05:10 (06:10 Lagos) | Notifies students whose daily people are ready |
| `push_announcements_if_due()` | every 5 min | Sends announcements whose time has come (and marks them sent) |

## When you add new functions

Function permissions are switched off by default for new functions. After creating one, run `grant execute on function … to authenticated` explicitly (and check its role inside the function if it's admin-only).
