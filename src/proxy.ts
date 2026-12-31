import { NextResponse, type NextRequest } from "next/server";
import { evaluateCsrf } from "@/domain/auth/csrf";
import { updateSession } from "@/infrastructure/auth/update-session";

// Next.js Proxy (formerly "middleware"), the outermost layer. Two jobs, in order:
//   1. CSRF: a state-changing request must prove it is same-origin before it can
//      reach any handler. The decision is the pure domain rule evaluateCsrf
//      (Sec-Fetch-Site primary, exact-origin fallback, fail closed). Safe methods
//      (GET/HEAD/OPTIONS) — including the Google callback redirect — pass through.
//   2. Keep the Supabase session fresh and write the rotated cookies onto the
//      response (the BFF session lives only in these server-set cookies).
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const csrf = evaluateCsrf({
    method: request.method,
    secFetchSite: request.headers.get("sec-fetch-site"),
    origin: request.headers.get("origin"),
    targetOrigin: request.nextUrl.origin,
  });
  if (!csrf.ok) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return updateSession(request);
}

export const config = {
  // Run on application routes, not Next internals or static assets.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
