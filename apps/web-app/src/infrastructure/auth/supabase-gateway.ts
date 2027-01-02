import { ok, err, type Result } from "@/domain/result";
import type {
  AuthGateway,
  OAuthRedirect,
  BrokeredIdentity,
  GatewayError,
} from "@/application/auth/gateway";
import { GOOGLE_ISSUER } from "@/application/auth/identity-policy";
import type { SupabaseClient, User } from "@supabase/supabase-js";

// Infrastructure: the Supabase adapter implementing the application's AuthGateway
// port with Supabase Auth (Google OIDC). Thin I/O — it translates Supabase's
// results into the port's Result type and maps a signed-in Supabase user to the
// BrokeredIdentity our policy consumes. Supabase, as the OIDC relying party, has
// already verified the ID token (signature, audience, issuer, expiry) once the
// exchange succeeds; we derive the issuer from the provider it reports and carry
// the subject and verified-email flag forward for our own policy (docs/adr/0005).
// Covered by integration tests (Supabase local) and the staging round-trip, not
// unit coverage (docs/adr/0003, 0004).

/** The providers we accept, each mapped to the OIDC issuer it is. */
const PROVIDER_ISSUER: Readonly<Record<string, string>> = {
  google: GOOGLE_ISSUER,
};

/** Map a signed-in Supabase user to the brokered identity, or null if unusable. */
function toBrokeredIdentity(user: User): BrokeredIdentity | null {
  const identity = user.identities?.find((i) =>
    Object.prototype.hasOwnProperty.call(PROVIDER_ISSUER, i.provider),
  );
  if (identity === undefined) return null;
  const attrs = identity.identity_data ?? {};
  const subject = typeof attrs.sub === "string" ? attrs.sub : "";
  if (subject === "") return null;
  const email =
    typeof attrs.email === "string" ? attrs.email : (user.email ?? "");
  return {
    issuer: PROVIDER_ISSUER[identity.provider],
    subject,
    email,
    emailVerified: attrs.email_verified === true,
  };
}

export class SupabaseAuthGateway implements AuthGateway {
  constructor(private readonly client: SupabaseClient) {}

  async beginSignIn(
    callbackUrl: string,
  ): Promise<Result<OAuthRedirect, GatewayError>> {
    const { data, error } = await this.client.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl },
    });
    if (error || !data?.url) return err("provider-unavailable");
    return ok({ url: data.url });
  }

  async completeSignIn(
    code: string,
  ): Promise<Result<BrokeredIdentity, GatewayError>> {
    const { data, error } = await this.client.auth.exchangeCodeForSession(code);
    if (error) return err("exchange-failed");
    if (!data.session || !data.user) return err("no-session");
    const identity = toBrokeredIdentity(data.user);
    if (identity === null) return err("no-session");
    return ok(identity);
  }

  async signOut(): Promise<Result<void, GatewayError>> {
    const { error } = await this.client.auth.signOut();
    if (error) return err("provider-unavailable");
    return ok(undefined);
  }
}
