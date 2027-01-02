// Presentation view-model for the "What I found" review screen (UC79; repo ADR-0040),
// cloned from Figma frame 186:119. Pure and framework-free (src/lib/** is covered to 100%):
// it turns the stored profile facts into exactly what the screen renders — the Foundations
// grid (a fixed set of headline facets, each found or "Not found yet"), the "Also noticed"
// list (everything else the agent found), the "still missing" headline labels, and the
// found/missing counts. No React, no fetch; the client island renders this and posts a
// member's confirm decision.

import type { StoredFact } from "@/application/organization-profile/gateway";
import { findFacet } from "@/domain/organization-profile/facet-catalog";

/**
 * The headline facets shown in the frame's "Foundations" grid, in order, with the short
 * labels the frame uses (the catalog's full labels — e.g. "Legal name" — are longer; the
 * review screen uses these headline forms). Chosen to match frame 186:119 exactly; any
 * change to the set or labels is a design decision recorded in repo ADR-0040, not invented
 * per render.
 */
export const FOUNDATION_FACETS: readonly { readonly key: string; readonly label: string }[] =
  [
    { key: "legal_name", label: "Name" },
    { key: "locations_and_service_area", label: "Location" },
    { key: "business_entity_type", label: "Business Entity" },
    { key: "mission_statement", label: "Mission Statement" },
    { key: "vision_statement", label: "Vision Statement" },
  ] as const;

const FOUNDATION_KEYS: ReadonlySet<string> = new Set(
  FOUNDATION_FACETS.map((f) => f.key),
);

/** One reviewable card: a fact that was found, or a foundation facet that was not. */
export interface ReviewCard {
  /** The fact's id, present only when a fact was found (so it can be confirmed). */
  readonly factId: string | null;
  /** The display label (a foundation headline, or the catalog label for "also noticed"). */
  readonly label: string;
  /** The found value, or null when nothing was found for a foundation facet. */
  readonly value: string | null;
  /** Provenance to show in the "From …" chip; null when nothing was found. */
  readonly source: string | null;
  /** Review state: "found" = a draft awaiting confirmation; "confirmed"; "missing". */
  readonly state: "found" | "confirmed" | "missing";
}

/** Everything the review screen needs, derived from the profile's facts. */
export interface ReviewView {
  readonly foundations: readonly ReviewCard[];
  readonly alsoNoticed: readonly ReviewCard[];
  /** Foundation labels still missing, for the "Still missing: …" headline. */
  readonly missingLabels: readonly string[];
  readonly foundCount: number;
  readonly missingCount: number;
}

/** The newest non-rejected fact for a facet, or undefined. Facts arrive newest-first. */
function liveFactFor(
  facts: readonly StoredFact[],
  facetKey: string,
): StoredFact | undefined {
  return facts.find((f) => f.facetKey === facetKey && f.status !== "rejected");
}

/**
 * Build the review view from the profile's facts (every status). Rejected facts are
 * discarded (they were reviewed away). A confirmed or draft fact is "found"; a confirmed
 * one shows the checkmark and is no longer reviewable. A foundation facet with no live
 * fact is a "missing" card ("Not found yet"). "Also noticed" is every live fact whose
 * facet is not a foundation, in the order the store returned them (newest first).
 */
export function buildReviewView(facts: readonly StoredFact[]): ReviewView {
  const foundations: ReviewCard[] = FOUNDATION_FACETS.map(({ key, label }) => {
    const fact = liveFactFor(facts, key);
    if (!fact) {
      return { factId: null, label, value: null, source: null, state: "missing" };
    }
    return {
      factId: fact.id,
      label,
      value: fact.value,
      source: fact.source,
      state: fact.status === "confirmed" ? "confirmed" : "found",
    };
  });

  const alsoNoticed: ReviewCard[] = facts
    .filter((f) => f.status !== "rejected" && !FOUNDATION_KEYS.has(f.facetKey))
    .map((f) => ({
      factId: f.id,
      label: findFacet(f.facetKey)?.label ?? f.facetKey,
      value: f.value,
      source: f.source,
      state: f.status === "confirmed" ? "confirmed" : "found",
    }));

  const missing = foundations.filter((c) => c.state === "missing");
  return {
    foundations,
    alsoNoticed,
    missingLabels: missing.map((c) => c.label),
    foundCount: foundations.length - missing.length + alsoNoticed.length,
    missingCount: missing.length,
  };
}
