import { createSupabaseServerClient } from "@/infrastructure/auth/server-client";
import { SupabaseTenancyGateway } from "@/infrastructure/tenancy/supabase-gateway";
import { OrganizationService } from "@/application/tenancy/service";

// Infrastructure: the composition root for the create-organization use-case. Wires
// the Supabase adapter (bound to the current request's cookies, so the RPC runs as
// the signed-in user) into the OrganizationService, so the route handler asks for a
// ready service instead of repeating the wiring (docs/adr/0004).
export async function organizationServiceForRequest(): Promise<OrganizationService> {
  const client = await createSupabaseServerClient();
  return new OrganizationService(new SupabaseTenancyGateway(client));
}
