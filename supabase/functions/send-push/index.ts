// =====================================================================
// send-push · Supabase Edge Function (Deno)
//
// Sends web push notifications. It is called by the database, never by the app:
//   • a trigger on messages and matches (a new row → one notification)
//   • pg_cron jobs for the daily drop and for announcements
// See supabase/migrations/20261107000000_web_push.sql.
//
// Every request must carry the shared secret in the x-webhook-secret header, so
// deploy this function with "Verify JWT" switched OFF (the secret is the lock).
//
// Secrets (Dashboard → Edge Functions → Secrets):
//   VAPID_PUBLIC_KEY   VAPID_PRIVATE_KEY   VAPID_SUBJECT (mailto:you@example.com)
//   WEBHOOK_SECRET     (same value as the push_webhook_secret in Vault)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.
//
// Privacy: a message notification carries the sender's first name and nothing the
// sender wrote. Lock screens are semi-public.
//
// Wording lives here, not in packages/shared, because Edge Functions are deployed
// on their own. Keep the voice in step with the app: playful and warm.
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const WEBHOOK_SECRET = Deno.env.get("WEBHOOK_SECRET") ?? "";
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") ?? "";

const CONFIGURED = Boolean(
  SUPABASE_URL && SERVICE_KEY && WEBHOOK_SECRET && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT,
);
if (CONFIGURED) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

// The service role bypasses row-level security: this function reads other people's
// subscriptions, which no student client may ever do.
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

type Flag = "notify_daily_drop" | "notify_new_match" | "notify_messages" | "notify_announcements";
type Payload = { title: string; body: string; url: string; tag: string };
type Outcome = { sent: number; removed: number; skipped?: string };

const CAMPUS_TIMEZONE = "Africa/Lagos";
const PAGE = 1000; // PostgREST returns at most 1000 rows per request
const USERS_PER_BATCH = 100; // keeps .in() lists, and so URLs, short
const SENDS_AT_ONCE = 25;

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

async function firstName(userId: string): Promise<string | null> {
  const { data } = await db.from("profiles").select("first_name").eq("id", userId).maybeSingle();
  return data?.first_name ?? null;
}

/** Sends to one subscription. "gone" means the browser says it no longer exists, so we forget it. */
async function sendOne(token: { id: string; token: string }, body: string): Promise<"sent" | "gone" | "failed"> {
  let subscription;
  try {
    subscription = JSON.parse(token.token);
  } catch {
    return "gone"; // not a valid subscription: useless, drop it
  }
  try {
    await webpush.sendNotification(subscription, body, { TTL: 60 * 60 * 24, urgency: "normal" });
    return "sent";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("push failed", status, (e as Error).message);
    return "failed";
  }
}

/**
 * Sends one notification to these people, if they want this kind and aren't banned.
 * Returns how many devices were reached.
 */
async function notify(userIds: string[], flag: Flag, payload: Payload): Promise<Outcome> {
  if (userIds.length === 0) return { sent: 0, removed: 0 };

  const { data: settings } = await db.from("user_settings").select(`user_id, ${flag}`).in("user_id", userIds);
  // A person with no settings row counts as "yes": every switch defaults to on.
  const declined = new Set(
    (settings ?? []).filter((s: Record<string, unknown>) => s[flag] === false).map((s: Record<string, unknown>) => s.user_id as string),
  );

  const { data: allowed } = await db.from("profiles").select("id").in("id", userIds).neq("account_status", "banned");
  const allowedIds = new Set((allowed ?? []).map((p: { id: string }) => p.id));

  const targets = userIds.filter((id) => allowedIds.has(id) && !declined.has(id));
  if (targets.length === 0) return { sent: 0, removed: 0 };

  const { data: tokens } = await db.from("push_tokens").select("id, token").in("user_id", targets);
  if (!tokens?.length) return { sent: 0, removed: 0 };

  const body = JSON.stringify({ ...payload, body: truncate(payload.body, 160) });
  let sent = 0;
  const gone: string[] = [];

  for (const group of chunk(tokens as { id: string; token: string }[], SENDS_AT_ONCE)) {
    const results = await Promise.all(group.map((t) => sendOne(t, body)));
    results.forEach((r, i) => {
      if (r === "sent") sent++;
      if (r === "gone") gone.push(group[i].id);
    });
  }

  if (gone.length) await db.from("push_tokens").delete().in("id", gone);
  return { sent, removed: gone.length };
}

// ---- the four kinds of notification -------------------------------------------

async function newMessage(id: string): Promise<Outcome> {
  const { data: msg } = await db.from("messages").select("id, match_id, sender_id, kind").eq("id", id).maybeSingle();
  if (!msg) return { sent: 0, removed: 0, skipped: "message not found" };

  const { data: match } = await db.from("matches").select("user_a, user_b, ended_at").eq("id", msg.match_id).maybeSingle();
  if (!match || match.ended_at) return { sent: 0, removed: 0, skipped: "match ended" };

  const recipient = match.user_a === msg.sender_id ? match.user_b : match.user_a;
  const name = await firstName(msg.sender_id);

  return notify([recipient], "notify_messages", {
    title: name ?? "New message",
    body: msg.kind === "sticker" ? "Sent you a sticker" : "Sent you a message",
    url: `/matches/${msg.match_id}`,
    // Same tag = a burst of messages from one person replaces itself instead of stacking.
    tag: `message-${msg.match_id}`,
  });
}

async function newMatch(id: string): Promise<Outcome> {
  const { data: match } = await db.from("matches").select("user_a, user_b, ended_at").eq("id", id).maybeSingle();
  if (!match || match.ended_at) return { sent: 0, removed: 0, skipped: "match ended" };

  // The person who just said "Interested" is looking at the confetti screen already,
  // so only the other person needs telling. If we can't tell who that was, tell both.
  const { data: decisions } = await db
    .from("decisions")
    .select("actor_id, updated_at")
    .eq("decision", "interested")
    .in("actor_id", [match.user_a, match.user_b])
    .in("target_id", [match.user_a, match.user_b]);
  const latest = (decisions ?? []).sort(
    (a: { updated_at: string }, b: { updated_at: string }) => Date.parse(b.updated_at) - Date.parse(a.updated_at),
  )[0];
  const recipients = latest ? [latest.actor_id === match.user_a ? match.user_b : match.user_a] : [match.user_a, match.user_b];

  let sent = 0;
  let removed = 0;
  for (const to of recipients) {
    const other = to === match.user_a ? match.user_b : match.user_a;
    const name = await firstName(other);
    const r = await notify([to], "notify_new_match", {
      title: "Kupeed struck!",
      body: name ? `You and ${name} both said yes.` : "You both said yes.",
      url: `/matches/${id}`,
      tag: `match-${id}`,
    });
    sent += r.sent;
    removed += r.removed;
  }
  return { sent, removed };
}

/** Everyone who got new suggestions today. Run by pg_cron just after the suggestions are built. */
async function dailyDrop(): Promise<Outcome> {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: CAMPUS_TIMEZONE }).format(new Date()); // YYYY-MM-DD
  const people = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data } = await db
      .from("daily_suggestions")
      .select("user_id")
      .eq("for_date", today)
      .is("decided_at", null)
      .order("id")
      .range(from, from + PAGE - 1);
    (data ?? []).forEach((r: { user_id: string }) => people.add(r.user_id));
    if ((data?.length ?? 0) < PAGE) break;
  }

  let sent = 0;
  let removed = 0;
  for (const group of chunk([...people], USERS_PER_BATCH)) {
    const r = await notify(group, "notify_daily_drop", {
      title: "Your people for today are here",
      body: "A few new faces on campus. Come and take a look.",
      url: "/today",
      tag: `daily-${today}`,
    });
    sent += r.sent;
    removed += r.removed;
  }
  return { sent, removed };
}

/** Announcements whose time has come. Marking one sent is also what makes it visible to students. */
async function announcements(): Promise<Outcome> {
  const { data: due } = await db
    .from("announcements")
    .select("id, campus_id, title, body, audience")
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
        .neq("account_status", "banned")
        .order("id")
        .range(from, from + PAGE - 1);
      for (const group of chunk((people ?? []).map((p: { id: string }) => p.id), USERS_PER_BATCH)) {
        const r = await notify(group, "notify_announcements", {
          title: a.title,
          body: a.body,
          url: "/safety",
          tag: `announcement-${a.id}`,
        });
        sent += r.sent;
        removed += r.removed;
      }
      if ((people?.length ?? 0) < PAGE) break;
    }
  }
  return { sent, removed };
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
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!CONFIGURED) {
    console.error("send-push is missing configuration (secrets)");
    return new Response("Not configured", { status: 500 });
  }
  if (!safeEqual(req.headers.get("x-webhook-secret") ?? "", WEBHOOK_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }

  let body: { table?: string; type?: string; id?: string; job?: string };
  try {
    body = await req.json();
  } catch {
    return new Response("Bad request", { status: 400 });
  }

  try {
    let outcome: Outcome = { sent: 0, removed: 0, skipped: "nothing to do" };
    if (body.job === "daily_drop") outcome = await dailyDrop();
    else if (body.job === "announcements") outcome = await announcements();
    else if (body.job === "purge_couple_files") outcome = await purgeCoupleFiles();
    else if (body.job === "purge_id_images") outcome = await purgeIdImages();
    else if (body.type === "INSERT" && body.id && body.table === "messages") outcome = await newMessage(body.id);
    else if (body.type === "INSERT" && body.id && body.table === "matches") outcome = await newMatch(body.id);

    return Response.json(outcome);
  } catch (e) {
    console.error("send-push error", (e as Error).message);
    return new Response("Error", { status: 500 });
  }
});
