// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Readiness gap analysis: given the facets an organization's profile already has, work
// out which template facets are still missing, grouped by the four readiness areas, and
// say which kind of funding each area helps win (UC78: "recommends the facts still worth
// adding, grouped by those areas" and "names which kind of funding the fact helps win").
//
// Because one fixed template and one facet catalog measure every organization (ADR-0059),
// the same gap analysis is consistent across all of them. The funding-by-area guidance
// is practitioner material, grounded in the requirements readiness plan (file 42) and
// its cited sources, not one binding rule; a funder's own current published criteria
// always take precedence (ADR-0059).

import {
  FACET_CATALOG,
  READINESS_AREAS,
  READINESS_AREA_LABELS,
  type ProfileFacet,
  type ReadinessArea,
} from "@/domain/organization-profile/facet-catalog";

// Which kind of funding each readiness area helps win, in plain language. Grounded in
// the requirements readiness plan (file 42, "Each kind of support rewards the same four
// blocks in a different mix", lines 113-115) and its cited sources:
//   [1] CCS Fundraising four-point grant score; [2] Candid corporate-partnership guide;
//   [3] IEG sponsorship "true fit"; [4] the three ways to earn from customers;
//   [5] Community Foundation of W. Mass. grant eligibility.
export const FUNDING_BY_AREA: Readonly<Record<ReadinessArea, string>> = {
  alignment:
    "Helps win partnerships and grants, where a strong mission and audience match is the first thing funders look for.",
  impact:
    "Helps win grants and partnerships, which want real, measured proof of your results, not just counts of what you did.",
  credibility:
    "Helps win grants, which check your basic facts like 501(c)(3) status and sound finances before anything else.",
  value_exchange:
    "Helps win sponsors and paying customers, who want a clear trade and a good fit with what you offer.",
};

/** The missing facets for one readiness area, with the funding the area helps win. */
export interface ReadinessAreaGap {
  readonly area: ReadinessArea;
  readonly label: string;
  /** Which kind of funding filling this area helps win (plain language). */
  readonly fundingItUnlocks: string;
  /** Template facets in this area the profile does not yet have. */
  readonly missingFacets: readonly ProfileFacet[];
}

/** The whole gap picture across the four areas. */
export interface ReadinessGaps {
  readonly areas: readonly ReadinessAreaGap[];
  /** Total number of template facets still missing across all areas. */
  readonly totalMissing: number;
}

/**
 * Compute the readiness gaps for a profile, given the set of facet keys it already has
 * at least one fact for. Returns every area with the template facets it is still missing
 * and the funding that area helps win. Pure: no I/O, never throws. An area with nothing
 * missing comes back with an empty missingFacets list, so callers can show progress as
 * well as gaps.
 */
export function computeReadinessGaps(
  presentFacetKeys: ReadonlySet<string>,
): ReadinessGaps {
  let totalMissing = 0;
  const areas: ReadinessAreaGap[] = READINESS_AREAS.map((area) => {
    const missingFacets = FACET_CATALOG.filter(
      (facet) => facet.area === area && !presentFacetKeys.has(facet.key),
    );
    totalMissing += missingFacets.length;
    return {
      area,
      label: READINESS_AREA_LABELS[area],
      fundingItUnlocks: FUNDING_BY_AREA[area],
      missingFacets,
    };
  });
  return { areas, totalMissing };
}
