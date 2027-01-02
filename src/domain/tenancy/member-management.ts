// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Member-management guards (repo ADR-0024; use cases UC31-33). The database is the
// AUTHORITATIVE guard for every invariant — admin-only management, one pending invite
// per (org, email), never zero admins (race-proof trigger), single-use token — via
// RLS, constraints, and the migration's RPCs. These pure functions are the
// defense-in-depth edge: they validate and normalize input before it reaches the
// database, and express the same rules as values so the service can answer clearly
// without a round-trip. They never widen what the database enforces.

import { ok, err, type Result } from "@/domain/result";
import { normalizeEmail } from "@/domain/auth/invitation";
import type { Role } from "@/domain/auth/authorization";

// Bounds mirror the `invitations.email` CHECK in the migration, so the edge and the
// database agree on what a storable address is.
export const INVITE_EMAIL_MIN_LENGTH = 3;
export const INVITE_EMAIL_MAX_LENGTH = 320;

export type InviteEmailRejection = "empty" | "too-long";

/**
 * Validate and normalize an invited address (trimmed, lowercased). The database
 * stores the normalized form and enforces one pending invite per (org, email), so
 * normalizing here keeps the two in step and the unique index un-bypassable by case
 * or whitespace (ADR-0024 F6). The address is display/audit only — the token, not the
 * email, gates redemption — so this checks storability, not deliverability.
 */
export function validateInviteEmail(
  email: string,
): Result<string, InviteEmailRejection> {
  const normalized = normalizeEmail(email);
  if (normalized.length < INVITE_EMAIL_MIN_LENGTH) return err("empty");
  if (normalized.length > INVITE_EMAIL_MAX_LENGTH) return err("too-long");
  return ok(normalized);
}

const INVITE_ROLES: readonly Role[] = ["member", "admin"];

export type InviteRoleRejection = "invalid-role";

/** Validate a requested role against the flat role model (repo ADR-0013). */
export function validateRole(role: string): Result<Role, InviteRoleRejection> {
  return (INVITE_ROLES as readonly string[]).includes(role)
    ? ok(role as Role)
    : err("invalid-role");
}

export type InviteStatus = "pending" | "accepted" | "revoked";

export interface RedeemableInvite {
  readonly status: InviteStatus;
  readonly expiresAt: Date;
}

export type InviteRedeemRejection = "not-pending" | "expired";

/**
 * Whether a pending, unexpired invite may still be redeemed. The database makes the
 * final, authoritative call under a row lock (single-use); this mirrors the rule so
 * the accept route can explain a stale link. A used or revoked invite is not pending;
 * an invite whose expiry has passed is expired.
 */
export function isInviteRedeemable(
  invite: RedeemableInvite,
  now: Date,
): Result<void, InviteRedeemRejection> {
  if (invite.status !== "pending") return err("not-pending");
  if (invite.expiresAt.getTime() <= now.getTime()) return err("expired");
  return ok(undefined);
}

export type LastAdminRejection = "would-orphan-organization";

/**
 * Whether an admin may be removed or demoted, given how many OTHER admins of the
 * organization remain. Admins may remove or demote each other; only the final admin
 * is protected (ADR-0024, owner decision). The database trigger is the authoritative,
 * race-proof guard; this mirrors it for a friendly pre-check and message.
 */
export function canRemoveOrDemoteAdmin(
  otherAdminCount: number,
): Result<void, LastAdminRejection> {
  return otherAdminCount > 0 ? ok(undefined) : err("would-orphan-organization");
}
