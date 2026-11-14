/**
 * False while the project can't send emails (set NEXT_PUBLIC_EMAILS_ENABLED=false in Vercel, then redeploy).
 * With it off, the app doesn't offer anything that needs an email: password reset says so calmly. Sign-up needs no
 * email code either, as long as "Confirm email" is also switched off in Supabase (Authentication > Sign In / Providers).
 */
export const EMAILS_ENABLED = process.env.NEXT_PUBLIC_EMAILS_ENABLED !== "false";

/** Set when the invite code didn't work at sign-up, so the verification screen can say why. */
export const INVITE_PROBLEM_KEY = "kupeed-invite-problem";

/** The marketing site, for "join the waitlist" links. Empty hides the link. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
