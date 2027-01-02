// Application layer: the use-case port for the invitation lifecycle (UC31 invite,
// the accept flow, and revoke). Depends on the domain only (code ADR-0002); the
// Supabase adapter in src/infrastructure IMPLEMENTS this, so the service is
// unit-tested with a fake and Postgres stays replaceable. Every call is server-side
// and runs through the migration's SECURITY DEFINER RPCs, which enforce the
// admin-only, one-pending-per-email, single-use, and never-zero-admins invariants in
// the database (repo ADR-0024). The adapter never throws — failure is a value.

import type { Result } from "@/domain/result";
import type { Role } from "@/domain/auth/authorization";
import type { InviteStatus } from "@/domain/tenancy/member-management";

/** An invitation as the data store returns it (the token hash is never exposed). */
export interface Invitation {
  readonly id: string;
  readonly orgId: string;
  readonly email: string;
  readonly role: Role;
  readonly status: InviteStatus;
  readonly expiresAt: string;
}

/**
 * Why a gateway call could not complete, mapped from the database by the adapter:
 * - not-authenticated: no signed-in user (SQLSTATE 28000).
 * - not-authorized: the caller is not an admin of the organization (42501).
 * - invalid-invite: the token/invitation is unknown, used, revoked, or expired.
 * - failed: any other error (fail closed).
 */
export type MemberGatewayError =
  | "not-authenticated"
  | "not-authorized"
  | "invalid-invite"
  | "failed";

/** The boundary to the invitation store (Supabase Postgres + the RPCs). */
export interface MemberManagementGateway {
  /**
   * Invite an email to the organization as `role`, storing only the token's hash.
   * Returns the pending invitation, or `null` when the address already belongs to a
   * member (the "already a member" short-circuit — no duplicate, UC31).
   */
  inviteMember(
    orgId: string,
    email: string,
    role: Role,
    tokenHash: string,
  ): Promise<Result<Invitation | null, MemberGatewayError>>;

  /**
   * Redeem an invite link by its token hash for the signed-in user, returning the
   * organization id joined. Single-use and idempotent in the database; an unknown,
   * used, revoked, or expired token is `invalid-invite`.
   */
  redeemInvitation(
    tokenHash: string,
  ): Promise<Result<string, MemberGatewayError>>;

  /** Revoke a pending invitation (admin only), returning the revoked row. */
  revokeInvitation(
    invitationId: string,
  ): Promise<Result<Invitation, MemberGatewayError>>;

  /** List an organization's pending invitations (admin only, for the Pending tab). */
  listPendingInvitations(
    orgId: string,
  ): Promise<Result<readonly Invitation[], MemberGatewayError>>;
}
