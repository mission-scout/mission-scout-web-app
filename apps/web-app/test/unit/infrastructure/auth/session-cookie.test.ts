import { describe, it, expect } from "vitest";
import { SESSION_COOKIE_OPTIONS } from "@/infrastructure/auth/session-cookie";

// The owning-layer guarantee for the BFF session cookie (verifiable-quality-gates:
// prove the invariant where it is owned). The owasp-lints text gate cannot see
// these flags because both cookie write sites take them from this constant, so the
// real protection against a weakened session cookie is THIS test: it goes red if
// HttpOnly, Secure, or a cross-site-restricting SameSite is ever dropped. See
// docs/adr/0004, docs/adr/0005, and the ignore directives in update-session.ts.
// It also pins ADR-0004's `__Host-` decision: the name prefix plus the three
// preconditions the browser enforces for it (Secure, Path=/, no Domain).
describe("SESSION_COOKIE_OPTIONS (session hardening invariant)", () => {
  it("is HttpOnly, so page JavaScript cannot read the session cookie", () => {
    expect(SESSION_COOKIE_OPTIONS.httpOnly).toBe(true);
  });

  it("is Secure, so the cookie is only sent over HTTPS", () => {
    expect(SESSION_COOKIE_OPTIONS.secure).toBe(true);
  });

  it("restricts SameSite (never 'none'), as CSRF defence in depth", () => {
    expect(SESSION_COOKIE_OPTIONS.sameSite).toBe("lax");
    expect(SESSION_COOKIE_OPTIONS.sameSite).not.toBe("none");
  });

  it("is scoped to the whole site (Path=/)", () => {
    expect(SESSION_COOKIE_OPTIONS.path).toBe("/");
  });

  it("carries the `__Host-` name prefix (ADR-0004), locking the cookie to its host", () => {
    expect(SESSION_COOKIE_OPTIONS.name).toMatch(/^__Host-/);
  });

  it("meets every `__Host-` precondition the browser enforces (Secure, Path=/, no Domain)", () => {
    // If any of these is dropped while the name keeps the `__Host-` prefix, the
    // browser silently REFUSES to store the cookie and sign-in breaks — so the
    // prefix and these three must move together. No Domain attribute may be set.
    expect(SESSION_COOKIE_OPTIONS.secure).toBe(true);
    expect(SESSION_COOKIE_OPTIONS.path).toBe("/");
    expect("domain" in SESSION_COOKIE_OPTIONS).toBe(false);
  });
});
