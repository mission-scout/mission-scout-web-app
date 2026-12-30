// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Safe post-sign-in redirect (OWASP Unvalidated Redirects and Forwards, and the
// open-redirect control from the OAuth2 Cheat Sheet, retrieved 2026-10-11).
//
// After sign-in the app sends the user to a "next" destination that can come from
// a request parameter. An attacker who controls that parameter could bounce the
// freshly signed-in user — and their new session — to an external site. So the
// destination is accepted ONLY when it is a local path on our own origin: a
// single leading slash, not protocol-relative ("//host"), no backslashes (which
// some browsers normalize to slashes), and no control characters (which could
// split headers). Anything else falls back to the app root.

// CR/LF and the C0 controls (header splitting), plus DEL, the C1 controls, and
// the Unicode line/paragraph separators — rejected as defence in depth even
// though such a local path would already be percent-encoded in a Location header.
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/**
 * Reduce a candidate redirect target to a safe local path, or the fallback.
 * `null` (no destination requested) yields the fallback.
 */
export function safeRedirectPath(
  candidate: string | null,
  fallback = "/",
): string {
  if (candidate === null) return fallback;
  if (!candidate.startsWith("/")) return fallback; // relative or scheme-bearing (http:, javascript:)
  if (candidate.startsWith("//")) return fallback; // protocol-relative //evil.example
  if (candidate.includes("\\")) return fallback; // backslash tricks: /\evil, /a\b
  if (CONTROL_CHARS.test(candidate)) return fallback; // CR/LF and other control chars
  return candidate;
}
