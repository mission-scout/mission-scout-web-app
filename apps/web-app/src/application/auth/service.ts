// Application layer: the sign-in use-case. Orchestrates the AuthGateway port and
// the pure domain/application policy. Holds no HTTP, cookie, or provider detail
// (those live in the Supabase adapter and the route handlers) and depends on the
// domain only, so it is unit-tested with a fake gateway to 100%. See docs/adr/0004,
// docs/adr/0005.

import { isErr, type Result } from "@/domain/result";
import { safeRedirectPath } from "@/domain/auth/redirect";
import type { FederatedIdentity } from "@/domain/auth/identity";
import type {
  AuthGateway,
  GatewayError,
  OAuthRedirect,
} from "@/application/auth/gateway";
import {
  verifyBrokeredIdentity,
  type BrokeredRejection,
} from "@/application/auth/identity-policy";

/** A sign-in completion fails either at the gateway or at our identity policy. */
export type CompleteSignInError = GatewayError | BrokeredRejection;

export class AuthService {
  constructor(
    private readonly gateway: AuthGateway,
    /** The OIDC issuer we accept (Google). */
    private readonly expectedIssuer: string,
  ) {}

  /** Begin sign-in; resolves to the provider URL to redirect the browser to. */
  beginSignIn(
    callbackUrl: string,
  ): Promise<Result<OAuthRedirect, GatewayError>> {
    return this.gateway.beginSignIn(callbackUrl);
  }

  /**
   * Complete sign-in: exchange the callback code for a server-held session, then
   * apply our identity policy. A gateway failure or a policy rejection is returned
   * as a value, never thrown.
   */
  async completeSignIn(
    code: string,
  ): Promise<Result<FederatedIdentity, CompleteSignInError>> {
    const brokered = await this.gateway.completeSignIn(code);
    if (isErr(brokered)) return brokered;
    return verifyBrokeredIdentity(brokered.value, this.expectedIssuer);
  }

  /** Reduce a requested post-sign-in destination to a safe local path. */
  safeDestination(candidate: string | null): string {
    return safeRedirectPath(candidate);
  }

  /** End the current session. */
  signOut(): Promise<Result<void, GatewayError>> {
    return this.gateway.signOut();
  }
}
