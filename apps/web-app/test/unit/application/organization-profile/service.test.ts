import { describe, it, expect } from "vitest";
import { ok, err, isOk, isErr, type Result } from "@/domain/result";
import { OrganizationProfileService } from "@/application/organization-profile/service";
import type {
  ProfileFactsGateway,
  ProfileFactsGatewayError,
  ReviewFactError,
  ReviewedFactStatus,
  StoredFact,
} from "@/application/organization-profile/gateway";
import type {
  ExtractionPort,
  ExtractionRequest,
  ExtractionError,
} from "@/application/organization-profile/extraction-port";
import type { ProposedFact, ExtractedFact } from "@/domain/organization-profile/profile-fact";
import type { UploadedFile } from "@/domain/organization-profile/uploaded-file";

// A fake facts store that keeps drafts in memory, and can be told to fail.
class FakeFactsGateway implements ProfileFactsGateway {
  readonly stored: StoredFact[] = [];
  proposeError: ProfileFactsGatewayError | null = null;
  listError: ProfileFactsGatewayError | null = null;
  reviewError: ReviewFactError | null = null;
  private seq = 0;

  async proposeFacts(
    orgId: string,
    facts: readonly ProposedFact[],
  ): Promise<Result<readonly StoredFact[], ProfileFactsGatewayError>> {
    if (this.proposeError) return err(this.proposeError);
    const rows = facts.map((fact) => ({
      id: `fact-${++this.seq}`,
      orgId,
      facetKey: fact.facetKey,
      value: fact.value,
      source: fact.source,
      confidence: fact.confidence,
      status: "draft" as const,
      createdAt: "2027-01-02T00:00:00Z",
    }));
    this.stored.push(...rows);
    return ok(rows);
  }

  async listFacts(
    orgId: string,
  ): Promise<Result<readonly StoredFact[], ProfileFactsGatewayError>> {
    if (this.listError) return err(this.listError);
    return ok(this.stored.filter((f) => f.orgId === orgId));
  }

  async reviewFact(
    orgId: string,
    factId: string,
    status: ReviewedFactStatus,
  ): Promise<Result<StoredFact, ReviewFactError>> {
    if (this.reviewError) return err(this.reviewError);
    // Mirror the adapter's atomic rule: only a DRAFT of this org with this id reviews.
    const i = this.stored.findIndex(
      (f) => f.id === factId && f.orgId === orgId && f.status === "draft",
    );
    if (i === -1) return err("not-reviewable");
    const reviewed: StoredFact = { ...this.stored[i], status };
    this.stored[i] = reviewed;
    return ok(reviewed);
  }
}

// A fake extractor returning canned facts, or an error.
class FakeExtractor implements ExtractionPort {
  lastRequest: ExtractionRequest | null = null;
  constructor(
    private readonly result: Result<readonly ExtractedFact[], ExtractionError>,
  ) {}
  async extract(
    request: ExtractionRequest,
  ): Promise<Result<readonly ExtractedFact[], ExtractionError>> {
    this.lastRequest = request;
    return this.result;
  }
}

const PDF: UploadedFile = {
  name: "report.pdf",
  sizeBytes: 2048,
  contentType: "application/pdf",
};

function extractedFact(overrides: Partial<ExtractedFact> = {}): ExtractedFact {
  return {
    facetKey: "mission_statement",
    value: "To teach youth through the arts.",
    source: "https://riverbendarts.org/about",
    confidence: "high",
    ...overrides,
  };
}

describe("OrganizationProfileService.buildProfile", () => {
  it("clears the website, stores valid facts as drafts, and returns gaps", async () => {
    const facts = new FakeFactsGateway();
    const extractor = new FakeExtractor(
      ok([
        extractedFact(),
        extractedFact({ facetKey: "programs_and_services", value: "Arts camp", confidence: "medium" }),
      ]),
    );
    const service = new OrganizationProfileService(facts, extractor);

    const result = await service.buildProfile({
      orgId: "org-1",
      website: "https://riverbendarts.org",
      uploads: [],
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.proposed).toHaveLength(2);
      expect(result.value.proposed.every((f) => f.status === "draft")).toBe(true);
      // The two proposed facets are no longer gaps.
      expect(result.value.gaps.totalMissing).toBe(28);
    }
    // The extractor was handed the cleared URL, not the raw string.
    expect(extractor.lastRequest?.urls).toEqual(["https://riverbendarts.org"]);
  });

  it("drops extracted facts that fail validation (unknown facet, empty value)", async () => {
    const facts = new FakeFactsGateway();
    const extractor = new FakeExtractor(
      ok([
        extractedFact(),
        extractedFact({ facetKey: "not_a_facet" }),
        extractedFact({ value: "  " }),
      ]),
    );
    const service = new OrganizationProfileService(facts, extractor);

    const result = await service.buildProfile({
      orgId: "org-1",
      website: "https://riverbendarts.org",
      uploads: [],
    });
    expect(isOk(result) && result.value.proposed).toHaveLength(1);
    expect(facts.stored).toHaveLength(1);
  });

  it("refuses a login-gated or private website via the source gate", async () => {
    const service = new OrganizationProfileService(
      new FakeFactsGateway(),
      new FakeExtractor(ok([])),
    );
    const gated = await service.buildProfile({
      orgId: "org-1",
      website: "https://riverbendarts.org/login",
      uploads: [],
    });
    expect(isErr(gated) && gated.error).toEqual({
      kind: "source-rejected",
      reason: "login-gated",
    });

    const ssrf = await service.buildProfile({
      orgId: "org-1",
      website: "http://169.254.169.254/",
      uploads: [],
    });
    expect(isErr(ssrf) && ssrf.error.kind).toBe("source-rejected");
  });

  it("rejects an unreadable/unsupported file before extraction", async () => {
    const service = new OrganizationProfileService(
      new FakeFactsGateway(),
      new FakeExtractor(ok([])),
    );
    const result = await service.buildProfile({
      orgId: "org-1",
      uploads: [{ name: "logo.png", sizeBytes: 10, contentType: "image/png" }],
    });
    expect(isErr(result) && result.error).toEqual({
      kind: "upload-rejected",
      fileName: "logo.png",
      reason: "unsupported-type",
    });
  });

  it("requires at least one source", async () => {
    const service = new OrganizationProfileService(
      new FakeFactsGateway(),
      new FakeExtractor(ok([])),
    );
    const result = await service.buildProfile({
      orgId: "org-1",
      website: "   ",
      uploads: [],
    });
    expect(isErr(result) && result.error.kind).toBe("no-sources");
  });

  it("builds from files only when no website is given", async () => {
    const extractor = new FakeExtractor(ok([extractedFact()]));
    const service = new OrganizationProfileService(new FakeFactsGateway(), extractor);
    const result = await service.buildProfile({ orgId: "org-1", uploads: [PDF] });
    expect(isOk(result)).toBe(true);
    expect(extractor.lastRequest?.urls).toEqual([]);
    expect(extractor.lastRequest?.files).toHaveLength(1);
  });

  it("surfaces an extraction failure", async () => {
    const service = new OrganizationProfileService(
      new FakeFactsGateway(),
      new FakeExtractor(err("unreadable-source")),
    );
    const result = await service.buildProfile({
      orgId: "org-1",
      uploads: [PDF],
    });
    expect(isErr(result) && result.error).toEqual({
      kind: "extraction-failed",
      reason: "unreadable-source",
    });
  });

  it("surfaces a store failure when proposing drafts", async () => {
    const facts = new FakeFactsGateway();
    facts.proposeError = "not-authorized";
    const service = new OrganizationProfileService(
      facts,
      new FakeExtractor(ok([extractedFact()])),
    );
    const result = await service.buildProfile({ orgId: "org-1", uploads: [PDF] });
    expect(isErr(result) && result.error).toEqual({
      kind: "store-failed",
      reason: "not-authorized",
    });
  });

  it("surfaces a store failure when reading back the profile", async () => {
    const facts = new FakeFactsGateway();
    facts.listError = "failed";
    const service = new OrganizationProfileService(
      facts,
      new FakeExtractor(ok([extractedFact()])),
    );
    const result = await service.buildProfile({ orgId: "org-1", uploads: [PDF] });
    expect(isErr(result) && result.error).toEqual({
      kind: "store-failed",
      reason: "failed",
    });
  });
});

describe("OrganizationProfileService.getProfile", () => {
  it("returns the stored facts and the readiness gaps", async () => {
    const facts = new FakeFactsGateway();
    await facts.proposeFacts("org-1", [
      { facetKey: "mission_statement", value: "m", source: "s", confidence: "high" },
    ]);
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));
    const result = await service.getProfile("org-1");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.facts).toHaveLength(1);
      expect(result.value.gaps.totalMissing).toBe(29);
    }
  });

  it("does not count a rejected fact as present (its facet stays a gap)", async () => {
    const facts = new FakeFactsGateway();
    facts.stored.push({
      id: "r1",
      orgId: "org-1",
      facetKey: "mission_statement",
      value: "old",
      source: "s",
      confidence: "low",
      status: "rejected",
      createdAt: "2027-01-02T00:00:00Z",
    });
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));
    const result = await service.getProfile("org-1");
    expect(isOk(result)).toBe(true);
    // The rejected fact is kept but its facet is still missing (30 total).
    if (isOk(result)) expect(result.value.gaps.totalMissing).toBe(30);
  });

  it("propagates a gateway error", async () => {
    const facts = new FakeFactsGateway();
    facts.listError = "not-authenticated";
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));
    const result = await service.getProfile("org-1");
    expect(isErr(result) && result.error).toBe("not-authenticated");
  });
});

describe("OrganizationProfileService.reviewFact", () => {
  function draftIn(facts: FakeFactsGateway, id: string, orgId = "org-1"): void {
    facts.stored.push({
      id,
      orgId,
      facetKey: "mission_statement",
      value: "To teach youth through the arts.",
      source: "https://riverbendarts.org/about",
      confidence: "high",
      status: "draft",
      createdAt: "2027-01-02T00:00:00Z",
    });
  }

  it("confirm moves a draft to confirmed", async () => {
    const facts = new FakeFactsGateway();
    draftIn(facts, "f1");
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));

    const result = await service.reviewFact("org-1", "f1", "confirm");

    expect(isOk(result) && result.value.status).toBe("confirmed");
    expect(facts.stored[0].status).toBe("confirmed");
  });

  it("reject moves a draft to rejected", async () => {
    const facts = new FakeFactsGateway();
    draftIn(facts, "f1");
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));

    const result = await service.reviewFact("org-1", "f1", "reject");

    expect(isOk(result) && result.value.status).toBe("rejected");
    expect(facts.stored[0].status).toBe("rejected");
  });

  it("an already-reviewed fact is not reviewable again (once-only)", async () => {
    const facts = new FakeFactsGateway();
    draftIn(facts, "f1");
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));
    await service.reviewFact("org-1", "f1", "confirm");

    const again = await service.reviewFact("org-1", "f1", "reject");

    expect(isErr(again) && again.error).toBe("not-reviewable");
    // The first decision stands; a second review cannot flip it.
    expect(facts.stored[0].status).toBe("confirmed");
  });

  it("an unknown fact id is not reviewable", async () => {
    const facts = new FakeFactsGateway();
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));
    const result = await service.reviewFact("org-1", "missing", "confirm");
    expect(isErr(result) && result.error).toBe("not-reviewable");
  });

  it("a draft of another organization is not reviewable (tenant isolation)", async () => {
    const facts = new FakeFactsGateway();
    draftIn(facts, "f1", "org-2");
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));
    const result = await service.reviewFact("org-1", "f1", "confirm");
    expect(isErr(result) && result.error).toBe("not-reviewable");
    expect(facts.stored[0].status).toBe("draft");
  });

  it("propagates a gateway failure", async () => {
    const facts = new FakeFactsGateway();
    draftIn(facts, "f1");
    facts.reviewError = "failed";
    const service = new OrganizationProfileService(facts, new FakeExtractor(ok([])));
    const result = await service.reviewFact("org-1", "f1", "confirm");
    expect(isErr(result) && result.error).toBe("failed");
  });
});
