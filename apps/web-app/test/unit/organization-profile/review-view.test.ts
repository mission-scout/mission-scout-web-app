import { describe, it, expect } from "vitest";
import {
  buildReviewView,
  FOUNDATION_FACETS,
} from "@/lib/organization-profile/review-view";
import type { StoredFact } from "@/application/organization-profile/gateway";

function fact(overrides: Partial<StoredFact> = {}): StoredFact {
  return {
    id: "f1",
    orgId: "org-1",
    facetKey: "legal_name",
    value: "Tech Fleet Professional Association",
    source: "techfleet.org",
    confidence: "high",
    status: "draft",
    createdAt: "2027-01-02T00:00:00Z",
    ...overrides,
  };
}

describe("buildReviewView", () => {
  it("returns every foundation facet as a card, in order", () => {
    const view = buildReviewView([]);
    expect(view.foundations).toHaveLength(FOUNDATION_FACETS.length);
    expect(view.foundations.map((c) => c.label)).toEqual(
      FOUNDATION_FACETS.map((f) => f.label),
    );
  });

  it("a foundation facet with no fact is a missing card", () => {
    const view = buildReviewView([]);
    expect(view.foundations.every((c) => c.state === "missing")).toBe(true);
    expect(view.missingCount).toBe(FOUNDATION_FACETS.length);
    expect(view.foundCount).toBe(0);
  });

  it("a found draft foundation fact shows its value and is confirmable", () => {
    const view = buildReviewView([fact({ facetKey: "legal_name" })]);
    const name = view.foundations.find((c) => c.label === "Name");
    expect(name?.state).toBe("found");
    expect(name?.value).toBe("Tech Fleet Professional Association");
    expect(name?.source).toBe("techfleet.org");
    expect(name?.factId).toBe("f1");
  });

  it("a confirmed foundation fact is marked confirmed", () => {
    const view = buildReviewView([fact({ facetKey: "legal_name", status: "confirmed" })]);
    const name = view.foundations.find((c) => c.label === "Name");
    expect(name?.state).toBe("confirmed");
  });

  it("a rejected fact is discarded (its foundation facet is still missing)", () => {
    const view = buildReviewView([fact({ facetKey: "legal_name", status: "rejected" })]);
    const name = view.foundations.find((c) => c.label === "Name");
    expect(name?.state).toBe("missing");
    expect(name?.value).toBeNull();
  });

  it("a non-foundation found fact goes to Also noticed with its catalog label", () => {
    const view = buildReviewView([
      fact({ id: "p1", facetKey: "programs_and_services", value: "Arts camp" }),
    ]);
    expect(view.foundations.every((c) => c.state === "missing")).toBe(true);
    expect(view.alsoNoticed).toHaveLength(1);
    expect(view.alsoNoticed[0].label).toBe("Programs and services offered");
    expect(view.alsoNoticed[0].value).toBe("Arts camp");
    expect(view.alsoNoticed[0].state).toBe("found");
  });

  it("a rejected non-foundation fact is not shown in Also noticed", () => {
    const view = buildReviewView([
      fact({ id: "p1", facetKey: "programs_and_services", status: "rejected" }),
    ]);
    expect(view.alsoNoticed).toHaveLength(0);
  });

  it("a confirmed non-foundation fact is marked confirmed in Also noticed", () => {
    const view = buildReviewView([
      fact({ id: "p1", facetKey: "programs_and_services", status: "confirmed" }),
    ]);
    expect(view.alsoNoticed[0].state).toBe("confirmed");
  });

  it("falls back to the raw facet key when a non-foundation facet is not in the catalog", () => {
    // Defensive: stored facts are catalog-validated, but the view never renders an empty
    // label if an unknown key ever reaches it.
    const view = buildReviewView([fact({ id: "x1", facetKey: "not_a_catalog_facet" })]);
    expect(view.alsoNoticed[0].label).toBe("not_a_catalog_facet");
  });

  it("counts found (foundations + also-noticed) and missing, and lists missing labels", () => {
    const view = buildReviewView([
      fact({ id: "n1", facetKey: "legal_name" }),
      fact({ id: "m1", facetKey: "mission_statement", value: "To build teams." }),
      fact({ id: "p1", facetKey: "programs_and_services", value: "Arts camp" }),
    ]);
    // 2 foundations found + 1 also-noticed = 3 found; 3 foundations missing.
    expect(view.foundCount).toBe(3);
    expect(view.missingCount).toBe(3);
    expect(view.missingLabels).toEqual(["Location", "Business Entity", "Vision Statement"]);
  });

  it("uses the newest non-rejected fact when a facet has several", () => {
    // Facts arrive newest-first (the store orders by created_at desc).
    const view = buildReviewView([
      fact({ id: "new", facetKey: "legal_name", value: "New name" }),
      fact({ id: "old", facetKey: "legal_name", value: "Old name" }),
    ]);
    const name = view.foundations.find((c) => c.label === "Name");
    expect(name?.value).toBe("New name");
    expect(name?.factId).toBe("new");
  });
});
