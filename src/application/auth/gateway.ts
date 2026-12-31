// Application layer: the use-case port to the identity provider. Depends on the
// domain only (code ADR-0002 dependency rule); the Supabase adapter in
// src/infrastructure/auth IMPLEMENTS this interface, so the service layer is
// testable with a fake and the provider stays replaceable (docs/adr/0004 BFF,
// docs/adr/0005 brokered-identity composition).
//
// Every call is server-side (BFF): the browser never holds a provider token.

import type { Result } from "@/domain/result";

/** The provider URL the browser must be redirected to, to begin Google sign-in. */
export interface OAuthRedirect {
  readonly url: string;
}

/**
 * The identity fields Supabase faithfully exposes after it has, as the OIDC
 * relying party, verified the Google ID token (signature, audience, issuer and
 * expiry) during the code exchange. Our application policy re-checks the issuer
 * and the verified email and links the account by issuer+subject; the raw aud/exp
 * are verified upstream by Supabase and not re-exposed here (docs/adr/0005).
 */
export interface BrokeredIdentity {
  /** The provider that asserted the identity, e.g. "https://accounts.google.com". */
  readonly issuer: string;
  /** The stable, per-issuer user id (the OIDC "sub"). */
  readonly subject: string;
  readonly email: string;
  /** Whether the provider asserts the email address is verified. */
  readonly emailVerified: boolean;
}

/** Why a gateway call could not complete. Distinct from our policy rejections. */
export type GatewayError =
  | "provider-unavailable"
  | "exchange-failed"
  | "no-session";

/**
 * The boundary to the identity provider (Supabase Auth brokering Google OIDC).
 */
export interface AuthGateway {
  /**
   * Begin the OIDC flow. `callbackUrl` is our own absolute `/auth/callback` URL
   * the provider returns to. Resolves to the provider URL to redirect to.
   */
  beginSignIn(callbackUrl: string): Promise<Result<OAuthRedirect, GatewayError>>;
  /**
   * Exchange the one-time `code` from the callback for a server-held session,
   * returning the brokered identity of the signed-in user.
   */
  completeSignIn(code: string): Promise<Result<BrokeredIdentity, GatewayError>>;
  /** End the current session (clears the server-held session cookies). */
  signOut(): Promise<Result<void, GatewayError>>;
}
