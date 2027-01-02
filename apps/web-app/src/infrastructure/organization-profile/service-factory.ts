import { createSupabaseServerClient } from "@/infrastructure/auth/server-client";
import { SupabaseProfileFactsGateway } from "@/infrastructure/organization-profile/supabase-gateway";
import { StubExtractionAdapter } from "@/infrastructure/organization-profile/stub-extraction-adapter";
import { OrganizationProfileService } from "@/application/organization-profile/service";
import { EMPTY_SOURCE_GATE_CONFIG } from "@/domain/organization-profile/source-gate";

// Infrastructure: the composition root for the build-organization-profile use-case
// (UC78, repo ADR-0037). Wires the Supabase facts adapter (bound to the request's
// cookies, so every call runs as the signed-in member under RLS), the placeholder
// extraction adapter (replaced by Firecrawl + DeepSeek in a later slice), and the source
// gate's banned-host list into the service, so a route handler or server action asks for
// a ready service instead of repeating the wiring (mirrors the tenancy factory,
// docs/adr/0004).
//
// The banned-host list is empty for now; the source gate still refuses login-gated and
// private/internal (SSRF) targets from its built-in rules. The platform supplies the real
// banned list when the extractor is wired.
export async function organizationProfileServiceForRequest(): Promise<OrganizationProfileService> {
  const client = await createSupabaseServerClient();
  return new OrganizationProfileService(
    new SupabaseProfileFactsGateway(client),
    new StubExtractionAdapter(),
    EMPTY_SOURCE_GATE_CONFIG,
  );
}
