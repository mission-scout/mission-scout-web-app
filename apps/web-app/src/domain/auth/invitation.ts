// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Invite-gated activation for Google sign-in (requirements ADR-0041 decision 19;
// OWASP Email Validation and Verification Cheat Sheet, retrieved 2026-10-11).
//
// Access is never granted on a Google sign-in alone: a Google-verified email
// activates membership ONLY when it matches a PENDING invitation sent to that
// address. An email that matches no invitation gets no access, and an invitation
// that is already accepted or revoked cannot be redeemed again. Because the email
// the match is made against must be one the provider has VERIFIED (see
// identity.ts), an attacker cannot redeem an invitation for a mailbox they do not
// control.

import { ok, err, type Result } from "@/domain/result";

export type InvitationStatus = "pending" | "accepted" | "revoked";

export interface Invitation {
  /** The invited mailbox address. */
  readonly email: string;
  readonly status: InvitationStatus;
}

export type InvitationRejection = "no-matching-invite" | "invite-not-pending";

/**
 * Normalize an address for comparison: trim surrounding whitespace and lowercase.
 * Google addresses are case-insensitive. We compare the WHOLE address and do not
 * strip dots or "+tags", so an invitation must name the address the person
 * actually signs in with.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Match a Google-verified email against the organization's invitations. Returns
 * the pending invitation to redeem, or a rejection: no invitation for the address
 * at all, versus an invitation that exists but is no longer pending.
 */
export function matchInvitation(
  verifiedEmail: string,
  invitations: readonly Invitation[],
): Result<Invitation, InvitationRejection> {
  const target = normalizeEmail(verifiedEmail);
  const sameAddress = invitations.filter(
    (invite) => normalizeEmail(invite.email) === target,
  );
  if (sameAddress.length === 0) return err("no-matching-invite");
  const pending = sameAddress.find((invite) => invite.status === "pending");
  if (pending === undefined) return err("invite-not-pending");
  return ok(pending);
}
