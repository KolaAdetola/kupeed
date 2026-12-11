// =====================================================================
// waitlist · Supabase Edge Function (Deno)
//
// The public door to the Kupeed waitlist. The landing page talks to this function, never to the database:
//   GET  ?action=schools                                            the schools the form lists (live and upcoming campuses)
//   POST { action: "join", email, year, school, schoolOther, is18, source, turnstile }   join (or re-send the confirmation email)
//   POST { action: "apply", application: {...}, turnstile }          a campus ambassador's application
//   POST { action: "confirm", token }                               the link in the confirmation email
//   POST { action: "unsubscribe", token }                           the unsubscribe link (also the one-click header)
//   POST { action: "campaign_test" | "campaign_send", ... }          (admin's sign-in token) a customised email to the waitlist: a test to yourself, then batches of 40
//   POST { action: "send_pending" }  (admin's sign-in token)        sends confirmations to sign-ups saved while emails were paused, 40 at a time
//
// What it does for "join": checks the Cloudflare Turnstile bot test, hashes the visitor's connection for rate limiting,
// calls the database function join_waitlist() as the service role (the database function is NOT callable by anyone else,
// so the bot test can't be skipped), and, only if the database says to, sends the confirmation email with Resend.
// It always answers "ok" for a valid request, whether or not the address was already on the list.
// While confirmation emails are paused in the database (setting waitlist_emails_enabled = false) the sign-up is saved,
// the database says "don't send", and the answer carries emails: false so the page says so.
//
// Deploy with "Verify JWT" switched OFF: it's a public endpoint, and the bot test plus the rate limits are the lock.
// Secrets (Dashboard → Edge Functions → Secrets): see .env.example. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are automatic.
// =====================================================================

import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const TURNSTILE_SECRET = Deno.env.get("TURNSTILE_SECRET") ?? "";
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
// Until you verify your own domain with Resend, "onboarding@resend.dev" only delivers to your own Resend account email.
const FROM = Deno.env.get("WAITLIST_FROM") ?? "Kupeed <onboarding@resend.dev>";
const CAMPAIGN_REPLY_TO = Deno.env.get("CAMPAIGN_REPLY_TO") ?? "support@kupeed.com.ng";
// Where the landing page lives: the confirm and unsubscribe pages are at {SITE_URL}/confirm and {SITE_URL}/unsubscribe.
const SITE_URL = (Deno.env.get("SITE_URL") ?? "http://localhost:3002").replace(/\/$/, "");
// Where the student app lives (optional). The welcome email links to it; leave it unset to leave the link out.
const APP_URL = (Deno.env.get("APP_URL") ?? "").replace(/\/$/, "");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const HASH_SALT = Deno.env.get("WAITLIST_HASH_SALT") ?? SERVICE_KEY.slice(0, 24);
// Keep in step with WAITLIST_CONSENT_VERSION in packages/shared/src/waitlist.ts.
const CONSENT_VERSION = "1.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The visitor's connection address, as the CDN in front of us reports it. Only ever stored as a salted hash. */
function clientIp(req: Request): string {
  return req.headers.get("cf-connecting-ip") ?? (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
}

async function turnstileOk(token: unknown, ip: string): Promise<boolean> {
  if (!TURNSTILE_SECRET || typeof token !== "string" || token.length === 0 || token.length > 2048) return false;
  const body = new URLSearchParams({ secret: TURNSTILE_SECRET, response: token });
  if (ip) body.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const data = await res.json();
    return data?.success === true;
  } catch {
    return false;
  }
}

const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** One look for every email: cream page, indigo text, a coral button. Colours are inline because mail programs ignore stylesheets. */
function layout(title: string, paragraphs: string[], button: { label: string; url: string } | null, unsubscribeUrl: string, footnote: string) {
  const paras = paragraphs
    .map((p) => `<p style="font-size:16px;line-height:1.5;margin:0 0 16px">${p}</p>`)
    .join("\n  ");
  const btn = button
    ? `<p style="margin:8px 0 24px"><a href="${button.url}" style="display:inline-block;background:#FF6B57;color:#1E1B4B;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:14px">${escapeHtml(button.label)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;background:#FFF8F0;font-family:Arial,Helvetica,sans-serif;color:#1E1B4B">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
  <p style="font-size:22px;font-weight:700;margin:0 0 24px">kupeed</p>
  <h1 style="font-size:22px;margin:0 0 16px">${escapeHtml(title)}</h1>
  ${paras}
  ${btn}
  <p style="font-size:14px;line-height:1.5;color:#4b4a73;margin:0 0 24px">${escapeHtml(footnote)}</p>
  <p style="font-size:12px;color:#6b6a8f;margin:0"><a href="${unsubscribeUrl}" style="color:#6b6a8f">Unsubscribe</a></p>
</div></body></html>`;
}

/** The thank-you that also asks for the confirm tap. */
function confirmationContent(confirmUrl: string, unsubscribeUrl: string) {
  const text = [
    "Thanks for joining the Kupeed waitlist",
    "",
    "You're almost on the list. Tap the link below to confirm your email, and we'll tell you the moment Kupeed opens at your school:",
    confirmUrl,
    "",
    "Kupeed is for verified students only. No endless swiping, just a few thoughtful suggestions a day.",
    "",
    "If you didn't sign up, ignore this email and we'll delete your details.",
    "",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");
  const html = layout(
    "Thanks for joining the waitlist",
    [
      "You’re almost on the list. Tap below to confirm your email, and we’ll tell you the moment Kupeed opens at your school.",
      "Kupeed is for verified students only. No endless swiping, just a few thoughtful suggestions a day.",
    ],
    { label: "Confirm my spot", url: confirmUrl },
    unsubscribeUrl,
    "If you didn’t sign up, ignore this email and we’ll delete your details.",
  );
  return { text, html };
}

/** After confirming. Honest about whether their school is open: a link to the app only helps once it is. */
function welcomeContent(school: string | null, schoolStatus: string | null, unsubscribeUrl: string) {
  const where = school ? ` at ${school}` : "";
  const live = schoolStatus === "live";
  const lines: string[] = live
    ? [`Good news: Kupeed is open${where}.`, "Sign up with your school email and you’re verified straight away."]
    : [`We’ll email you the moment Kupeed opens${where}. Nothing else to do for now.`, "When it does, sign up with your school email and you’re verified straight away."];
  const button = APP_URL ? { label: live ? "Open Kupeed" : "Kupeed", url: APP_URL } : null;
  const text = [
    "You're on the Kupeed waitlist",
    "",
    "Thank you for confirming.",
    ...lines,
    ...(APP_URL ? ["", `${live ? "Open Kupeed" : "You'll find the app here"}: ${APP_URL}`] : []),
    "",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");
  const html = layout(
    "You’re on the list",
    ["Thank you for confirming.", ...lines.map(escapeHtml)],
    live ? button : null,
    unsubscribeUrl,
    APP_URL && !live ? `When it opens, you’ll find the app at ${APP_URL}.` : "You’re getting this because you joined the Kupeed waitlist.",
  );
  return { text, html };
}

type MailResult = { ok: true } | { ok: false; detail: string };

async function sendMailDetailed(
  to: string,
  subject: string,
  content: { text: string; html: string },
  unsubscribeToken: string,
  replyTo?: string,
): Promise<MailResult> {
  if (!RESEND_API_KEY) {
    console.error("waitlist: RESEND_API_KEY is not set, so no email was sent");
    return { ok: false, detail: "RESEND_API_KEY secret is not set on the waitlist Edge Function." };
  }
  const oneClick = `${SUPABASE_URL}/functions/v1/waitlist?action=unsubscribe&token=${unsubscribeToken}`;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject,
        text: content.text,
        html: content.html,
        headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!res.ok) {
      // Resend's error text can quote an email address ("you can only send testing emails to …"): keep it out of logs.
      const msg = (await res.text()).replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]").slice(0, 200);
      console.error("waitlist: Resend refused the email", res.status, msg);
      return { ok: false, detail: `Resend ${res.status}: ${msg}` };
    }
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message.replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]");
    console.error("waitlist: sending failed", msg);
    return { ok: false, detail: msg };
  }
}

async function sendMail(
  to: string,
  subject: string,
  content: { text: string; html: string },
  unsubscribeToken: string,
  replyTo?: string,
): Promise<boolean> {
  const result = await sendMailDetailed(to, subject, content, unsubscribeToken, replyTo);
  return result.ok;
}

function sendConfirmation(to: string, confirmToken: string, unsubscribeToken: string): Promise<boolean> {
  const confirmUrl = `${SITE_URL}/confirm?token=${confirmToken}`;
  const unsubscribeUrl = `${SITE_URL}/unsubscribe?token=${unsubscribeToken}`;
  return sendMail(to, "Thanks for joining Kupeed. Please confirm your spot", confirmationContent(confirmUrl, unsubscribeUrl), unsubscribeToken);
}

function sendWelcome(to: string, school: string | null, schoolStatus: string | null, unsubscribeToken: string): Promise<boolean> {
  const unsubscribeUrl = `${SITE_URL}/unsubscribe?token=${unsubscribeToken}`;
  return sendMail(to, "You’re on the Kupeed waitlist", welcomeContent(school, schoolStatus, unsubscribeUrl), unsubscribeToken);
}

/** Fills {school} and {year} in a campaign. Whatever the admin typed is escaped later, so a school name can't inject markup. */
function fill(template: string, school: string | null, year: string | null): string {
  return template.replaceAll("{school}", school ?? "your school").replaceAll("{year}", year ?? "");
}

function campaignContent(
  body: string,
  button: { label: string; url: string } | null,
  unsubscribeUrl: string,
  title: string,
  source: "waitlist" | "app" = "waitlist",
) {
  const paragraphs = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const footnote =
    source === "app"
      ? "You’re getting this email because you have a Kupeed account."
      : "You’re getting this because you joined the Kupeed waitlist.";
  const text = [title, "", ...paragraphs.flatMap((p) => [p, ""]), ...(button ? [`${button.label}: ${button.url}`, ""] : []), `Unsubscribe: ${unsubscribeUrl}`].join("\n");
  const html = layout(
    title,
    paragraphs.map((p) => escapeHtml(p).replace(/\n/g, "<br>")),
    button ? { label: button.label, url: escapeHtml(button.url) } : null,
    unsubscribeUrl,
    footnote,
  );
  return { text, html };
}

const BUTTON_URL = /^(https:\/\/[^\s<>"]{3,250}|mailto:[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]{2,200})$/;

/** The signed-in admin who called, or null. Verifies the JWT and checks public.staff for an active admin. */
async function adminFrom(req: Request): Promise<{ id: string; email: string | null } | null> {
  const auth = req.headers.get("authorization") ?? "";
  if (!auth.toLowerCase().startsWith("bearer ")) return null;
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data: who, error: authErr } = await db.auth.getUser(token);
  if (authErr || !who?.user) return null;
  const { data: staff } = await db
    .from("staff")
    .select("role, is_active")
    .eq("user_id", who.user.id)
    .maybeSingle();
  if (!staff || !staff.is_active || staff.role !== "admin") return null;
  return { id: who.user.id, email: who.user.email ?? null };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST" && req.method !== "GET") return json({ ok: false, error: "method_not_allowed" }, 405);
  const url = new URL(req.url);
  if (req.method === "GET" && url.searchParams.get("action") !== "schools") return json({ ok: false, error: "method_not_allowed" }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ ok: false, error: "unavailable" }, 500);

  // The schools the form offers. Public information (campus names and whether they are open yet).
  if (req.method === "GET") {
    const { data, error } = await db.rpc("list_waitlist_schools");
    if (error) {
      console.error("waitlist: could not list schools", error.message);
      return json({ ok: false, error: "unavailable" }, 500);
    }
    return new Response(JSON.stringify({ ok: true, schools: data ?? [] }), {
      status: 200,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "public, max-age=300" },
    });
  }

  // Mail programs' one-click unsubscribe: POST ?action=unsubscribe&token=… with a form body.
  let body: Record<string, unknown> = {};
  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    try {
      body = await req.json();
    } catch {
      return json({ ok: false, error: "bad_request" }, 400);
    }
  } else {
    body = { action: url.searchParams.get("action"), token: url.searchParams.get("token") };
  }
  const action = body.action;

  try {
    if (action === "confirm" || action === "unsubscribe") {
      const token = typeof body.token === "string" ? body.token : "";
      if (action === "confirm") {
        const { data, error } = await db.rpc("confirm_waitlist_welcome", { p_token: token });
        if (error) throw new Error(error.message);
        // The welcome email is a bonus: if it can't be sent, the confirmation still stands.
        if (data?.ok === true && data.welcome === true) {
          await sendWelcome(data.email, data.school ?? null, data.school_status ?? null, data.unsubscribe_token);
        }
        return json({ ok: data?.ok === true });
      }
      const { data, error } = await db.rpc("unsubscribe_waitlist", { p_token: token });
      if (error) throw new Error(error.message);
      return json({ ok: data === true });
    }

    if (action === "join") {
      // A hidden field only a bot fills in: answer "ok" like a real sign-up, but save nothing and send nothing.
      if (typeof body.hp === "string" && body.hp.trim() !== "") return json({ ok: true, emails: true });
      const ip = clientIp(req);
      if (!(await turnstileOk(body.turnstile, ip))) return json({ ok: false, error: "bot_check" }, 400);

      const ipHash = ip ? await sha256Hex(`${HASH_SALT}:${ip}`) : null;

      // The school: one of our campuses (by its slug) or "other" with a typed name.
      let campusId: string | null = null;
      let schoolOther: string | null = null;
      if (body.school === "other") {
        schoolOther = typeof body.schoolOther === "string" ? body.schoolOther : null;
      } else if (typeof body.school === "string" && body.school) {
        const { data: schools } = await db.rpc("list_waitlist_schools");
        campusId = ((schools ?? []) as { id: string; slug: string }[]).find((s) => s.slug === body.school)?.id ?? null;
      }

      const { data, error } = await db.rpc("join_waitlist", {
        p_email: typeof body.email === "string" ? body.email : "",
        p_year_level: typeof body.year === "string" ? body.year : "",
        p_is_18_plus: body.is18 === true,
        p_source: typeof body.source === "string" ? body.source : null,
        p_ip_hash: ipHash,
        p_consent_version: CONSENT_VERSION,
        p_campus: campusId,
        p_school_other: schoolOther,
      });
      if (error) {
        // The database writes these messages for people. Only these are ever reported back.
        const known = ["invalid_email", "invalid_year", "invalid_school", "not_18", "rate_limited"];
        if (error.hint && known.includes(error.hint)) return json({ ok: false, error: error.hint, message: error.message }, 400);
        throw new Error(error.message);
      }
      if (data?.send === true) {
        const sent = await sendConfirmation(data.email, data.confirm_token, data.unsubscribe_token);
        if (!sent) {
          // The sign-up is saved; only the email failed (for example a bad key or a limit). Don't make the person think they
          // didn't join: put them back in the admin's "waiting confirmations" queue and tell them we'll email them.
          await db.from("waitlist").update({ confirm_sent_at: null }).eq("email", data.email);
          return json({ ok: true, emails: false });
        }
      }
      // Same answer whether the address is new, already waiting, or already confirmed.
      // emails: false means confirmation emails are paused, so the sign-up was saved without sending one.
      return json({ ok: true, emails: data?.emails !== false });
    }

    // An admin sends the confirmation to people who signed up while emails were paused. The caller must be a signed-in admin.
    if (action === "send_pending") {
      const admin = await adminFrom(req);
      if (!admin) return json({ ok: false, error: "forbidden" }, 403);

      const { data, error } = await db.rpc("waitlist_pending_batch", { p_actor: admin.id, p_limit: 40 });
      if (error) throw new Error(error.message);
      if (data?.paused === true) return json({ ok: false, error: "paused" }, 409);
      let sent = 0;
      let failed = 0;
      for (const r of (data?.rows ?? []) as { email: string; confirm_token: string; unsubscribe_token: string }[]) {
        if (await sendConfirmation(r.email, r.confirm_token, r.unsubscribe_token)) {
          sent++;
        } else {
          failed++;
          // Put it back in the queue so the next press tries again.
          await db.from("waitlist").update({ confirm_sent_at: null }).eq("email", r.email);
        }
        await new Promise((resolve) => setTimeout(resolve, 600)); // stay under Resend's 2-a-second limit
      }
      return json({ ok: true, sent, failed, remaining: (data?.remaining ?? 0) + failed });
    }

    // A draft campaign sent to the admin's own address, with sample values, so they can see it before it goes to anyone.
    if (action === "campaign_test") {
      const admin = await adminFrom(req);
      if (!admin || !admin.email) return json({ ok: false, error: "forbidden", detail: "Admin sign-in required." }, 403);
      const subject = typeof body.subject === "string" ? body.subject.trim() : "";
      const text = typeof body.body === "string" ? body.body.trim() : "";
      const label = typeof body.buttonLabel === "string" ? body.buttonLabel.trim() : "";
      const link = typeof body.buttonUrl === "string" ? body.buttonUrl.trim() : "";
      const source = body.source === "app" ? "app" : "waitlist";
      if (subject.length < 3 || subject.length > 120 || text.length < 10 || text.length > 5000) {
        return json({ ok: false, error: "invalid_input", detail: "Subject (3-120 chars) and message (10-5000 chars) required." }, 400);
      }
      if ((label === "") !== (link === "") || (link !== "" && (link.length > 250 || !BUTTON_URL.test(link) || label.length > 40))) {
        return json({ ok: false, error: "invalid_input", detail: "Button needs both a label and an https:// or mailto: link." }, 400);
      }
      const content = campaignContent(fill(text, "Nile", "300L"), link ? { label, url: link } : null, `${SITE_URL}/unsubscribe`, fill(subject, "Nile", "300L"), source);
      const result = await sendMailDetailed(admin.email, `[Test] ${fill(subject, "Nile", "300L")}`, content, "test", CAMPAIGN_REPLY_TO);
      return result.ok ? json({ ok: true }) : json({ ok: false, error: "unavailable", detail: result.detail }, 502);
    }

    // The next 40 people of a campaign. The page calls this until nothing is left.
    if (action === "campaign_send") {
      const admin = await adminFrom(req);
      if (!admin) return json({ ok: false, error: "forbidden" }, 403);
      const campaign = typeof body.campaign_id === "string" ? body.campaign_id : "";
      if (!/^[0-9a-f-]{36}$/.test(campaign)) return json({ ok: false, error: "bad_request" }, 400);
      const { data, error } = await db.rpc("waitlist_campaign_batch", { p_actor: admin.id, p_campaign: campaign, p_limit: 40 });
      if (error) throw new Error(error.message);
      const button = data?.button_label && data?.button_url ? { label: data.button_label as string, url: data.button_url as string } : null;
      let sent = 0;
      const failedEmails: string[] = [];
      for (const r of (data?.rows ?? []) as { email: string; unsubscribe_token: string; year: string; school: string | null; source?: "waitlist" | "app" }[]) {
        const unsubscribeUrl = `${SITE_URL}/unsubscribe?token=${r.unsubscribe_token}`;
        const title = fill(data.subject as string, r.school, r.year);
        const content = campaignContent(
          fill(data.body as string, r.school, r.year),
          button,
          unsubscribeUrl,
          title,
          r.source === "app" ? "app" : "waitlist",
        );
        if (await sendMail(r.email, title, content, r.unsubscribe_token, CAMPAIGN_REPLY_TO)) sent++;
        else failedEmails.push(r.email);
        await new Promise((resolve) => setTimeout(resolve, 600)); // stay under Resend's 2-a-second limit
      }
      if (failedEmails.length > 0) await db.rpc("waitlist_campaign_mark_failed", { p_campaign: campaign, p_emails: failedEmails });
      return json({ ok: true, sent, failed: failedEmails.length, remaining: data?.remaining ?? 0, failed_total: (data?.failed ?? 0) + failedEmails.length });
    }

    if (action === "apply") {
      const ip = clientIp(req);
      if (!(await turnstileOk(body.turnstile, ip))) return json({ ok: false, error: "bot_check" }, 400);
      const ipHash = ip ? await sha256Hex(`${HASH_SALT}:${ip}`) : null;
      const a = (typeof body.application === "object" && body.application !== null ? body.application : {}) as Record<string, unknown>;
      // Only these fields are passed on, whatever else was sent.
      const keys = [
        "contact_name", "contact_email", "contact_phone", "school_name", "short_name", "city", "email_domains", "halls",
        "courses", "security_phone", "primary_color", "accent_color", "logo_url", "spot_ideas", "notes",
      ];
      const picked: Record<string, unknown> = {};
      for (const k of keys) if (k in a) picked[k] = a[k];
      const { error } = await db.rpc("submit_campus_application", { p_data: picked, p_ip_hash: ipHash });
      if (error) {
        if (error.hint === "invalid_input" || error.hint === "rate_limited") {
          return json({ ok: false, error: error.hint, message: error.message }, 400);
        }
        throw new Error(error.message);
      }
      return json({ ok: true });
    }

    return json({ ok: false, error: "bad_request" }, 400);
  } catch (e) {
    console.error("waitlist error", (e as Error).message);
    return json({ ok: false, error: "unavailable" }, 500);
  }
});
