const isProd = process.env.NODE_ENV === "production";

/** Where things live. Production defaults ensure canonical URLs, sitemaps, and schema never ship with localhost. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? (isProd ? "https://kupeed.com.ng" : "http://localhost:3002")
).replace(/\/$/, "");

export const APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL ?? (isProd ? "https://app.kupeed.com.ng" : "http://localhost:3000")
).replace(/\/$/, "");

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

/** Cloudflare's always-pass test key is used in development only, so a real build can never ship with it by accident. */
export const TURNSTILE_SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? (process.env.NODE_ENV !== "production" ? "1x00000000000000000000AA" : "");

export const SOCIAL_HANDLE = "@kupeedapp";

/** Social accounts: defaults to Kupeed's @kupeedapp profiles, overridable via environment variables. */
export const SOCIALS = {
  instagram: process.env.NEXT_PUBLIC_INSTAGRAM_URL || "https://www.instagram.com/kupeedapp",
  tiktok: process.env.NEXT_PUBLIC_TIKTOK_URL || "https://www.tiktok.com/@kupeedapp",
  snapchat: process.env.NEXT_PUBLIC_SNAPCHAT_URL || "https://www.snapchat.com/add/kupeedapp",
} as const;

/** Public legal pages hosted directly on kupeed.com.ng so search engines can index them while app.kupeed.com.ng stays noindex. */
export const LEGAL = {
  terms: "/terms",
  privacy: "/privacy",
  guidelines: "/guidelines",
} as const;

/** Public support email for Kupeed. */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@kupeed.com.ng";

/**
 * Google Search Console HTML meta tag fallback.
 * Prefer DNS TXT verification on the kupeed.com.ng Domain property; set NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
 * in Vercel or replace YOUR_TOKEN here if using the HTML meta tag method.
 */
export const GOOGLE_SITE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || "YOUR_TOKEN";
