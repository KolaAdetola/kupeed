/**
 * Name of the cookie that holds this app's Supabase session. Separate from the student
 * app's (see apps/student/lib/supabase/cookie.ts for why). The browser client and
 * proxy.ts must both use this exact name.
 */
export const AUTH_COOKIE_NAME = "sb-kupeed-admin-auth";
