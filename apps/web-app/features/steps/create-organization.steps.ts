import { Given, When, Then, DataTable } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import { isOk, isErr, ok, err, type Result } from "@/domain/result";
import {
  OrganizationService,
  type CreateOrganizationError,
} from "@/application/tenancy/service";
import type {
  Organization,
  TenancyGateway,
  TenancyGatewayError,
} from "@/application/tenancy/gateway";
import type { OrganizationProfile } from "@/domain/tenancy/organization";
import type { Membership } from "@/domain/tenancy/membership";

// A fake TenancyGateway standing in for the Supabase create_organization RPC. A
// working store echoes the already-validated, normalized profile with a fresh id,
// exactly as the RPC returns the inserted row; a failing or signed-out store returns
// the mapped error. It records whether it was reached, so a scenario can assert the
// use-case refused the input BEFORE any write.
class ScenarioGateway implements TenancyGateway {
  public calls = 0;
  constructor(private readonly id: string | Result<never, TenancyGatewayError>) {}
  async createOrganization(
    profile: OrganizationProfile,
  ): Promise<Result<Organization, TenancyGatewayError>> {
    this.calls += 1;
    if (typeof this.id !== "string") return this.id;
    return ok({
      id: this.id,
      name: profile.name,
      website: profile.website,
      legalEntity: profile.legalEntity,
      country: profile.country,
      region: profile.region,
    });
  }
  // Not exercised by the create-org scenarios; present to satisfy the port.
  async membershipsForCurrentUser(): Promise<
    Result<readonly Membership[], TenancyGatewayError>
  > {
    return ok([]);
  }
}

// Module-level scenario state. cucumber-js runs scenarios serially and every
// scenario opens with a Given that resets both, so there is no leakage.
let gateway: ScenarioGateway;
let outcome: Result<Organization, CreateOrganizationError> | undefined;

Given("a signed-in person and a working organization store", () => {
  gateway = new ScenarioGateway("org-new");
  outcome = undefined;
});

Given("a signed-in person and a failing organization store", () => {
  gateway = new ScenarioGateway(err("create-failed"));
  outcome = undefined;
});

Given("a signed-out caller", () => {
  gateway = new ScenarioGateway(err("not-authenticated"));
  outcome = undefined;
});

When("they create an organization named {string}", async (name: string) => {
  outcome = await new OrganizationService(gateway).createOrganization({ name });
});

When(
  "they create an organization whose name is {int} characters long",
  async (length: number) => {
    outcome = await new OrganizationService(gateway).createOrganization({
      name: "a".repeat(length),
    });
  },
);

When(
  "they create an organization named {string} with website {string}",
  async (name: string, website: string) => {
    outcome = await new OrganizationService(gateway).createOrganization({
      name,
      website,
    });
  },
);

When(
  "they create an organization named {string} in country {string}",
  async (name: string, country: string) => {
    outcome = await new OrganizationService(gateway).createOrganization({
      name,
      country,
    });
  },
);

// A vertical (field | value) table of create-org details. A missing field is simply
// absent (optional), so only the rows present are sent.
When("they create an organization with these details:", async (table: DataTable) => {
  const row = table.rowsHash();
  outcome = await new OrganizationService(gateway).createOrganization({
    name: row.name,
    website: row.website,
    legalEntity: row["legal entity"],
    country: row.country,
    region: row.region,
  });
});

Then("the organization {string} is created", (name: string) => {
  assert.ok(outcome && isOk(outcome), "expected the organization to be created");
  assert.equal(outcome.value.name, name);
  assert.equal(gateway.calls, 1);
});

Then("the stored organization website is {string}", (website: string) => {
  assert.ok(outcome && isOk(outcome), "expected the organization to be created");
  assert.equal(outcome.value.website, website);
});

Then("the stored organization country is {string}", (country: string) => {
  assert.ok(outcome && isOk(outcome), "expected the organization to be created");
  assert.equal(outcome.value.country, country);
});

Then("the stored organization has no website", () => {
  assert.ok(outcome && isOk(outcome), "expected the organization to be created");
  assert.equal(outcome.value.website, null);
});

Then("creating is refused as {string}", (reason: string) => {
  assert.ok(outcome && isErr(outcome), "expected creating to be refused");
  assert.equal(outcome.error, reason);
});

Then("the organization store is not called", () => {
  assert.equal(gateway.calls, 0);
});

Then("no organization is created", () => {
  assert.ok(outcome && isErr(outcome), "expected no organization to be created");
});
