// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Organization creation input rules (UC29; requirements ADR-0024, ADR-0005). A
// member names a new organization; naming is the one piece of create-org that is a
// pure decision, so it lives here, while the privileged insert is done by the
// database `create_organization` RPC (repo ADR-0013), which also makes the creator
// an admin. The rules: a name is required and length-bounded; surrounding
// whitespace is not significant, so it is trimmed before the length checks and
// before storage. The stored name is rendered as plain text, never markup
// (requirements ADR-0043), so output safety is handled at render time, not here.

import { ok, err, type Result } from "@/domain/result";

/** Inclusive bounds on a stored organization name, measured after trimming. */
export const ORG_NAME_MIN_LENGTH = 1;
export const ORG_NAME_MAX_LENGTH = 100;

/** Why a proposed organization name was refused. */
export type OrgNameError = "empty" | "too-long";

/**
 * A validated, trimmed organization name. Branded so a raw string cannot be passed
 * where a checked name is required without first going through validation.
 */
export type OrganizationName = string & { readonly __brand: "OrganizationName" };

/**
 * Validate and normalize a raw organization name. Trims surrounding whitespace,
 * then requires a non-empty name no longer than ORG_NAME_MAX_LENGTH. Returns the
 * normalized name, or the reason it was refused. Pure: no I/O, never throws.
 */
export function validateOrganizationName(
  raw: string,
): Result<OrganizationName, OrgNameError> {
  const name = raw.trim();
  if (name.length < ORG_NAME_MIN_LENGTH) return err("empty");
  if (name.length > ORG_NAME_MAX_LENGTH) return err("too-long");
  return ok(name as OrganizationName);
}
