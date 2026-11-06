/**
 * Name of the cookie that holds this app's Supabase session.
 *
 * Each app needs its own. Cookies belong to a host, not a port, so on localhost (and on
 * any shared domain) two apps using the default name would overwrite each other's session
 * and trip refresh-token rotation, which signs people out. The browser client and proxy.ts
 * must both use this exact name.
 */
export const AUTH_COOKIE_NAME = "sb-kupeed-student-auth";
