import { describe, it, expect } from "vitest";
import { isOk, isErr } from "@/domain/result";
import {
  validateProposedFact,
  reviewedStatus,
  isFactReviewDecision,
  FACT_REVIEW_DECISIONS,
  CONFIDENCE_LEVELS,
  MEMBER_PROVIDED_SOURCE,
  FACT_VALUE_MAX_LENGTH,
  FACT_SOURCE_MAX_LENGTH,
  type ExtractedFact,
} from "@/domain/organization-profile/profile-fact";

function extracted(overrides: Partial<ExtractedFact> = {}): ExtractedFact {
  return {
    facetKey: "mission_statement",
    value: "To teach youth through the arts.",
    source: "https://riverbendarts.org/about",
    confidence: "high",
    ...overrides,
  };
}

describe("validateProposedFact", () => {
  it("accepts a well-formed fact and trims value and source", () => {
    const result = validateProposedFact(
      extracted({ value: "  A mission.  ", source: "  https://x.org  " }),
    );
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.value).toBe("A mission.");
      expect(result.value.source).toBe("https://x.org");
      expect(result.value.facetKey).toBe("mission_statement");
      expect(result.value.confidence).toBe("high");
    }
  });

  it("refuses a fact for an unknown facet", () => {
    const result = validateProposedFact(extracted({ facetKey: "made_up" }));
    expect(isErr(result) && result.error).toBe("unknown-facet");
  });

  it("refuses an empty or whitespace-only value", () => {
    expect(isErr(validateProposedFact(extracted({ value: "" }))) && true).toBe(true);
    const ws = validateProposedFact(extracted({ value: "   " }));
    expect(isErr(ws) && ws.error).toBe("empty-value");
  });

  it("refuses a value over the length bound", () => {
    const result = validateProposedFact(
      extracted({ value: "x".repeat(FACT_VALUE_MAX_LENGTH + 1) }),
    );
    expect(isErr(result) && result.error).toBe("value-too-long");
  });

  it("refuses an empty source", () => {
    const result = validateProposedFact(extracted({ source: "   " }));
    expect(isErr(result) && result.error).toBe("empty-source");
  });

  it("refuses a source over the length bound", () => {
    const result = validateProposedFact(
      extracted({ source: "x".repeat(FACT_SOURCE_MAX_LENGTH + 1) }),
    );
    expect(isErr(result) && result.error).toBe("source-too-long");
  });

  it("refuses an invalid confidence level", () => {
    const result = validateProposedFact(extracted({ confidence: "certain" }));
    expect(isErr(result) && result.error).toBe("invalid-confidence");
  });

  it("accepts each of the three confidence levels", () => {
    for (const confidence of CONFIDENCE_LEVELS) {
      expect(isOk(validateProposedFact(extracted({ confidence })))).toBe(true);
    }
  });

  it("accepts the member-provided source sentinel", () => {
    const result = validateProposedFact(
      extracted({ source: MEMBER_PROVIDED_SOURCE }),
    );
    expect(isOk(result)).toBe(true);
  });
});

describe("reviewedStatus", () => {
  it("maps confirm to confirmed and reject to rejected", () => {
    expect(reviewedStatus("confirm")).toBe("confirmed");
    expect(reviewedStatus("reject")).toBe("rejected");
  });

  it("only ever yields a terminal status, never draft", () => {
    for (const decision of FACT_REVIEW_DECISIONS) {
      expect(reviewedStatus(decision)).not.toBe("draft");
    }
  });
});

describe("isFactReviewDecision", () => {
  it("accepts the two decisions and nothing else", () => {
    expect(isFactReviewDecision("confirm")).toBe(true);
    expect(isFactReviewDecision("reject")).toBe(true);
    expect(isFactReviewDecision("confirmed")).toBe(false);
    expect(isFactReviewDecision("")).toBe(false);
    expect(isFactReviewDecision("delete")).toBe(false);
  });
});
