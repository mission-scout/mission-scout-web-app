import { describe, it, expect } from "vitest";
import {
  FACET_CATALOG,
  READINESS_AREAS,
  READINESS_AREA_LABELS,
  findFacet,
  isFacetKey,
  type ReadinessArea,
} from "@/domain/organization-profile/facet-catalog";

describe("FACET_CATALOG", () => {
  it("holds the 30 org-ontology facets from the requirements catalog", () => {
    expect(FACET_CATALOG).toHaveLength(30);
  });

  it("has unique, non-empty, snake_case canonical keys", () => {
    const keys = FACET_CATALOG.map((f) => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys) {
      expect(key).toMatch(/^[a-z0-9_]+$/);
    }
  });

  it("assigns every facet one of the four readiness areas", () => {
    for (const facet of FACET_CATALOG) {
      expect(READINESS_AREAS).toContain(facet.area);
    }
  });

  it("gives every facet a label, group, description, and suggested sources", () => {
    for (const facet of FACET_CATALOG) {
      expect(facet.label.length).toBeGreaterThan(0);
      expect(facet.group.length).toBeGreaterThan(0);
      expect(facet.description.length).toBeGreaterThan(0);
      expect(facet.suggestedSources.length).toBeGreaterThan(0);
    }
  });

  it("covers all four readiness areas across the catalog", () => {
    const areas = new Set<ReadinessArea>(FACET_CATALOG.map((f) => f.area));
    expect(areas).toEqual(new Set(READINESS_AREAS));
  });
});

describe("READINESS_AREAS and labels", () => {
  it("lists exactly the four areas", () => {
    expect([...READINESS_AREAS].sort()).toEqual([
      "alignment",
      "credibility",
      "impact",
      "value_exchange",
    ]);
  });

  it("has a human label for every area", () => {
    for (const area of READINESS_AREAS) {
      expect(READINESS_AREA_LABELS[area].length).toBeGreaterThan(0);
    }
  });
});

describe("findFacet", () => {
  it("returns the facet for a known key", () => {
    const facet = findFacet("mission_statement");
    expect(facet?.label).toBe("Mission statement");
    expect(facet?.area).toBe("alignment");
  });

  it("returns undefined for an unknown key", () => {
    expect(findFacet("not_a_real_facet")).toBeUndefined();
  });
});

describe("isFacetKey", () => {
  it("is true for a known facet key", () => {
    expect(isFacetKey("tax_status_and_identifiers")).toBe(true);
  });

  it("is false for an unknown key", () => {
    expect(isFacetKey("totally_made_up")).toBe(false);
    expect(isFacetKey("")).toBe(false);
  });
});
