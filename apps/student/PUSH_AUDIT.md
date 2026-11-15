# Push notifications: audit

Scope: web push for the student PWA. Read: `public/sw.js`, `app/manifest.ts`, `packages/shared/src/push.ts`, `components/sw-register.tsx`,
`app/(app)/me/notifications-card.tsx`, `components/caught-up/countdown-card.tsx`, `supabase/functions/send-push/index.ts`,
`supabase/migrations/20261107000000_web_push.sql`, the `push_tokens` table and its policy in `20261105000000_init.sql`, `supabase/README.md`.

## What exists and works

- **VAPID web push end to end.** Public key in `NEXT_PUBLIC_VAPID_PUBLIC_KEY`; private key, subject and a webhook secret in the `send-push` function's secrets. The function checks its own shared secret (Verify JWT off).
- **Sending.** `send-push` uses `npm:web-push@3.6.7`, sends in batches of 25, and deletes a subscription on 404 or 410. Failures are logged by status and error message only, never content.
- **Triggers.** `messages` insert and `matches` insert call `push_call()` (pg_net), which sends only the row id. Cron: daily drop at 05:10 UTC (06:10 Lagos), announcements every 5 minutes. A failing push setup never blocks chat (`exception when others`).
- **Service worker.** `push` and `notificationclick` handlers (focus an open tab and navigate, else open a window), icon and monochrome badge (`/icons/badge-96.png` exists), `tag` per chat.
- **Client.** `enablePush` / `disablePush` / `syncPush`, called on every app open (`sw-register.tsx`), and `disablePush` on sign-out, account gate, year gate and delete-account. The key is validated before the permission prompt. iOS "not installed" is detected (`needs_install`).
- **Settings.** Me → Notifications: turn on or off for this device and four category toggles (`notify_daily_drop`, `notify_new_match`, `notify_messages`, `notify_announcements`), stored in `user_settings`.
- Banned accounts are skipped.

## What is broken or risky

1. **A shared phone can leak notifications to the wrong person.** `push_tokens.token` holds the whole subscription as JSON and is the upsert conflict key. If person A's session ended without a clean sign-out and person B signs in on the same phone, B's upsert tries to UPDATE A's row. RLS (`user_id = auth.uid()`) refuses it, so B's save fails and A's row stays. Result: B gets no pushes, and A's "New message" notifications keep arriving on B's phone. Needs a `security definer` register function that moves the endpoint to the current user.
2. **Names on the lock screen.** Message pushes use the sender's first name as the title, and match pushes put the other person's first name in the body. The spec says no names by default.
3. **Suspended accounts still get pushes.** Only `banned` is excluded.
4. **`renotify` is on whenever there is a tag**, so every message in a burst buzzes again. It should be off.
5. **Pushes for a chat the person is looking at.** The service worker never checks for a visible client, so an open chat still gets a notification.
6. **The soft prompt is not a prompt.** Notifications are asked for with a plain button in Me → Notifications and a "remind me" button in the caught-up countdown card. Nothing asks after the first match or after onboarding, there is no "Not now" with a 7-day pause, and no help for re-enabling after a block (a single sentence only).
7. **iPhone in Safari** gets one paragraph of text, not an "Add to Home Screen" guide.
8. **Direct table writes.** The browser upserts and deletes `push_tokens` directly (`FOR ALL` policy). CLAUDE.md rule 1 and the spec want RPCs.

## What is missing against the spec

| Spec item | Status |
|---|---|
| `push_tokens` columns: endpoint (unique), p256dh, auth, user_agent label, created_at, last_used_at | Missing. Today: `token` (JSON), `platform`, `last_seen_at`. |
| `register_push_subscription` / `remove_push_subscription` RPCs | Missing |
| Permission asked after first match or finishing onboarding, soft prompt, snooze 7 days, denied guide | Missing |
| iPhone Home Screen guide | Missing (text only) |
| Events: verification approved or needs attention, connection request, report update | Missing (only message, match, daily, announcement) |
| New match / new message / daily picks wording | Differs ("Kupeed struck!", sender name, "Your people for today are here") |
| Daily picks at 07:30 Lagos | Sent 06:10 Lagos |
| Per-category toggles | Partial: matches, messages, daily, announcements. No connection, verification or report category. |
| Quiet hours (default 23:00–07:00 Lagos, adjustable) | Missing |
| "Show message previews" setting (off by default) | Missing |
| "Send me a test notification" | Missing |
| Status line: On for this device / Blocked / Add to Home Screen | Partial (text only, no test, no Home Screen guide) |
| Service worker version bump | `shell-v1`. A changed `sw.js` is picked up (`updateViaCache: none`), but the cache name should change so old shells are dropped. |
| No pushes to suspended or banned users | Banned only |
| No marketing or "someone liked you" pushes | Respected today. Keep it. |

## Constraints that shape the fix

- **Message text never goes into a push** (CLAUDE.md rule 24: `messages_decrypt` may only be called by `message_json`, `get_my_matches`, `get_couple_home` and `submit_report`, and no function may expose message text). So "Show message previews" can only mean the sender's first name in the title. It cannot mean the message.
- **No "someone likes you".** Connection-request pushes say "Someone wants to connect", never a name. They go to people who turned on finding by handle and were asked for something, not to anyone else.
- **Legal and privacy.** Push is a service notification, not marketing. Keep it that way: the existing `notify_announcements` category is safety updates only.

## Plan

1. **Migration `20261128000000_push_subscriptions.sql`:** add `endpoint`, `p256dh`, `auth`, `user_agent`, `last_used_at` to `push_tokens`, back-fill them from the existing JSON, unique on `endpoint`. Remove direct client access. Add `register_push_subscription` (moves the endpoint to the caller) and `remove_push_subscription`. Add `user_settings` columns: `notify_connections`, `notify_updates`, `quiet_hours_enabled/start/end`, `show_message_previews`. Add triggers for connection requests, verification status changes and report status changes. Re-time the daily cron.
2. **`send-push`:** one `send()` path that applies category, quiet hours, suspended/banned, previews and tags. New handlers for connection request, verification and report update. Keep `npm:web-push` (already deployed). Add a `test` action that an authenticated student can call for themselves.
3. **Service worker:** `renotify` off, skip when the chat is open in a visible client, per-kind tags, version bump, fallback URL.
4. **Client:** subscription saved through the RPCs on every open, removed on sign-out, a soft prompt after the first match and after onboarding (with the 7-day snooze), the iOS guide, the blocked guide, and a rebuilt Me → Notifications (master toggle, categories, quiet hours, previews, test button, status line).
5. **Tests:** SQL tests in the local Postgres harness (the register and remove RPCs, the same endpoint moving between users, triggers, quiet hours, suspended); function tests with a fake web-push (categories, quiet hours, previews, 410 cleanup, no message text anywhere); service-worker tests in headless Edge for tag/renotify and the open-chat check.
6. **What can't be tested from the build machine:** real delivery on Android Chrome, desktop Chrome and an iPhone Home Screen app. A step-by-step device checklist will be added at the end of this file.

## Status after the fix

Built (see the plan above): migration `20261128000000_push_subscriptions.sql`, the rewritten `send-push` function, `sw.js` (cache `shell-v2`), the client library, the soft prompt, the iPhone guide, and the rebuilt Me → Settings → Notifications screen.

Checked automatically (local Postgres and a fake web-push, not real delivery):
- register / remove, the device moving between people, the ten-device limit, the table being closed to students, and the old JSON subscriptions being moved into the new columns;
- every toggle, quiet hours (inside, outside, wrapping midnight, off), suspended, lapsed-suspension and banned accounts, and previews on and off;
- the events for message, match (who is told), connection request, verification (approved or needs attention) and report, and that none carry message text or, for a connection request, a name;
- triggers calling with only a row id, and not firing when nothing changed;
- the function end to end: wrong secret, no secret, CORS, library self-check pass and fail, 404 and 410 cleanup, a 403 (VAPID hint), an error with no status (library hint), no names, text or endpoints in any log, the test button (own devices only, refused sign-ins, five an hour, no device), the daily picks job;
- the service worker: the message for an open and visible chat is skipped, `renotify` off, tags group a chat, a click focuses or opens the right screen and never another site, the cache rename removes the old shell.

## Device checklist (you do these; they need real devices)

Turn on **Me → Settings → Notifications** on each, tap **Send me a test notification**, and check that it arrives.

1. **Android Chrome, in the browser tab.** Sign in, finish setup or get a match: the soft question appears a few seconds later. Tap Not now (it should not come back for 7 days). Then turn on in Settings: the browser prompt appears only now. Send a message from a second account: a notification "New message from a match" arrives, with no name and no text. Tap it: it opens that chat.
2. **Android Chrome, installed** (Add to Home screen). Repeat the above. Check the small monochrome badge icon.
3. **Desktop Chrome.** Same, and keep the chat open in a visible tab: a new message must NOT show a notification. Switch to another tab: it must.
4. **iPhone, in Safari (not installed).** The soft question shows the Add to Home Screen steps, not a permission prompt. Settings shows the same guide.
5. **iPhone, from the Home Screen (iOS 16.4 or newer).** Turn on, test, then send a message from another account. Tap the notification: the app opens that chat.
6. **Quiet hours.** Set quiet hours around the current time, send a match or message: nothing arrives. Approve a verification (admin): the "You're verified" notification still arrives.
7. **Sign out.** Sign out, then send that account a message: nothing arrives on this device. Sign in as someone else on the same phone and turn notifications on: the first account's messages must not arrive.
8. **Expired subscription.** Turn off notifications for the site in the browser's settings, send a message: after the send, that device's row is gone from `push_tokens`.
9. **Previews.** Turn on Show message previews: the title becomes "New message from <first name>". Never the message text.
10. **Denied.** Block notifications in the browser, reload Settings: it says Blocked in browser settings and explains how to undo it, and the soft question never appears.
