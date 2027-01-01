import { Given, When, Then } from "@cucumber/cucumber";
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
import type { OrganizationName } from "@/domain/tenancy/organization";

// A fake TenancyGateway standing in for the Supabase create_organization RPC. A
// working store echoes the already-validated, trimmed name with a fresh id, exactly
// as the RPC returns the inserted row; a failing or signed-out store returns the
// mapped error. It records whether it was reached, so a scenario can assert the
// use-case refused the name BEFORE any write.
class ScenarioGateway implements TenancyGateway {
  public calls = 0;
  constructor(private readonly result: Result<Organization, TenancyGatewayError>) {}
  async createOrganization(
    name: OrganizationName,
  ): Promise<Result<Organization, TenancyGatewayError>> {
    this.calls += 1;
    if (this.result.ok) return ok({ id: this.result.value.id, name });
    return this.result;
  }
}

// Module-level scenario state. cucumber-js runs scenarios serially and every
// scenario opens with a Given that resets both, so there is no leakage.
let gateway: ScenarioGateway;
let outcome: Result<Organization, CreateOrganizationError> | undefined;

Given("a signed-in person and a working organization store", () => {
  gateway = new ScenarioGateway(ok({ id: "org-new", name: "" }));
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
  outcome = await new OrganizationService(gateway).createOrganization(name);
});

When(
  "they create an organization whose name is {int} characters long",
  async (length: number) => {
    outcome = await new OrganizationService(gateway).createOrganization(
      "a".repeat(length),
    );
  },
);

Then("the organization {string} is created", (name: string) => {
  assert.ok(outcome && isOk(outcome), "expected the organization to be created");
  assert.equal(outcome.value.name, name);
  assert.equal(gateway.calls, 1);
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
