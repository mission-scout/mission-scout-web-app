// Application layer: the identity policy for the Supabase-brokered Google flow.
//
// Supabase, as the OIDC relying party, has already verified the ID token's
// signature, audience, issuer and expiry during the code exchange; it does not
// re-expose the raw aud/exp to us. So this policy enforces, over the fields
// Supabase faithfully exposes, the checks that remain ours to make: the issuer is
// the one we expect (OAuth mix-up defence), the email is provider-verified (an
// unverified address is never trusted), and the account is linked by
// issuer+subject — never email alone, so an email reassigned at the provider
// cannot silently take over an account. The full raw-claims check (incl. aud and
// exp) stays in @/domain/auth/identity for a direct-ID-token path. See docs/adr/0005.

import { ok, err, type Result } from "@/domain/result";
import { identityKey, type FederatedIdentity } from "@/domain/auth/identity";
import type { BrokeredIdentity } from "@/application/auth/gateway";

/**
 * The OIDC issuer Google asserts. The single source of truth for both the
 * adapter's provider→issuer map and the issuer the service expects, so the two
 * cannot drift.
 */
export const GOOGLE_ISSUER = "https://accounts.google.com";

/** Why a brokered identity is refused. A subset of the raw-claims rejections. */
export type BrokeredRejection =
  | "malformed"
  | "issuer-mismatch"
  | "email-unverified";

/**
 * Apply our policy to the identity Supabase brokered. Order: well-formed first
 * (fail closed on any empty field), then the expected issuer, then an explicitly
 * verified email. On success, link by issuer+subject.
 */
export function verifyBrokeredIdentity(
  identity: BrokeredIdentity,
  expectedIssuer: string,
): Result<FederatedIdentity, BrokeredRejection> {
  if (
    identity.issuer === "" ||
    identity.subject === "" ||
    identity.email === ""
  ) {
    return err("malformed");
  }
  if (identity.issuer !== expectedIssuer) return err("issuer-mismatch");
  if (!identity.emailVerified) return err("email-unverified");
  return ok({
    key: identityKey(identity.issuer, identity.subject),
    email: identity.email,
  });
}
