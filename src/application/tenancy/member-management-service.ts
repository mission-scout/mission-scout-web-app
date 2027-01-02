// Application layer: the invitation-lifecycle use-cases (UC31 invite, the accept
// flow, and revoke). Orchestrates the pure domain guards and the three ports
// (invitation store, email, token codec). Holds no HTTP, cookie, or Supabase detail,
// depends on the domain only, and is unit-tested with fakes to 100%. The database
// RPCs behind the gateway are the authoritative guard; this layer validates input at
// the edge and keeps the email send best-effort (repo ADR-0024, ADR-0025).

import { ok, isErr, type Result } from "@/domain/result";
import {
  validateInviteEmail,
  validateRole,
  type InviteEmailRejection,
  type InviteRoleRejection,
} from "@/domain/tenancy/member-management";
import type {
  Invitation,
  MemberManagementGateway,
  MemberGatewayError,
} from "@/application/tenancy/member-management-gateway";
import type { EmailGateway } from "@/application/tenancy/email-gateway";
import type { InviteTokenCodec } from "@/application/tenancy/invite-token";

/** Builds the absolute accept-link URL for a raw token (wired from the app origin). */
export type InviteLinkBuilder = (token: string) => string;

/** Inviting fails at input validation or at the gateway. */
export type InviteError =
  | InviteEmailRejection
  | InviteRoleRejection
  | MemberGatewayError;

/** The result of an invite attempt. */
export type InviteOutcome =
  | {
      readonly status: "invited";
      readonly invitation: Invitation;
      /** The raw link to show the admin once (copy/resend), same as the email's. */
      readonly inviteUrl: string;
      /** Whether the notification email was delivered (best-effort). */
      readonly emailSent: boolean;
    }
  | { readonly status: "already-member" };

export class MemberManagementService {
  constructor(
    private readonly gateway: MemberManagementGateway,
    private readonly email: EmailGateway,
    private readonly codec: InviteTokenCodec,
    private readonly buildInviteLink: InviteLinkBuilder,
  ) {}

  /**
   * Invite an email to the organization as `role`. Validates and normalizes the
   * address and role at the edge, mints a capability token (storing only its hash),
   * then — if a new invitation was created — builds the link, emails it best-effort,
   * and returns the link for the admin to copy or resend. An address already in the
   * organization short-circuits to "already-member" with no duplicate.
   */
  async invite(params: {
    orgId: string;
    orgName: string;
    email: string;
    role: string;
  }): Promise<Result<InviteOutcome, InviteError>> {
    const email = validateInviteEmail(params.email);
    if (isErr(email)) return email;
    const role = validateRole(params.role);
    if (isErr(role)) return role;

    const { token, tokenHash } = this.codec.generate();
    const invited = await this.gateway.inviteMember(
      params.orgId,
      email.value,
      role.value,
      tokenHash,
    );
    if (isErr(invited)) return invited;

    const invitation = invited.value;
    if (invitation === null) return ok({ status: "already-member" });

    const inviteUrl = this.buildInviteLink(token);
    const sent = await this.email.sendInvitationEmail({
      to: email.value,
      orgName: params.orgName,
      role: role.value,
      inviteUrl,
    });

    return ok({
      status: "invited",
      invitation,
      inviteUrl,
      emailSent: !isErr(sent),
    });
  }

  /**
   * Redeem an invite link. Hashes the raw token and asks the store to redeem it for
   * the signed-in user, returning the organization id joined. The database is the
   * single, single-use authority; any stale token comes back as "invalid-invite".
   */
  async redeem(rawToken: string): Promise<Result<string, MemberGatewayError>> {
    return this.gateway.redeemInvitation(this.codec.hash(rawToken));
  }

  /** Revoke a pending invitation (admin only). */
  async revoke(
    invitationId: string,
  ): Promise<Result<Invitation, MemberGatewayError>> {
    return this.gateway.revokeInvitation(invitationId);
  }

  /** List an organization's pending invitations (admin only). */
  async listPending(
    orgId: string,
  ): Promise<Result<readonly Invitation[], MemberGatewayError>> {
    return this.gateway.listPendingInvitations(orgId);
  }
}
