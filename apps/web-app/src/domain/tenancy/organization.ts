// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Organization creation input rules (UC29; requirements ADR-0024, ADR-0005). A
// member names a new organization and may describe it. Naming and the profile facts
// are the pieces of create-org that are pure decisions, so they live here, while the
// privileged insert is done by the database `create_organization` RPC (repo
// ADR-0013, repo ADR-0021), which also makes the creator an admin.
//
// The name is required and length-bounded. The profile facts — website, legal
// entity, country, region — are OPTIONAL but recommended (requirements files 41/42:
// "recommend facets, prompt only for real gaps"), so a blank one is normalized to
// null rather than refused, and only a non-blank value that is malformed is
// rejected. Surrounding whitespace is never significant, so every field is trimmed
// before its checks and before storage. Stored values are rendered as plain text,
// never markup (requirements ADR-0043), so output safety is handled at render time.

import { ok, err, type Result } from "@/domain/result";

/** Inclusive bounds on a stored organization name, measured after trimming. */
export const ORG_NAME_MIN_LENGTH = 1;
export const ORG_NAME_MAX_LENGTH = 100;
/** Inclusive upper bounds on the optional profile fields, measured after trimming. */
export const ORG_WEBSITE_MAX_LENGTH = 2048;
export const ORG_LEGAL_ENTITY_MAX_LENGTH = 80;
export const ORG_REGION_MAX_LENGTH = 80;

/** Why a proposed organization name was refused. */
export type OrgNameError = "empty" | "too-long";
/** Why an optional profile field was refused (a blank field is never refused). */
export type OrgProfileFieldError =
  | "website-invalid"
  | "website-too-long"
  | "legal-entity-too-long"
  | "country-invalid"
  | "region-too-long";
/** Any reason create-org input was refused. */
export type OrgProfileError = OrgNameError | OrgProfileFieldError;

/**
 * A validated, trimmed organization name. Branded so a raw string cannot be passed
 * where a checked name is required without first going through validation.
 */
export type OrganizationName = string & { readonly __brand: "OrganizationName" };

/** Raw create-org input, as the form delivers it. Every field arrives as a string. */
export interface OrganizationProfileInput {
  readonly name: string;
  readonly website?: string;
  readonly legalEntity?: string;
  readonly country?: string;
  readonly region?: string;
}

/**
 * A validated, normalized organization profile ready for storage. The name is
 * branded; each optional fact is either a trimmed value or null (never "").
 */
export interface OrganizationProfile {
  readonly name: OrganizationName;
  readonly website: string | null;
  readonly legalEntity: string | null;
  readonly country: string | null;
  readonly region: string | null;
}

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

/**
 * Validate an optional website. A blank (missing or whitespace-only) value is fine
 * and normalizes to null. A non-blank value must be an http(s) URL within the length
 * bound; any other shape (no scheme, a non-web scheme such as javascript:, or an
 * unparseable string) is refused. Returning http(s)-only closes the stored-link
 * attack surface (OWASP Unvalidated Redirects / XSS via javascript: URLs).
 */
export function validateWebsite(
  raw: string | undefined,
): Result<string | null, OrgProfileFieldError> {
  const value = (raw ?? "").trim();
  if (value.length === 0) return ok(null);
  if (value.length > ORG_WEBSITE_MAX_LENGTH) return err("website-too-long");
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return err("website-invalid");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return err("website-invalid");
  }
  return ok(value);
}

/** Validate an optional, bounded free-text field (legal entity, region). */
function validateOptionalText(
  raw: string | undefined,
  max: number,
  tooLong: OrgProfileFieldError,
): Result<string | null, OrgProfileFieldError> {
  const value = (raw ?? "").trim();
  if (value.length === 0) return ok(null);
  if (value.length > max) return err(tooLong);
  return ok(value);
}

/**
 * Validate an optional country. A blank value normalizes to null. A non-blank value
 * must be an ISO-3166-1 alpha-2 code shape (two letters), normalized to uppercase.
 * The shape is the backstop; the UI offers the curated country list. Adequacy limit:
 * this checks the shape, not membership in the real ISO list, so a well-formed but
 * unassigned code such as "ZZ" passes here and is caught only by the UI's options.
 */
export function validateCountry(
  raw: string | undefined,
): Result<string | null, OrgProfileFieldError> {
  const value = (raw ?? "").trim().toUpperCase();
  if (value.length === 0) return ok(null);
  if (!/^[A-Z]{2}$/.test(value)) return err("country-invalid");
  return ok(value);
}

/**
 * Validate and normalize the whole create-org input. The name is required; each
 * profile fact is optional and validated only when present. Fails with the first
 * reason found, checked name-first then in field order, so a single refusal is
 * surfaced to the form. Pure: no I/O, never throws.
 */
export function validateOrganizationProfile(
  input: OrganizationProfileInput,
): Result<OrganizationProfile, OrgProfileError> {
  const name = validateOrganizationName(input.name);
  if (!name.ok) return name;

  const website = validateWebsite(input.website);
  if (!website.ok) return website;

  const legalEntity = validateOptionalText(
    input.legalEntity,
    ORG_LEGAL_ENTITY_MAX_LENGTH,
    "legal-entity-too-long",
  );
  if (!legalEntity.ok) return legalEntity;

  const country = validateCountry(input.country);
  if (!country.ok) return country;

  const region = validateOptionalText(
    input.region,
    ORG_REGION_MAX_LENGTH,
    "region-too-long",
  );
  if (!region.ok) return region;

  return ok({
    name: name.value,
    website: website.value,
    legalEntity: legalEntity.value,
    country: country.value,
    region: region.value,
  });
}
