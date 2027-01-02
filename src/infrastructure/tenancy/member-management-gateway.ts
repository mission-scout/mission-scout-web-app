import { ok, err, type Result } from "@/domain/result";
import type {
  Invitation,
  MemberManagementGateway,
  MemberGatewayError,
} from "@/application/tenancy/member-management-gateway";
import type { Role } from "@/domain/auth/authorization";
import type { InviteStatus } from "@/domain/tenancy/member-management";
import type { SupabaseClient } from "@supabase/supabase-js";

// Infrastructure: the Supabase adapter implementing the MemberManagementGateway port
// (repo ADR-0024). Thin I/O over the migration's SECURITY DEFINER RPCs, which hold
// the admin-only, one-pending-per-email, single-use, and never-zero-admins invariants
// in the database. The request's session cookies bind the call, so each RPC runs as
// the signed-in user and RLS applies. Never throws — every failure is a Result value.
// Covered by integration tests against a real Postgres, not unit coverage
// (docs/adr/0003, 0004).

// 28000 is raised when auth.uid() is null; 42501 is "insufficient privilege"
// (not an admin, or the EXECUTE grant). check_violation / no_data_found mark an
// invalid or stale invitation. Anything else fails closed.
function mapError(
  code: string | undefined,
  invalidMeans: MemberGatewayError,
): MemberGatewayError {
  if (code === "28000") return "not-authenticated";
  if (code === "42501") return "not-authorized";
  if (code === "23514" || code === "P0002") return invalidMeans; // check_violation / no_data_found
  return "failed";
}

interface InvitationRow {
  readonly id: string;
  readonly org_id: string;
  readonly email: string;
  readonly role: string;
  readonly status: string;
  readonly expires_at: string;
}

function toInvitation(value: unknown): Invitation | null {
  const row = (Array.isArray(value) ? value[0] : value) as
    | Partial<InvitationRow>
    | null
    | undefined;
  if (
    !row ||
    typeof row.id !== "string" ||
    typeof row.org_id !== "string" ||
    typeof row.email !== "string" ||
    typeof row.role !== "string" ||
    typeof row.status !== "string" ||
    typeof row.expires_at !== "string"
  ) {
    return null;
  }
  return {
    id: row.id,
    orgId: row.org_id,
    email: row.email,
    role: row.role as Role,
    status: row.status as InviteStatus,
    expiresAt: row.expires_at,
  };
}

export class SupabaseMemberManagementGateway
  implements MemberManagementGateway
{
  constructor(private readonly client: SupabaseClient) {}

  async inviteMember(
    orgId: string,
    email: string,
    role: Role,
    tokenHash: string,
  ): Promise<Result<Invitation | null, MemberGatewayError>> {
    const { data, error } = await this.client.rpc("invite_member", {
      p_org_id: orgId,
      p_email: email,
      p_role: role,
      p_token_hash: tokenHash,
    });
    if (error) return err(mapError(error.code, "failed"));
    // The RPC returns null when the address already belongs to a member.
    if (data === null || (Array.isArray(data) && data.length === 0)) {
      return ok(null);
    }
    const invitation = toInvitation(data);
    return invitation === null ? err("failed") : ok(invitation);
  }

  async redeemInvitation(
    tokenHash: string,
  ): Promise<Result<string, MemberGatewayError>> {
    const { data, error } = await this.client.rpc("redeem_invitation", {
      p_token_hash: tokenHash,
    });
    if (error) return err(mapError(error.code, "invalid-invite"));
    return typeof data === "string" ? ok(data) : err("failed");
  }

  async revokeInvitation(
    invitationId: string,
  ): Promise<Result<Invitation, MemberGatewayError>> {
    const { data, error } = await this.client.rpc("revoke_invitation", {
      p_invite_id: invitationId,
    });
    if (error) return err(mapError(error.code, "invalid-invite"));
    const invitation = toInvitation(data);
    return invitation === null ? err("failed") : ok(invitation);
  }

  async listPendingInvitations(
    orgId: string,
  ): Promise<Result<readonly Invitation[], MemberGatewayError>> {
    const { data, error } = await this.client
      .from("invitations")
      .select("id, org_id, email, role, status, expires_at")
      .eq("org_id", orgId)
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    if (error) return err(mapError(error.code, "failed"));
    const rows = Array.isArray(data) ? data : [];
    const invitations: Invitation[] = [];
    for (const row of rows) {
      const invitation = toInvitation(row);
      if (invitation === null) return err("failed");
      invitations.push(invitation);
    }
    return ok(invitations);
  }
}
