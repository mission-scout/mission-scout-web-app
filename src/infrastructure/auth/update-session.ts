import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { readSupabaseEnv } from "@/infrastructure/auth/env";
import { SESSION_COOKIE_OPTIONS } from "@/infrastructure/auth/session-cookie";

// Infrastructure: the middleware session refresh. On every request it rebuilds a
// Supabase client bound to the request/response cookies, touches the user so
// @supabase/ssr can rotate an expiring access token, and writes the refreshed
// session cookies back onto the response. Cookie options match the server client
// (HttpOnly, Secure, SameSite=Lax, Path=/). See docs/adr/0004. Covered by the
// staging round-trip and integration tests, not unit coverage.
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });
  const { url, anonKey } = readSupabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value); // owasp-lint:ignore=cookie-insecure request-jar write, not a Set-Cookie response header
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options); // owasp-lint:ignore=cookie-insecure flags via SESSION_COOKIE_OPTIONS (session-cookie.ts)
        }
      },
    },
  });

  // Touch the user so an expiring token is rotated; the refreshed cookies are
  // written onto `response` by setAll above. A missing session is the normal case
  // for public requests (recover: treated as unauthenticated downstream); report
  // only an unexpected provider error, so a persistently failing refresh is visible
  // rather than silently indistinguishable from a healthy one.
  const { error } = await supabase.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError") {
    console.error(`session refresh: unexpected auth error (${error.name})`);
  }
  return response;
}
