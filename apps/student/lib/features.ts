/**
 * False while the project can't send emails (set NEXT_PUBLIC_EMAILS_ENABLED=false in Vercel, then redeploy).
 * With it off, the app doesn't offer anything that needs an email: password reset says so calmly. Sign-up needs no
 * email code either, as long as "Confirm email" is also switched off in Supabase (Authentication > Sign In / Providers).
 */
export const EMAILS_ENABLED = process.env.NEXT_PUBLIC_EMAILS_ENABLED !== "false";

/**
 * Invite codes are switched OFF in the student app by default: sign-up is a school email, a password, then the emailed 6-digit
 * code, and the school email verifies the student. Set NEXT_PUBLIC_INVITE_CODES_ENABLED=true (and redeploy) to bring the invite
 * code field and screen back. Invite codes themselves stay in the database and in Admin > Campuses either way.
 * Turning them off also needs the database setting `school_email_verifies` to be true (see the README), and Supabase's
 * "Confirm email" to be ON, otherwise nothing checks that the person owns the school email.
 */
export const INVITE_CODES_ENABLED = process.env.NEXT_PUBLIC_INVITE_CODES_ENABLED === "true";

/** Set when the invite code didn't work at sign-up, so the verification screen can say why. */
export const INVITE_PROBLEM_KEY = "kupeed-invite-problem";

/** The marketing site, for "join the waitlist" links. Empty hides the link. */
/** The app's own public address (your domain), used in links people share. Falls back to the address being visited. */
export const appOrigin = () => (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "") || window.location.origin;
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
