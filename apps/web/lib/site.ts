/** Where things live. Every value comes from an environment variable, with a local-development fallback. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3002").replace(/\/$/, "");
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

/** Cloudflare's always-pass test key is used in development only, so a real build can never ship with it by accident. */
export const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? (process.env.NODE_ENV !== "production" ? "1x00000000000000000000AA" : "");

/** Social accounts: a footer link only shows once its address is set. */
export const SOCIALS = {
  instagram: process.env.NEXT_PUBLIC_INSTAGRAM_URL ?? "",
  tiktok: process.env.NEXT_PUBLIC_TIKTOK_URL ?? "",
} as const;

/** The legal pages live in the student app, so there is one copy of the text. */
export const LEGAL = {
  terms: `${APP_URL}/terms`,
  privacy: `${APP_URL}/privacy`,
  guidelines: `${APP_URL}/guidelines`,
} as const;

/** The support address shown in the footer. Empty hides the link until there is a working inbox for it. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";
