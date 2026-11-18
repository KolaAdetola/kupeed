// =====================================================================
// send-push · Supabase Edge Function (Deno)
//
// Sends web push notifications. It is called by the database, never by the app, with one exception: the signed-in student's
// "Send me a test notification" button.
//   • triggers: a new message, match, connection request; a verification or report that changed status
//   • pg_cron: the 07:30 Lagos "picks are ready" push, the 15-minute "new picks are ready" push, announcements, and the
//     once-ever "Add a photo" nudge (every 30 minutes, job photo_nudge)
// See supabase/migrations/20261107000000_web_push.sql and 20261128000000_push_subscriptions.sql.
//
// The DATABASE decides who may be told and when (push_recipients: the person's toggle, quiet hours, account standing).
// This function only turns an event into words and sends it. Quiet hours DROP match, message, daily and connection pushes;
// verification and report results still go.
//
// Requests from the database carry the shared secret in x-webhook-secret. A test request carries the student's own sign-in
// (Authorization: Bearer ...). Deploy with "Verify JWT" switched OFF: the secret and the sign-in are checked here.
//
// Secrets (Dashboard → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY   VAPID_PRIVATE_KEY   VAPID_SUBJECT (mailto:you@example.com)   WEBHOOK_SECRET
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
//
// Privacy: no notification carries what anyone wrote, and nothing personal appears on a lock screen unless the student turned
// "Show message previews" on, and then only the other person's first name. Logs hold status codes and error names, never
// content, endpoints or names.
//
// Wording lives here, not in packages/shared, because Edge Functions are deployed on their own.
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "";

const CONFIGURED = Boolean(
  SUPABASE_URL && SERVICE_KEY && WEBHOOK_SECRET && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT,
);
if (CONFIGURED) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

// The service role bypasses row-level security: this function reads other people's subscriptions, which no student client may ever do.
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

type Kind = "match" | "message" | "daily" | "connection" | "verification" | "report" | "announcement" | "test";
type Payload = { title: string; body: string; url: string; tag: string; kind: Kind; matchId?: string };
type Device = { user_id: string; endpoint: string; p256dh: string; auth: string; previews: boolean };
type Outcome = { sent: number; removed: number; failed?: number; skipped?: string };
type Event = {
  kind: Kind;
  to: string[];
  match_id?: string;
  names?: Record<string, string | null>;
  outcome?: "approved" | "attention";
};

const CAMPUS_TIMEZONE = "Africa/Lagos";
const PAGE = 1000; // PostgREST returns at most 1000 rows per request
const USERS_PER_BATCH = 100;
const SENDS_AT_ONCE = 25;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// ---- helpers -----------------------------------------------------------------

/** Compares two strings without leaking, through timing, how much of the secret matched. */
function safeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function hostOf(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return "unknown";
  }
}

// ---- is the library working in this runtime? ----------------------------------------
// Builds (but doesn't send) an encrypted push for a throwaway subscription. If web-push can't run here (missing crypto,
// a Deno incompatibility), this fails with the real reason, which tells you the LIBRARY is the problem and not a browser's
// push service. It runs once when the function first answers a request, and on demand with {"job": "selftest"}.
let libraryChecked: { ok: boolean; error?: string } | null = null;
async function libraryCheck(): Promise<{ ok: boolean; error?: string }> {
  if (libraryChecked) return libraryChecked;
  try {
    const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    const sub = {
      endpoint: "https://push.example.invalid/selftest",
      keys: { p256dh: b64url(raw), auth: b64url(crypto.getRandomValues(new Uint8Array(16))) },
    };
    const details = await webpush.generateRequestDetails(sub, JSON.stringify({ selftest: true }), { TTL: 60 });
    if (!details?.body || !details?.headers?.Authorization) throw new Error("web-push returned an incomplete request");
    libraryChecked = { ok: true };
    console.log("[send-push] library check OK: web-push can encrypt and sign a notification in this runtime.");
  } catch (e) {
    libraryChecked = { ok: false, error: `${(e as Error).name}: ${(e as Error).message}` };
    console.error(
      `[send-push] LIBRARY CHECK FAILED: ${libraryChecked.error}. npm:web-push is not working in this runtime, so no notification can be sent. This is NOT a problem with any browser or subscription.`,
    );
  }
  return libraryChecked;
}

/**
 * Sends to one device. "gone" means the browser's push service says it no longer exists (404 or 410), so we forget it.
 * Failures are logged so you can tell WHERE it went wrong:
 *   - a status code (401, 403, 413, 429, 5xx): the browser vendor's push service answered, so the library works;
 *   - no status code: the request never got an answer: the library failed to build it, or the network is down.
 */
async function sendOne(d: Device, body: string): Promise<"sent" | "gone" | "failed"> {
  try {
    await webpush.sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, body, {
      TTL: 60 * 60 * 24,
      urgency: "normal",
    });
    return "sent";
  } catch (e) {
    const err = e as { statusCode?: number; name?: string; message?: string; body?: string };
    const status = err.statusCode;
    if (status === 404 || status === 410) return "gone";
    const host = hostOf(d.endpoint);
    if (typeof status === "number") {
      const hint =
        status === 401 || status === 403
          ? " The push service rejected our VAPID keys: check that VAPID_PUBLIC_KEY here is the same key as NEXT_PUBLIC_VAPID_PUBLIC_KEY in the student app, that the private key matches it, and that VAPID_SUBJECT is a mailto: address. A device saved under an older key also gets this until the app is opened again."
          : status === 413
            ? " The payload was too large."
            : status === 429
              ? " The push service is rate limiting us."
              : "";
      console.error(
        `[send-push] PUSH SERVICE REJECTED the notification: HTTP ${status} from ${host}. The library worked (it built and sent the request); the browser vendor's push service refused it.${hint} Detail: ${truncate(String(err.body ?? ""), 160)}`,
      );
    } else {
      console.error(
        `[send-push] LIBRARY OR NETWORK ERROR sending to ${host}: ${err.name ?? "Error"}: ${truncate(String(err.message ?? ""), 200)}. No HTTP status came back, so the push was never answered. If EVERY send logs this, npm:web-push is not working in this runtime (call this function with {"job": "selftest"} to check). If only some do, it is the network.`,
      );
    }
    return "failed";
  }
}

/** Sends one notification per device (the wording can depend on that person's previews setting), then tidies up. */
async function deliver(devices: Device[], payloadFor: (d: Device) => Payload): Promise<Outcome> {
  if (devices.length === 0) return { sent: 0, removed: 0 };
  let sent = 0;
  let failed = 0;
  const gone: string[] = [];
  const delivered: string[] = [];

  for (const group of chunk(devices, SENDS_AT_ONCE)) {
    const results = await Promise.all(
      group.map((d) => {
        const p = payloadFor(d);
        return sendOne(d, JSON.stringify({ ...p, body: truncate(p.body, 160) }));
      }),
    );
    results.forEach((r, i) => {
      if (r === "sent") {
        sent++;
        delivered.push(group[i].endpoint);
      } else if (r === "gone") gone.push(group[i].endpoint);
      else failed++;
    });
  }

  if (gone.length) {
    const { error } = await db.rpc("push_forget", { p_endpoints: gone });
    if (error) console.error("[send-push] could not remove dead devices:", error.message);
  }
  if (delivered.length) await db.rpc("push_touch", { p_endpoints: delivered });
  return { sent, removed: gone.length, failed };
}

/** The devices the database says may be told this kind of thing right now. */
async function recipients(kind: Kind, users: string[]): Promise<Device[]> {
  if (users.length === 0) return [];
  const { data, error } = await db.rpc("push_recipients", { p_kind: kind, p_users: users });
  if (error) throw new Error(`push_recipients: ${error.message}`);
  return (data ?? []) as Device[];
}

// ---- the wording -------------------------------------------------------------------

function wording(ev: Event, d: Device, id: string): Payload {
  const name = ev.names?.[d.user_id] ?? null;
  const showName = d.previews && Boolean(name);
  switch (ev.kind) {
    case "message":
      return {
        kind: "message",
        title: showName ? `New message from ${name}` : "New message from a match",
        body: "Open Kupeed to read it.",
        url: `/matches/${ev.match_id}`,
        tag: `chat-${ev.match_id}`, // one notification per chat, however many messages
        matchId: ev.match_id,
      };
    case "match":
      return {
        kind: "match",
        title: "It's a match! Say hi 👋",
        body: showName ? `You and ${name} matched.` : "Open Kupeed to say hi.",
        url: `/matches/${ev.match_id}`,
        tag: `match-${ev.match_id}`,
        matchId: ev.match_id,
      };
    case "connection":
      // Never a name: a request is not a teaser.
      return { kind: "connection", title: "Someone wants to connect", body: "Open Kupeed to see the request.", url: "/matches", tag: "connection" };
    case "verification":
      return ev.outcome === "approved"
        ? { kind: "verification", title: "You're verified, welcome to Kupeed", body: "Open Kupeed to see your picks.", url: "/today", tag: "verification" }
        : { kind: "verification", title: "Your verification needs another look", body: "Open Kupeed to see what to do next.", url: "/verify", tag: "verification" };
    case "report":
      return { kind: "report", title: "We've reviewed your report", body: "Open the Safety centre to read the update.", url: "/safety", tag: `report-${id}` };
    default:
      return { kind: ev.kind, title: "Kupeed", body: "Open Kupeed.", url: "/today", tag: "kupeed" };
  }
}

/** One database row changed: ask the database what it means and who to tell, then send. */
async function handleEvent(table: string, id: string): Promise<Outcome> {
  const { data, error } = await db.rpc("push_event", { p_table: table, p_id: id });
  if (error) throw new Error(`push_event: ${error.message}`);
  const ev = data as Event | null;
  if (!ev) return { sent: 0, removed: 0, skipped: "nothing to send" };
  const devices = await recipients(ev.kind, ev.to);
  if (devices.length === 0) return { sent: 0, removed: 0, skipped: "no one to tell (off, quiet hours, no device, or account not active)" };
  return deliver(devices, (d) => wording(ev, d, id));
}

/**
 * "Your picks are ready". The database chooses who (push_picks_targets) and records it, so nobody is chosen twice:
 *   morning: 07:30 Lagos, students with no batch yet today (pg_cron, job morning_picks)
 *   unlock:  every 15 minutes, students who FINISHED a batch and whose next one just unlocked: once per batch, at most two a
 *            day (job new_picks)
 * Quiet hours, the daily-picks toggle and account standing are applied by push_recipients (dropped, not delayed).
 */
async function picksPush(mode: "morning" | "unlock"): Promise<Outcome> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: CAMPUS_TIMEZONE }).format(new Date()); // YYYY-MM-DD
  let sent = 0;
  let removed = 0;
  let failed = 0;
  // Chosen people are recorded as they are picked, so each call returns the next ones; stop when there are none left.
  for (let page = 0; page < 40; page++) {
    const { data, error } = await db.rpc("push_picks_targets", { p_mode: mode, p_limit: 200 });
    if (error) throw new Error(`push_picks_targets: ${error.message}`);
    const result = data as { count: number; rows: Device[] };
    if (!result.count) break;
    const r = await deliver(result.rows, () => ({
      kind: "daily",
      title: mode === "morning" ? "Your picks for today are here" : "Your new picks are ready",
      body: "A few new faces on campus.",
      url: "/today",
      tag: `picks-${mode}-${today}`,
    }));
    sent += r.sent;
    removed += r.removed;
    failed += r.failed ?? 0;
    if (result.count < 200) break;
  }
  return { sent, removed, failed };
}

/**
 * "Add a photo to start seeing people": once ever, 24 to 72 hours after sign-up, to students who still have no photo.
 * The database picks them and records it (push_photo_nudge_targets), after the "My new picks" toggle and quiet hours.
 */
async function photoNudge(): Promise<Outcome> {
  let sent = 0;
  let removed = 0;
  let failed = 0;
  for (let page = 0; page < 20; page++) {
    const { data, error } = await db.rpc("push_photo_nudge_targets", { p_limit: 200 });
    if (error) throw new Error(`push_photo_nudge_targets: ${error.message}`);
    const result = data as { count: number; rows: Device[] };
    if (!result.count) break;
    const r = await deliver(result.rows, () => ({
      kind: "daily",
      title: "Add a photo to start seeing people on Kupeed",
      body: "It only takes a minute.",
      url: "/today",
      tag: "photo-nudge",
    }));
    sent += r.sent;
    removed += r.removed;
    failed += r.failed ?? 0;
    if (result.count < 200) break;
  }
  return { sent, removed, failed };
}

/** Announcements whose time has come that asked for a notification. Students see them in the app from scheduled_for on. */
async function announcements(): Promise<Outcome> {
  const { data: due } = await db
    .from("announcements")
    .select("id, campus_id, title, body, audience, to_team_chat")
    .eq("send_push", true) // the in-app-only ones are marked done when they're saved (20261210000000_announcements.sql)
    .is("sent_at", null)
    .lte("scheduled_for", new Date().toISOString())
    .order("scheduled_for")
    .limit(5);

  let sent = 0;
  let removed = 0;
  for (const a of due ?? []) {
    if (a.audience?.type && a.audience.type !== "all") {
      console.warn("announcement skipped: unsupported audience", a.id, a.audience);
      continue;
    }
    // Claim it first, so two overlapping runs can never both send it.
    const { data: claimed } = await db
      .from("announcements")
      .update({ sent_at: new Date().toISOString() })
      .eq("id", a.id)
      .is("sent_at", null)
      .select("id");
    if (!claimed?.length) continue;

    for (let from = 0; ; from += PAGE) {
      const { data: people } = await db
        .from("profiles")
        .select("id")
        .eq("campus_id", a.campus_id)
        .order("id")
        .range(from, from + PAGE - 1);
      for (const group of chunk((people ?? []).map((p: { id: string }) => p.id), USERS_PER_BATCH)) {
        const r = await deliver(await recipients("announcement", group), () => ({
          kind: "announcement",
          title: a.title,
          body: a.body,
          url: a.to_team_chat ? "/matches/team" : "/today",
          tag: `announcement-${a.id}`,
        }));
        sent += r.sent;
        removed += r.removed;
      }
      if ((people?.length ?? 0) < PAGE) break;
    }
  }
  return { sent, removed };
}

/** "Send me a test notification": to the signed-in student's own devices, ignoring toggles and quiet hours. */
async function testNotification(userId: string): Promise<Response> {
  const { data: allowed } = await db.rpc("push_test_gate", { p_user: userId });
  if (allowed === false) return Response.json({ ok: false, reason: "rate_limited" }, { status: 429, headers: CORS });
  const devices = await recipients("test", [userId]);
  if (devices.length === 0) return Response.json({ ok: false, reason: "no_device", sent: 0 }, { headers: CORS });
  const r = await deliver(devices, () => ({
    kind: "test",
    title: "Kupeed test notification",
    body: "If you can see this, notifications work on this device.",
    url: "/me/settings",
    tag: "test",
  }));
  return Response.json({ ok: r.sent > 0, reason: r.sent > 0 ? undefined : "send_failed", sent: r.sent, devices: devices.length }, { headers: CORS });
}

// ---- clean-up job: remove couple photo files ---------------------------------------
// The database deletes expired couple memories and queues their photo paths in couple_file_purge. SQL can't
// reliably delete files from storage, so this job does it through the Storage API, then clears the queue.
async function purgeCoupleFiles(): Promise<Outcome> {
  const { data, error } = await db.from("couple_file_purge").select("path").limit(500);
  if (error) throw new Error(error.message);
  const paths = (data ?? []).map((r: { path: string }) => r.path);
  if (paths.length === 0) return { sent: 0, removed: 0, skipped: "no files to remove" };
  const { error: rmError } = await db.storage.from("couple-memories").remove(paths);
  if (rmError) throw new Error(rmError.message);
  const { error: delError } = await db.from("couple_file_purge").delete().in("path", paths);
  if (delError) throw new Error(delError.message);
  return { sent: 0, removed: paths.length };
}

// ---- clean-up job: delete student ID photos after review -----------------------------
// Privacy promise: an ID photo is deleted a few days after it's been reviewed. The database lists the ones that are due
// (id_images_due_for_deletion, set by app_settings.id_image_retention_days); this job removes the files through the
// Storage API and then records it with mark_id_image_deleted(). A file that can't be removed stays on the list for
// tomorrow's run.
async function purgeIdImages(): Promise<Outcome> {
  const { data, error } = await db.from("id_images_due_for_deletion").select("request_id, id_image_path").limit(200);
  if (error) throw new Error(error.message);
  const due = (data ?? []) as { request_id: string; id_image_path: string }[];
  if (due.length === 0) return { sent: 0, removed: 0, skipped: "no ID photos due" };

  const { data: removed, error: rmError } = await db.storage.from("student-ids").remove(due.map((d) => d.id_image_path));
  if (rmError) throw new Error(rmError.message);
  const gone = new Set((removed ?? []).map((f: { name: string }) => f.name));
  let done = 0;
  for (const d of due) {
    // Only record it as deleted when storage says it's gone. A path it didn't report might already have been removed by
    // hand: check, and if the file really isn't there, record it. Otherwise it stays due and we try again tomorrow.
    let deleted = gone.has(d.id_image_path);
    if (!deleted) {
      const slash = d.id_image_path.lastIndexOf("/");
      const { data: found, error: listError } = await db.storage
        .from("student-ids")
        .list(d.id_image_path.slice(0, slash), { search: d.id_image_path.slice(slash + 1), limit: 1 });
      deleted = !listError && (found ?? []).length === 0;
    }
    if (deleted) {
      const { error: markError } = await db.rpc("mark_id_image_deleted", { p_request: d.request_id });
      if (!markError) done++;
    }
  }
  return { sent: 0, removed: done };
}

// ---- entry point ----------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!CONFIGURED) {
    console.error("[send-push] missing configuration: set VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT and WEBHOOK_SECRET");
    return new Response("Not configured", { status: 500 });
  }
  void libraryCheck(); // logs once, the first time anything runs, whether web-push works in this runtime

  let body: { table?: string; type?: string; id?: string; job?: string; action?: string };
  try {
    body = await req.json();
  } catch {
    return new Response("Bad request", { status: 400, headers: CORS });
  }

  // A student's own test request: signed in as that student.
  if (body.action === "test" && !req.headers.get("x-webhook-secret")) {
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token || !ANON_KEY) return new Response("Unauthorized", { status: 401, headers: CORS });
    const asUser = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data } = await asUser.auth.getUser(token);
    if (!data?.user) return new Response("Unauthorized", { status: 401, headers: CORS });
    try {
      return await testNotification(data.user.id);
    } catch (e) {
      console.error("[send-push] test error:", (e as Error).message);
      return new Response("Error", { status: 500, headers: CORS });
    }
  }

  if (!safeEqual(req.headers.get("x-webhook-secret") ?? "", WEBHOOK_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    let outcome: Outcome | { ok: boolean; error?: string } = { sent: 0, removed: 0, skipped: "nothing to do" };
    if (body.job === "selftest") outcome = await libraryCheck();
    else if (body.job === "morning_picks" || body.job === "daily_drop") outcome = await picksPush("morning");
    else if (body.job === "new_picks") outcome = await picksPush("unlock");
    else if (body.job === "photo_nudge") outcome = await photoNudge();
    else if (body.job === "announcements") outcome = await announcements();
    else if (body.job === "purge_couple_files") outcome = await purgeCoupleFiles();
    else if (body.job === "purge_id_images") outcome = await purgeIdImages();
    else if (body.id && (body.type === "INSERT" || body.type === "UPDATE") && body.table) outcome = await handleEvent(body.table, body.id);

    return Response.json(outcome);
  } catch (e) {
    console.error("[send-push] error:", (e as Error).message);
    return new Response("Error", { status: 500 });
  }
});
