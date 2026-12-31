import { createSupabaseServerClient } from "@/infrastructure/auth/server-client";
import { SupabaseAuthGateway } from "@/infrastructure/auth/supabase-gateway";
import { AuthService } from "@/application/auth/service";
import { GOOGLE_ISSUER } from "@/application/auth/identity-policy";

// Infrastructure: the composition root for the sign-in use-case. Wires the
// Supabase adapter (bound to the current request's cookies) into the AuthService,
// so each route handler asks for a ready service instead of repeating the wiring
// (docs/adr/0004). One place to construct the adapter keeps the entrypoints thin.
export async function authServiceForRequest(): Promise<AuthService> {
  const client = await createSupabaseServerClient();
  return new AuthService(new SupabaseAuthGateway(client), GOOGLE_ISSUER);
}
