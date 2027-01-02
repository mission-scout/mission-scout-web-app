// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// The organization-profile fact model and the rule for validating a fact the agent
// proposes before it is stored as a draft (UC78). Every proposed fact maps to a known
// catalog facet and carries its provenance — the source it was drawn from and a
// confidence level (requirements ADR-0005: provenance is carried by every stored item).
// Nothing here confirms a fact; a proposed fact is always a DRAFT until a member reviews
// it (UC79, slice 2).

import { ok, err, type Result } from "@/domain/result";
import { isFacetKey } from "@/domain/organization-profile/facet-catalog";

/** How sure the agent is of a proposed value (ADR-0005 provenance). */
export type Confidence = "low" | "medium" | "high";

export const CONFIDENCE_LEVELS: readonly Confidence[] = [
  "low",
  "medium",
  "high",
] as const;

/** The review lifecycle of a fact. A proposed fact starts as "draft" (UC78/UC79). */
export type FactStatus = "draft" | "confirmed" | "rejected";

/** The terminal statuses a review moves a draft fact to (never back to "draft"). */
export type ReviewedFactStatus = Exclude<FactStatus, "draft">;

/**
 * A member's review decision on a proposed draft fact (UC79): keep it (confirm) or
 * discard it (reject). Editing a fact's value is a separate action; this is the
 * keep/discard call that moves a draft out of review.
 */
export type FactReviewDecision = "confirm" | "reject";

export const FACT_REVIEW_DECISIONS: readonly FactReviewDecision[] = [
  "confirm",
  "reject",
] as const;

/** The terminal status each review decision moves a draft fact to. */
const DECISION_STATUS: Readonly<Record<FactReviewDecision, ReviewedFactStatus>> = {
  confirm: "confirmed",
  reject: "rejected",
};

/** Whether a string is a valid review decision (guards an untrusted request value). */
export function isFactReviewDecision(value: string): value is FactReviewDecision {
  return (FACT_REVIEW_DECISIONS as readonly string[]).includes(value);
}

/**
 * The status a review decision lands a draft fact in: confirm -> "confirmed", reject ->
 * "rejected". Pure mapping; the domain owns WHICH status a decision means. The separate,
 * load-bearing rule that only a DRAFT may be reviewed (and that a reviewed fact can never
 * change again) is owned atomically by the database (the conditional UPDATE and the
 * immutability trigger in the organization_profile_facts review migration, repo ADR-0040),
 * because only the database can enforce it without a read-then-write race. This mapping is
 * never a confirmed-to-rejected or draft-to-draft transition: the input is the decision,
 * not a status, so an already-reviewed fact cannot be re-mapped here.
 */
export function reviewedStatus(decision: FactReviewDecision): ReviewedFactStatus {
  return DECISION_STATUS[decision];
}

/** Inclusive bounds, kept in step with the organization_profile_facts migration. */
export const FACT_VALUE_MAX_LENGTH = 8000;
export const FACT_SOURCE_MAX_LENGTH = 2048;

/** The sentinel source for a fact a member typed in by hand to fill a gap (UC78). */
export const MEMBER_PROVIDED_SOURCE = "member-provided";

/** A raw fact as the extraction adapter proposes it, before validation. */
export interface ExtractedFact {
  readonly facetKey: string;
  readonly value: string;
  readonly source: string;
  readonly confidence: string;
}

/**
 * A validated, normalized proposed fact ready to be stored as a draft. Trimmed; the
 * facet key is known; the value and source are non-empty and within bounds; the
 * confidence is one of the three levels.
 */
export interface ProposedFact {
  readonly facetKey: string;
  readonly value: string;
  readonly source: string;
  readonly confidence: Confidence;
}

/** Why a proposed fact was refused (and therefore not stored). */
export type ProposedFactError =
  | "unknown-facet"
  | "empty-value"
  | "value-too-long"
  | "empty-source"
  | "source-too-long"
  | "invalid-confidence";

function isConfidence(value: string): value is Confidence {
  return (CONFIDENCE_LEVELS as readonly string[]).includes(value);
}

/**
 * Validate and normalize one extracted fact. Trims the value and source; requires the
 * facet key to be a known catalog facet, the value and source to be non-empty and
 * within bounds, and the confidence to be a valid level. Pure: no I/O, never throws.
 * An extractor that proposes a fact for an unknown facet is refused here, so a stored
 * draft can only ever reference a real template facet.
 */
export function validateProposedFact(
  extracted: ExtractedFact,
): Result<ProposedFact, ProposedFactError> {
  if (!isFacetKey(extracted.facetKey)) return err("unknown-facet");

  const value = extracted.value.trim();
  if (value.length === 0) return err("empty-value");
  if (value.length > FACT_VALUE_MAX_LENGTH) return err("value-too-long");

  const source = extracted.source.trim();
  if (source.length === 0) return err("empty-source");
  if (source.length > FACT_SOURCE_MAX_LENGTH) return err("source-too-long");

  if (!isConfidence(extracted.confidence)) return err("invalid-confidence");

  return ok({
    facetKey: extracted.facetKey,
    value,
    source,
    confidence: extracted.confidence,
  });
}
