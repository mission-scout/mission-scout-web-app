import { describe, it, expect } from "vitest";
import {
  computeReadinessGaps,
  FUNDING_BY_AREA,
} from "@/domain/organization-profile/readiness";
import {
  FACET_CATALOG,
  READINESS_AREAS,
} from "@/domain/organization-profile/facet-catalog";

describe("computeReadinessGaps", () => {
  it("reports every template facet as missing for an empty profile", () => {
    const gaps = computeReadinessGaps(new Set());
    expect(gaps.totalMissing).toBe(FACET_CATALOG.length);
    expect(gaps.areas).toHaveLength(READINESS_AREAS.length);
  });

  it("groups missing facets under their readiness area with the funding it unlocks", () => {
    const gaps = computeReadinessGaps(new Set());
    for (const area of gaps.areas) {
      expect(area.fundingItUnlocks).toBe(FUNDING_BY_AREA[area.area]);
      expect(area.label.length).toBeGreaterThan(0);
      for (const facet of area.missingFacets) {
        expect(facet.area).toBe(area.area);
      }
    }
  });

  it("excludes a facet that already has a (non-rejected) fact", () => {
    const present = new Set(["mission_statement"]);
    const gaps = computeReadinessGaps(present);
    expect(gaps.totalMissing).toBe(FACET_CATALOG.length - 1);
    const alignment = gaps.areas.find((a) => a.area === "alignment");
    expect(
      alignment?.missingFacets.some((f) => f.key === "mission_statement"),
    ).toBe(false);
  });

  it("reports zero missing and an empty list per area when every facet is present", () => {
    const allKeys = new Set(FACET_CATALOG.map((f) => f.key));
    const gaps = computeReadinessGaps(allKeys);
    expect(gaps.totalMissing).toBe(0);
    for (const area of gaps.areas) {
      expect(area.missingFacets).toHaveLength(0);
    }
  });

  it("names a kind of funding for each of the four areas", () => {
    for (const area of READINESS_AREAS) {
      expect(FUNDING_BY_AREA[area].length).toBeGreaterThan(0);
    }
  });
});
