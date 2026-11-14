// =====================================================================
// waitlist · Supabase Edge Function (Deno)
//
// The public door to the Kupeed waitlist. The landing page talks to this function, never to the database:
//   GET  ?action=schools                                            the schools the form lists (live and upcoming campuses)
//   POST { action: "join", email, year, school, schoolOther, is18, source, turnstile }   join (or re-send the confirmation email)
//   POST { action: "apply", application: {...}, turnstile }          a campus ambassador's application
//   POST { action: "confirm", token }                               the link in the confirmation email
//   POST { action: "unsubscribe", token }                           the unsubscribe link (also the one-click header)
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
// Where the landing page lives: the confirm and unsubscribe pages are at {SITE_URL}/confirm and {SITE_URL}/unsubscribe.
const SITE_URL = (Deno.env.get("SITE_URL") ?? "http://localhost:3002").replace(/\/$/, "");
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

function emailContent(confirmUrl: string, unsubscribeUrl: string) {
  const text = [
    "Confirm your spot on the Kupeed waitlist",
    "",
    "Thanks for joining. Please confirm your email so we can tell you when Kupeed opens:",
    confirmUrl,
    "",
    "If you didn't ask for this, you can ignore this email and we'll delete your sign-up.",
    "",
    `Unsubscribe: ${unsubscribeUrl}`,
  ].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#FFF8F0;font-family:Arial,Helvetica,sans-serif;color:#1E1B4B">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
  <p style="font-size:22px;font-weight:700;margin:0 0 24px">kupeed</p>
  <h1 style="font-size:22px;margin:0 0 12px">Confirm your spot on the waitlist</h1>
  <p style="font-size:16px;line-height:1.5;margin:0 0 24px">Thanks for joining. Please confirm your email so we can tell you when Kupeed opens.</p>
  <p style="margin:0 0 24px"><a href="${confirmUrl}" style="display:inline-block;background:#FF6B57;color:#1E1B4B;font-weight:700;text-decoration:none;padding:14px 24px;border-radius:14px">Confirm my spot</a></p>
  <p style="font-size:14px;line-height:1.5;color:#4b4a73;margin:0 0 24px">If you didn't ask for this, ignore this email and we'll delete your sign-up.</p>
  <p style="font-size:12px;color:#6b6a8f;margin:0"><a href="${unsubscribeUrl}" style="color:#6b6a8f">Unsubscribe</a></p>
</div></body></html>`;
  return { text, html };
}

async function sendConfirmation(to: string, confirmToken: string, unsubscribeToken: string): Promise<boolean> {
  if (!RESEND_API_KEY) {
    console.error("waitlist: RESEND_API_KEY is not set, so no confirmation email was sent");
    return false;
  }
  const confirmUrl = `${SITE_URL}/confirm?token=${confirmToken}`;
  const unsubscribeUrl = `${SITE_URL}/unsubscribe?token=${unsubscribeToken}`;
  const oneClick = `${SUPABASE_URL}/functions/v1/waitlist?action=unsubscribe&token=${unsubscribeToken}`;
  const { text, html } = emailContent(confirmUrl, unsubscribeUrl);
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        subject: "Confirm your spot on the Kupeed waitlist",
        text,
        html,
        headers: { "List-Unsubscribe": `<${oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      }),
    });
    if (!res.ok) console.error("waitlist: Resend refused the email", res.status, (await res.text()).slice(0, 200));
    return res.ok;
  } catch (e) {
    console.error("waitlist: sending failed", (e as Error).message);
    return false;
  }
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
      const fn = action === "confirm" ? "confirm_waitlist" : "unsubscribe_waitlist";
      const { data, error } = await db.rpc(fn, { p_token: token });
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
        if (!sent) return json({ ok: false, error: "unavailable" }, 502);
      }
      // Same answer whether the address is new, already waiting, or already confirmed.
      // emails: false means confirmation emails are paused, so the sign-up was saved without sending one.
      return json({ ok: true, emails: data?.emails !== false });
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
