// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Cross-Site Request Forgery policy for state-changing requests (requirements
// ADR-0041 decisions 6/11/12; OWASP Cross-Site Request Forgery Prevention Cheat
// Sheet, retrieved 2026-10-11).
//
// What actually stops CSRF is that every state-changing request must prove it
// came from our own application through something a cross-site page cannot
// supply. The primary signal is the browser-set `Sec-Fetch-Site` header; the
// mandatory fallback, for requests that omit it, is an EXACT comparison of the
// `Origin` header against our own target origin. It fails closed on a missing or
// literal "null" origin — it never allowlists either — and the origin comparison
// is exact so a lookalike host such as "https://app.example.attacker.com" is
// rejected. SameSite=Lax on the cookie is defence in depth on top of this, set
// where the cookie is written (outer layer), not here.

import { ok, err, type Result } from "@/domain/result";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface CsrfRequest {
  /** HTTP method of the request. */
  readonly method: string;
  /** The `Sec-Fetch-Site` header value, or null when the browser did not send it. */
  readonly secFetchSite: string | null;
  /** The `Origin` header value, or null when absent. */
  readonly origin: string | null;
  /** Our own origin, derived from trusted server configuration. */
  readonly targetOrigin: string;
}

export type CsrfRejection = "cross-site" | "untrusted-origin";

/** Safe methods (GET/HEAD/OPTIONS) change no state and need no forgery check. */
export function isStateChanging(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

/**
 * Decide whether a request is allowed to change state, from the same-origin
 * evidence it carries. Safe methods pass unconditionally. For unsafe methods:
 * trust `Sec-Fetch-Site` when present (only "same-origin" passes); otherwise fall
 * back to an exact `Origin` match, treating a missing or "null" origin as untrusted.
 */
export function evaluateCsrf(
  req: CsrfRequest,
): Result<"same-origin", CsrfRejection> {
  if (!isStateChanging(req.method)) return ok("same-origin");

  if (req.secFetchSite !== null) {
    return req.secFetchSite === "same-origin" ? ok("same-origin") : err("cross-site");
  }

  // Legacy or crafted request with no Fetch-Metadata: fall back to Origin.
  if (req.origin === null || req.origin === "null") return err("untrusted-origin");
  return req.origin === req.targetOrigin ? ok("same-origin") : err("untrusted-origin");
}
