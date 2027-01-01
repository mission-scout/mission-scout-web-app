import { Given, When, Then } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import { isOk, isErr, type Result } from "@/domain/result";
import {
  resolveActiveOrg,
  type Membership,
  type TenancyDenial,
} from "@/domain/tenancy/membership";
import type { Role } from "@/domain/auth/authorization";

// Module-level scenario state. cucumber-js runs scenarios serially and every
// scenario below opens with a Given that resets both, so there is no leakage.
// (The single World constructor belongs to auth.steps.ts; these steps do not
// touch it.)
let memberships: Membership[] = [];
let outcome: Result<Membership, TenancyDenial> | undefined;

Given(
  "a member of organization {string} with role {string}",
  (org: string, role: string) => {
    memberships = [{ orgId: org, role: role as Role }];
    outcome = undefined;
  },
);

Given(
  "a member of organization {string} with role {string} and organization {string} with role {string}",
  (orgA: string, roleA: string, orgB: string, roleB: string) => {
    memberships = [
      { orgId: orgA, role: roleA as Role },
      { orgId: orgB, role: roleB as Role },
    ];
    outcome = undefined;
  },
);

Given("a member of only organization {string}", (org: string) => {
  memberships = [{ orgId: org, role: "member" }];
  outcome = undefined;
});

Given("a user with no organization membership", () => {
  memberships = [];
  outcome = undefined;
});

When("they request to act in organization {string}", (org: string) => {
  outcome = resolveActiveOrg(memberships, org);
});

Then("acting is permitted with role {string}", (role: string) => {
  assert.ok(outcome && isOk(outcome), "expected acting to be permitted");
  assert.equal(outcome.value.role, role);
});

Then("acting is refused as {string}", (reason: string) => {
  assert.ok(outcome && isErr(outcome), "expected acting to be refused");
  assert.equal(outcome.error, reason);
});
