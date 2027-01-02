import { NextResponse, type NextRequest } from "next/server";
import { evaluateCsrf } from "@/domain/auth/csrf";
import {
  buildContentSecurityPolicy,
  staticSecurityHeaders,
} from "@/domain/security/headers";
import { updateSession } from "@/infrastructure/auth/update-session";
import { shouldBlockUserAgent } from "@/domain/security/user-agent-blocklist";

// A fresh, unguessable nonce per response: base64 of a random UUID (122 bits of
// entropy), per the Next.js CSP guide. `crypto` and `btoa` are globals in both the
// Edge and Node middleware runtimes, so this is runtime-agnostic.
function generateNonce(): string {
  return btoa(crypto.randomUUID());
}

// A prefetch (next/link) must NOT receive the nonce CSP. Next.js would bake this
// response's nonce into the prefetched payload, while the later navigation carries
// a different nonce, so the navigated page's scripts would be blocked. Prefetches
// still get the nonce-free static headers and the session refresh. (These are
// next/link RSC prefetches, not rendered documents; if document-level speculative
// prefetch is ever adopted, revisit so a prefetched document still carries a CSP.)
function isPrefetch(request: NextRequest): boolean {
  return (
    request.headers.get("next-router-prefetch") !== null ||
    request.headers.get("purpose") === "prefetch" ||
    request.headers.get("sec-purpose")?.includes("prefetch") === true
  );
}

// Next.js Proxy (formerly "middleware"), the outermost layer. Four jobs, in order:
//   1. User-Agent blocklist: a known-bad or suspicious bot is denied at the very
//      edge, before any other work, by the pure domain rule shouldBlockUserAgent
//      (repo ADR-0029). A verified SEO/AEO crawler is always allowed and a missing
//      User-Agent is not blocked. This is the in-code twin of the Vercel WAF
//      User-Agent rules (the WAF caps at 40 rules, too few for the ~1,500-entry
//      list), and it stops NAMED agents, not a spoofed browser — that is the job of
//      Vercel Bot Protection / BotID (behavioral).
//   2. CSRF: a state-changing request must prove it is same-origin before it can
//      reach any handler. The decision is the pure domain rule evaluateCsrf
//      (Sec-Fetch-Site primary, exact-origin fallback, fail closed). Safe methods
//      (GET/HEAD/OPTIONS) — including the Google callback redirect — pass through.
//   3. Security headers on every screen: a strict, nonce-based Content Security
//      Policy plus framing, referrer, transport, and nosniff headers (requirements
//      ADR-0044). The policy decisions are the pure domain module src/domain/
//      security/headers.ts; here we mint the per-request nonce, thread it into the
//      REQUEST so Next.js stamps it onto its own scripts, and set the CSP on the
//      RESPONSE so the browser enforces it.
//   4. Keep the Supabase session fresh and write the rotated cookies onto the
//      response (the BFF session lives only in these server-set cookies).
export async function proxy(request: NextRequest): Promise<NextResponse> {
  if (shouldBlockUserAgent(request.headers.get("user-agent"))) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const csrf = evaluateCsrf({
    method: request.method,
    secFetchSite: request.headers.get("sec-fetch-site"),
    origin: request.headers.get("origin"),
    targetOrigin: request.nextUrl.origin,
  });
  if (!csrf.ok) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const dev = process.env.NODE_ENV === "development";
  // Is this request actually on HTTPS? Behind Vercel's edge the origin protocol is
  // carried in x-forwarded-proto; direct connections expose it on the URL. Drives
  // the secure-origin-only CSP directive (upgrade-insecure-requests) so an HTTP
  // origin (local dev, CI e2e) is not told to upgrade its subresources to HTTPS.
  const secure =
    request.headers.get("x-forwarded-proto") === "https" ||
    request.nextUrl.protocol === "https:";

  // The nonce CSP needs the renderer to see the policy in the REQUEST headers, so
  // Next.js can extract the nonce and apply it to its scripts. Skipped on prefetch.
  let csp: string | undefined;
  let extraRequestHeaders: Record<string, string> | undefined;
  if (!isPrefetch(request)) {
    const nonce = generateNonce();
    csp = buildContentSecurityPolicy(nonce, { dev, secure });
    // Next derives the nonce from the CSP request header itself; x-nonce is the
    // documented passthrough a Server Component can read (via headers()) to nonce an
    // app-authored <Script> — forward-looking convention, no consumer yet.
    extraRequestHeaders = { "x-nonce": nonce, "content-security-policy": csp };
  }

  const response = await updateSession(request, extraRequestHeaders);

  // The browser enforces the CSP from the RESPONSE header; the request copy above
  // is only how Next.js learns the nonce.
  if (csp !== undefined) {
    response.headers.set("Content-Security-Policy", csp);
  }
  for (const [name, value] of Object.entries(staticSecurityHeaders())) {
    response.headers.set(name, value);
  }
  return response;
}

export const config = {
  // Run on application routes, not Next internals or static assets.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
