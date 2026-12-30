// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Role authorization for UC21 (requirements ADR-0042, owner decision "fully
// flat"). The ONLY capability an admin has that a member does not is managing
// membership: inviting a person, removing a person, or setting a person's role.
// Every other capability of a signed-in user is available to any member. So
// authorization turns on a single question — is this capability one of the
// membership-management ones? — and is decided HERE, on the server, so it holds
// even when the UI hides a control (UC21: "a directly called action is still
// role-checked on the server").
//
// OWASP Authorization Cheat Sheet (retrieved 2026-10-11): enforce access control
// server-side, deny by default, and check it at the point the action is performed.

import { ok, err, type Result } from "@/domain/result";

export type Role = "member" | "admin";

/** The capabilities reserved to admins — managing who belongs and their role. */
export const MEMBERSHIP_MANAGEMENT_CAPABILITIES = [
  "invite-member",
  "remove-member",
  "set-member-role",
] as const;

export type MembershipCapability =
  (typeof MEMBERSHIP_MANAGEMENT_CAPABILITIES)[number];

export type AuthzDenial = "forbidden";

/** True when the capability is one only an admin may exercise. */
export function isMembershipManagement(
  capability: string,
): capability is MembershipCapability {
  return (MEMBERSHIP_MANAGEMENT_CAPABILITIES as readonly string[]).includes(
    capability,
  );
}

/**
 * Authorize a signed-in user with `role` to exercise `capability`. Only
 * membership-management capabilities require admin; everything else is allowed to
 * any member. Deny-by-default is preserved: a membership-management capability for
 * a non-admin is "forbidden".
 */
export function authorize(
  role: Role,
  capability: string,
): Result<"allowed", AuthzDenial> {
  if (isMembershipManagement(capability) && role !== "admin") {
    return err("forbidden");
  }
  return ok("allowed");
}
