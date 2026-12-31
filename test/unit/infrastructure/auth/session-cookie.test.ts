import { describe, it, expect } from "vitest";
import { SESSION_COOKIE_OPTIONS } from "@/infrastructure/auth/session-cookie";

// The owning-layer guarantee for the BFF session cookie (verifiable-quality-gates:
// prove the invariant where it is owned). The owasp-lints text gate cannot see
// these flags because both cookie write sites take them from this constant, so the
// real protection against a weakened session cookie is THIS test: it goes red if
// HttpOnly, Secure, or a cross-site-restricting SameSite is ever dropped. See
// docs/adr/0004, docs/adr/0005, and the ignore directives in update-session.ts.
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
});
