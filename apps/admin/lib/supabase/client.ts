import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTH_COOKIE_NAME } from "./cookie";

let client: SupabaseClient | undefined;

/**
 * One browser client for the whole app. Every query runs as the signed-in
 * moderator, so row-level security in the database decides what they can see.
 */
export function getSupabase(): SupabaseClient {
  client ??= createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { cookieOptions: { name: AUTH_COOKIE_NAME } },
  );
  return client;
}
