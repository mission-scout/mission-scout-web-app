import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { readSupabaseEnv } from "@/infrastructure/auth/env";
import { SESSION_COOKIE_OPTIONS } from "@/infrastructure/auth/session-cookie";

// Infrastructure: build a Supabase server client bound to the current request's
// cookies (Next App Router). Both getAll and setAll are implemented so token
// refreshes are written back, which @supabase/ssr requires. The session cookies
// are hardened: HttpOnly (not reachable by page JS, so a token cannot be stolen
// via XSS), Secure (HTTPS only; browsers treat localhost as a secure context),
// SameSite=Lax (not sent on cross-site requests — CSRF defence in depth — while
// still allowed on the top-level return from Google), and Path=/ (docs/adr/0004,
// docs/adr/0005). The browser never receives a provider token, only these cookies.
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, anonKey } = readSupabaseEnv();
  return createServerClient(url, anonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options); // owasp-lint:ignore=cookie-insecure flags via cookieOptions: SESSION_COOKIE_OPTIONS (line 18), pinned by session-cookie.test.ts
          }
        } catch {
          // Recover: setAll was called from a Server Component, where the cookie
          // store is read-only. This is expected; the middleware's own client
          // writes the refreshed session back on the response, so nothing is lost.
        }
      },
    },
  });
}
