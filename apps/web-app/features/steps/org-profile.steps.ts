import { Given, When, Then } from "@cucumber/cucumber";
import assert from "node:assert/strict";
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
import { isFacetKey } from "@/domain/organization-profile/facet-catalog";
import { CONFIDENCE_LEVELS } from "@/domain/organization-profile/profile-fact";
import type {
  BuildProfileOutcome,
  BuildProfileFailure,
} from "@/application/organization-profile/service";

// These steps exercise the real build-profile use-case (the application service and the
// pure domain rules) against in-memory fakes of the two ports, so the behaviour runs end
// to end without a database or a live extractor. The database enforces the same tenant
// isolation authoritatively (the integration suite). cucumber-js runs scenarios serially
// and each opens with the Given that resets this state, so there is no leakage.

class InMemoryFactsGateway implements ProfileFactsGateway {
  readonly stored: StoredFact[] = [];
  private seq = 0;
  async proposeFacts(
    orgId: string,
    facts: readonly ProposedFact[],
  ): Promise<Result<readonly StoredFact[], ProfileFactsGatewayError>> {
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
    return ok(this.stored.filter((f) => f.orgId === orgId));
  }
  async reviewFact(
    orgId: string,
    factId: string,
    status: ReviewedFactStatus,
  ): Promise<Result<StoredFact, ReviewFactError>> {
    const i = this.stored.findIndex(
      (f) => f.id === factId && f.orgId === orgId && f.status === "draft",
    );
    if (i === -1) return err("not-reviewable");
    const reviewed: StoredFact = { ...this.stored[i], status };
    this.stored[i] = reviewed;
    return ok(reviewed);
  }
}

class FakeExtractor implements ExtractionPort {
  result: Result<readonly ExtractedFact[], ExtractionError> = ok([]);
  lastRequest: ExtractionRequest | null = null;
  async extract(
    request: ExtractionRequest,
  ): Promise<Result<readonly ExtractedFact[], ExtractionError>> {
    this.lastRequest = request;
    return this.result;
  }
}

const ORG = "org-1";
let gateway: InMemoryFactsGateway;
let extractor: FakeExtractor;
let service: OrganizationProfileService;
let outcome: Result<BuildProfileOutcome, BuildProfileFailure> | undefined;

function proposed(): readonly StoredFact[] {
  assert.ok(outcome && isOk(outcome), "expected the build to succeed");
  return outcome.value.proposed;
}

Given("a member building their organization's profile", () => {
  gateway = new InMemoryFactsGateway();
  extractor = new FakeExtractor();
  service = new OrganizationProfileService(gateway, extractor);
  outcome = undefined;
});

Given("the agent can read a mission statement and a program from the sources", () => {
  extractor.result = ok([
    {
      facetKey: "mission_statement",
      value: "To teach youth through the arts.",
      source: "https://riverbendarts.org/about",
      confidence: "high",
    },
    {
      facetKey: "programs_and_services",
      value: "After-school arts camp.",
      source: "https://riverbendarts.org/programs",
      confidence: "medium",
    },
  ]);
});

When(
  "the member builds the profile from the website {string} and files",
  async (website: string) => {
    outcome = await service.buildProfile({ orgId: ORG, website, uploads: [] });
  },
);

When(
  "the member builds the profile from a file of type {string} sized {int} bytes",
  async (contentType: string, sizeBytes: number) => {
    outcome = await service.buildProfile({
      orgId: ORG,
      uploads: [{ name: "upload", sizeBytes, contentType }],
    });
  },
);

Then("the proposed facts are mapped to profile template facets", () => {
  const facts = proposed();
  assert.ok(facts.length > 0, "expected at least one proposed fact");
  for (const fact of facts) {
    assert.ok(isFacetKey(fact.facetKey), `unknown facet ${fact.facetKey}`);
  }
});

Then("every proposed fact is stored as a draft", () => {
  for (const fact of proposed()) assert.equal(fact.status, "draft");
});

Then("each proposed fact shows the source it came from and a confidence level", () => {
  for (const fact of proposed()) {
    assert.ok(fact.source.length > 0, "expected a source");
    assert.ok(
      (CONFIDENCE_LEVELS as readonly string[]).includes(fact.confidence),
      "expected a valid confidence level",
    );
  }
});

Then("the recommendations are grouped by the four readiness areas", () => {
  assert.ok(outcome && isOk(outcome));
  const areas = outcome.value.gaps.areas;
  assert.equal(areas.length, 4);
  for (const area of areas) assert.ok(area.label.length > 0);
});

Then("a missing fact names the kind of funding it helps win", () => {
  assert.ok(outcome && isOk(outcome));
  const withGap = outcome.value.gaps.areas.find((a) => a.missingFacets.length > 0);
  assert.ok(withGap, "expected at least one area with a missing facet");
  assert.ok(withGap.fundingItUnlocks.length > 0, "expected funding guidance");
});

// ── Review and confirm proposed facts (UC79) ───────────────────────────────────
let reviewFactId: string;
let reviewResult: Result<StoredFact, ReviewFactError> | undefined;

Given("a member with a proposed draft fact awaiting review", async () => {
  gateway = new InMemoryFactsGateway();
  extractor = new FakeExtractor();
  service = new OrganizationProfileService(gateway, extractor);
  const stored = await gateway.proposeFacts(ORG, [
    {
      facetKey: "mission_statement",
      value: "To teach youth through the arts.",
      source: "https://riverbendarts.org/about",
      confidence: "high",
    },
  ]);
  assert.ok(isOk(stored) && stored.value[0], "expected a stored draft");
  reviewFactId = stored.value[0].id;
  reviewResult = undefined;
});

When("the member confirms the fact", async () => {
  reviewResult = await service.reviewFact(ORG, reviewFactId, "confirm");
});

When("the member rejects the fact", async () => {
  reviewResult = await service.reviewFact(ORG, reviewFactId, "reject");
});

When("the member reviews the fact again", async () => {
  reviewResult = await service.reviewFact(ORG, reviewFactId, "reject");
});

When("a member of another organization tries to confirm the fact", async () => {
  reviewResult = await service.reviewFact("org-2", reviewFactId, "confirm");
});

function reviewedStatusInStore(): string | undefined {
  return gateway.stored.find((f) => f.id === reviewFactId)?.status;
}

Then("the fact is confirmed", () => {
  assert.ok(reviewResult && isOk(reviewResult), "expected the review to succeed");
  assert.equal(reviewResult.value.status, "confirmed");
  assert.equal(reviewedStatusInStore(), "confirmed");
});

Then("the fact is rejected", () => {
  assert.ok(reviewResult && isOk(reviewResult), "expected the review to succeed");
  assert.equal(reviewResult.value.status, "rejected");
  assert.equal(reviewedStatusInStore(), "rejected");
});

Then("the review is refused because the fact is not reviewable", () => {
  assert.ok(reviewResult && isErr(reviewResult), "expected the review to be refused");
  assert.equal(reviewResult.error, "not-reviewable");
});

Then("the fact stays confirmed", () => {
  assert.equal(reviewedStatusInStore(), "confirmed");
});

Then("the fact is still a draft", () => {
  assert.equal(reviewedStatusInStore(), "draft");
});

Then("the build is refused by the source gate", () => {
  assert.ok(outcome && isErr(outcome), "expected the build to be refused");
  assert.equal(outcome.error.kind, "source-rejected");
});

Then("the file is rejected with a clear reason", () => {
  assert.ok(outcome && isErr(outcome), "expected the file to be rejected");
  assert.equal(outcome.error.kind, "upload-rejected");
  if (outcome.error.kind === "upload-rejected") {
    assert.ok(outcome.error.reason.length > 0, "expected a reason");
  }
});

Then("the document is accepted and handed to the extractor", () => {
  assert.ok(outcome && isOk(outcome), "expected the large document to be accepted");
  assert.equal(extractor.lastRequest?.files.length, 1);
});

Then("no proposed fact is confirmed and they all remain drafts", () => {
  for (const fact of proposed()) assert.notEqual(fact.status, "confirmed");
});
