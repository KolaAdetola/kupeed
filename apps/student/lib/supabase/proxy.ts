import { createServerClient } from "@supabase/ssr";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE_NAME } from "./cookie";

/** Pages a signed-out visitor may see. Everything else needs a session. */
const PUBLIC_PATHS = ["/welcome", "/sign-in", "/sign-up", "/forgot-password", "/offline", "/terms", "/privacy", "/guidelines", "/chat-privacy"];
/**
 * Pages a signed-in student shouldn't land on. /forgot-password is deliberately NOT here: the code
 * in the reset flow signs them in before they've chosen their new password, and bouncing them
 * to /today at that moment would skip the step.
 */
const AUTH_ONLY_PATHS = ["/", "/welcome", "/sign-in", "/sign-up"];

/**
 * Refreshes the Supabase session cookie on every request and routes
 * signed-out visitors to the welcome screen.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  // Cache headers the auth library wants on any response that carries session cookies.
  let cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: { name: AUTH_COOKIE_NAME },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          cacheHeaders = headers;
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // Don't put code between createServerClient and getClaims(): it refreshes the session.
  const { data, error } = await supabase.auth.getClaims();

  // Not being able to reach Supabase while refreshing (bad signal, a brief outage) is not the
  // same as being signed out: the cookie is still good and the next request will refresh it.
  // Redirecting here would send a signed-in person to the welcome screen for no reason.
  if (!data && error && isAuthRetryableFetchError(error)) return response;

  const signedIn = Boolean(data?.claims?.sub);
  const path = request.nextUrl.pathname;

  const redirectTo = (to: string) => {
    const url = request.nextUrl.clone();
    url.pathname = to;
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // A redirect must carry the refreshed session cookies AND the same no-store cache headers.
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    Object.entries(cacheHeaders).forEach(([key, value]) => redirect.headers.set(key, value));
    return redirect;
  };

  // /p/<token> is the public share page a student sends to a trusted friend: no account needed.
  // /@handle (rewritten to /u/handle) is a handle link: it shows nothing personal to someone who is signed out.
  const isPublic = PUBLIC_PATHS.includes(path) || path.startsWith("/p/") || path.startsWith("/@") || path.startsWith("/u/");
  if (!signedIn && !isPublic) return redirectTo("/welcome");
  if (signedIn && AUTH_ONLY_PATHS.includes(path)) return redirectTo("/today");

  return response;
}
