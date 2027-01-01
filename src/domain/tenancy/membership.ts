// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Tenancy guard (repo ADR-0013; requirements ADR-0009 and ADR-0024). Row-level
// security in Postgres is the AUTHORITATIVE isolation control. This pure guard is
// the defense-in-depth second layer: the application resolves which organization a
// signed-in user may act in, and refuses any organization they do not belong to,
// before a query ever reaches the database. It never widens access — it only
// confirms a membership the RLS policies independently enforce.

import { ok, err, type Result } from "@/domain/result";
import type { Role } from "@/domain/auth/authorization";

export interface Membership {
  readonly orgId: string;
  readonly role: Role;
}

export type TenancyDenial = "not-a-member";

/** The organization ids a user belongs to, deduplicated, first-seen order kept. */
export function organizationsOf(memberships: readonly Membership[]): string[] {
  const seen = new Set<string>();
  const ids: string[] = [];
  for (const membership of memberships) {
    if (!seen.has(membership.orgId)) {
      seen.add(membership.orgId);
      ids.push(membership.orgId);
    }
  }
  return ids;
}

/**
 * Resolve the organization a signed-in user may act in. Returns the membership
 * (which carries the role) when the user belongs to `requestedOrgId`, or
 * "not-a-member" otherwise. Deny by default: an empty membership set, or an
 * organization the user does not belong to, is refused.
 */
export function resolveActiveOrg(
  memberships: readonly Membership[],
  requestedOrgId: string,
): Result<Membership, TenancyDenial> {
  const membership = memberships.find((m) => m.orgId === requestedOrgId);
  if (membership === undefined) return err("not-a-member");
  return ok(membership);
}
