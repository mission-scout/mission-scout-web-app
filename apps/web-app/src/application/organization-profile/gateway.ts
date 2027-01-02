// Application layer: the port to the organization-profile facts store (UC78; the
// organization_profile_facts table + its member-scoped RLS, repo ADR-0037). The Supabase
// adapter in src/infrastructure IMPLEMENTS this; the service is unit-tested with a fake,
// so Postgres stays replaceable and the use-case logic holds no SQL. Every call runs as
// the signed-in member through RLS, so a member can only ever read or propose facts for
// an organization they belong to — cross-org access is denied by the database, not by
// this code. The adapter never throws; failure is a Result value.

import type { Result } from "@/domain/result";
import type {
  Confidence,
  FactStatus,
  ProposedFact,
  ReviewedFactStatus,
} from "@/domain/organization-profile/profile-fact";

export type { ReviewedFactStatus };

/** A profile fact as the store returns it. */
export interface StoredFact {
  readonly id: string;
  readonly orgId: string;
  readonly facetKey: string;
  readonly value: string;
  readonly source: string;
  readonly confidence: Confidence;
  readonly status: FactStatus;
  readonly createdAt: string;
}

/**
 * Why a facts-store call could not complete, mapped from the database by the adapter:
 * - not-authenticated: no signed-in user (SQLSTATE 28000).
 * - not-authorized: the caller is not a member of the organization (RLS matched no row).
 * - failed: any other error (fail closed).
 */
export type ProfileFactsGatewayError =
  | "not-authenticated"
  | "not-authorized"
  | "failed";

/**
 * Why a review could not be applied. Adds one case to the read/write errors:
 * - not-reviewable: no DRAFT fact with that id exists for the organization — it was
 *   already confirmed or rejected (review is once-only), never existed, or belongs to
 *   another tenant. The conditional update matched no row; the caller sees one clear
 *   "already reviewed or not found" outcome and no fact is changed.
 */
export type ReviewFactError = ProfileFactsGatewayError | "not-reviewable";

/** The boundary to the organization_profile_facts store. */
export interface ProfileFactsGateway {
  /**
   * Store a batch of proposed facts as drafts for the organization, returning the rows
   * as stored. An empty batch stores nothing and returns an empty list. RLS requires the
   * caller to be a member of the organization.
   */
  proposeFacts(
    orgId: string,
    facts: readonly ProposedFact[],
  ): Promise<Result<readonly StoredFact[], ProfileFactsGatewayError>>;

  /**
   * List all of an organization's profile facts (every status), most recent first. RLS
   * returns only facts for an organization the caller belongs to.
   */
  listFacts(
    orgId: string,
  ): Promise<Result<readonly StoredFact[], ProfileFactsGatewayError>>;

  /**
   * Apply a member's review to one DRAFT fact: move it to "confirmed" or "rejected" and
   * return the updated row. The move is a single conditional update (… where id = $ and
   * status = 'draft'), so it is atomic and once-only: two concurrent reviews of the same
   * fact cannot both win, and a fact already reviewed (or not owned by the caller's org)
   * matches no row and yields "not-reviewable". RLS still scopes the update to the
   * caller's organizations; the database trigger keeps the fact's content unchanged and
   * records who reviewed it and when (repo ADR-0040).
   */
  reviewFact(
    orgId: string,
    factId: string,
    status: ReviewedFactStatus,
  ): Promise<Result<StoredFact, ReviewFactError>>;
}
