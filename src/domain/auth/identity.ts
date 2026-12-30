// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Federated identity policy for Google sign-in (requirements ADR-0041 decisions
// 19/28/73; OWASP OAuth2 Cheat Sheet, retrieved 2026-10-11).
//
// Supabase Auth brokers the OpenID Connect flow and verifies the ID token's
// SIGNATURE. This module is the app's own policy ON TOP of that: it validates the
// claims the provider asserts and reduces a valid identity to the key the app
// links an account by. The account link is keyed on issuer + subject, NEVER on
// email alone (decision 28/73): an email reassigned at the provider must not be
// able to silently take over an existing account. Checking the issuer is also the
// OAuth mix-up defence, and restricting the audience keeps a token minted for a
// different client from being accepted here.

import { ok, err, type Result } from "@/domain/result";

export interface OidcClaims {
  /** Token issuer, e.g. "https://accounts.google.com". */
  readonly iss: string;
  /** Subject: the stable, per-issuer user identifier. */
  readonly sub: string;
  /** Audience: must be our own Google OAuth client id. */
  readonly aud: string;
  /** Expiry, epoch SECONDS (OIDC convention). */
  readonly exp: number;
  readonly email: string;
  /** Whether the provider asserts the email address is verified. */
  readonly emailVerified: boolean;
}

export interface ExpectedIdentity {
  /** The issuer we accept (Google). */
  readonly issuer: string;
  /** Our own OAuth client id. */
  readonly audience: string;
}

export interface FederatedIdentity {
  /** issuer|subject — the stable key an account is linked by. */
  readonly key: string;
  readonly email: string;
}

export type IdentityRejection =
  | "malformed"
  | "issuer-mismatch"
  | "audience-mismatch"
  | "expired"
  | "email-unverified";

/** Link key: issuer + subject, never email alone (requirements ADR-0041 dec. 28/73). */
export function identityKey(iss: string, sub: string): string {
  return `${iss}|${sub}`;
}

/**
 * Validate the claims Supabase asserts for a Google sign-in and, on success,
 * return the federated identity. Order of checks: well-formed claims first (fail
 * closed), then issuer (mix-up defence), audience restriction, expiry, and an
 * explicitly verified email (decision 28: an unverified email is refused).
 */
export function validateIdentity(
  claims: OidcClaims,
  expected: ExpectedIdentity,
  now: number,
): Result<FederatedIdentity, IdentityRejection> {
  if (
    claims.iss === "" ||
    claims.sub === "" ||
    claims.aud === "" ||
    claims.email === "" ||
    !Number.isFinite(claims.exp) ||
    !Number.isFinite(now)
  ) {
    return err("malformed");
  }
  if (claims.iss !== expected.issuer) return err("issuer-mismatch");
  if (claims.aud !== expected.audience) return err("audience-mismatch");
  if (claims.exp * 1000 <= now) return err("expired");
  if (!claims.emailVerified) return err("email-unverified");
  return ok({ key: identityKey(claims.iss, claims.sub), email: claims.email });
}
