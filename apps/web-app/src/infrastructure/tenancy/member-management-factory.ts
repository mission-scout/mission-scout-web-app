import { createSupabaseServerClient } from "@/infrastructure/auth/server-client";
import { SupabaseMemberManagementGateway } from "@/infrastructure/tenancy/member-management-gateway";
import { ResendEmailGateway } from "@/infrastructure/tenancy/resend-email-gateway";
import { NodeInviteTokenCodec } from "@/infrastructure/tenancy/invite-token-codec";
import {
  MemberManagementService,
  type InviteLinkBuilder,
} from "@/application/tenancy/member-management-service";

// Infrastructure: the composition root for the invitation-lifecycle use-cases. Wires
// the Supabase adapter (bound to the request's cookies, so each RPC runs as the
// signed-in user under RLS), the Resend email adapter, and the node:crypto token
// codec into the service, so a route handler asks for a ready service instead of
// repeating the wiring (docs/adr/0004). The accept link is built from the request's
// own origin, so it is correct in every environment (preview, production) without a
// separate configured URL — the raw token is URL-safe base64url.
export async function memberManagementServiceForRequest(
  origin: string,
): Promise<MemberManagementService> {
  const client = await createSupabaseServerClient();
  const buildInviteLink: InviteLinkBuilder = (token) =>
    `${origin}/invite/${encodeURIComponent(token)}`;
  return new MemberManagementService(
    new SupabaseMemberManagementGateway(client),
    new ResendEmailGateway(),
    new NodeInviteTokenCodec(),
    buildInviteLink,
  );
}
