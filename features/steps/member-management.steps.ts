import { Given, When, Then } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import { isOk, isErr, type Result } from "@/domain/result";
import {
  validateInviteEmail,
  validateRole,
  canRemoveOrDemoteAdmin,
  isInviteRedeemable,
  type InviteEmailRejection,
  type InviteRoleRejection,
  type LastAdminRejection,
  type InviteRedeemRejection,
} from "@/domain/tenancy/member-management";
import type { Role } from "@/domain/auth/authorization";

// Module-level scenario state. cucumber-js runs scenarios serially and every
// scenario opens with the Given that resets these, so there is no leakage. These
// steps bind the pure member-management guards (the edge defense-in-depth); the
// database enforces the same rules authoritatively (the integration suite).
let emailOutcome: Result<string, InviteEmailRejection> | undefined;
let roleOutcome: Result<Role, InviteRoleRejection> | undefined;
let changeOutcome: Result<void, LastAdminRejection> | undefined;
let redeemOutcome: Result<void, InviteRedeemRejection> | undefined;

const NOW = new Date("2027-01-02T12:00:00Z");
const FUTURE = new Date("2027-01-10T12:00:00Z");
const PAST = new Date("2027-01-01T12:00:00Z");

Given("a member-management edge", () => {
  emailOutcome = undefined;
  roleOutcome = undefined;
  changeOutcome = undefined;
  redeemOutcome = undefined;
});

When("an admin invites the email {string}", (email: string) => {
  emailOutcome = validateInviteEmail(email);
});

Then("the invite email is accepted as {string}", (normalized: string) => {
  assert.ok(emailOutcome && isOk(emailOutcome), "expected the email to be accepted");
  assert.equal(emailOutcome.value, normalized);
});

Then("the invite email is refused as {string}", (reason: string) => {
  assert.ok(emailOutcome && isErr(emailOutcome), "expected the email to be refused");
  assert.equal(emailOutcome.error, reason);
});

When("an admin assigns the role {string}", (role: string) => {
  roleOutcome = validateRole(role);
});

Then("the role is accepted as {string}", (role: string) => {
  assert.ok(roleOutcome && isOk(roleOutcome), "expected the role to be accepted");
  assert.equal(roleOutcome.value, role);
});

Then("the role is refused as {string}", (reason: string) => {
  assert.ok(roleOutcome && isErr(roleOutcome), "expected the role to be refused");
  assert.equal(roleOutcome.error, reason);
});

When("an admin change would leave {int} other admin", (count: number) => {
  changeOutcome = canRemoveOrDemoteAdmin(count);
});

When("an admin change would leave {int} other admins", (count: number) => {
  changeOutcome = canRemoveOrDemoteAdmin(count);
});

Then("the change is permitted", () => {
  assert.ok(changeOutcome && isOk(changeOutcome), "expected the change to be permitted");
});

Then("the change is refused as {string}", (reason: string) => {
  assert.ok(changeOutcome && isErr(changeOutcome), "expected the change to be refused");
  assert.equal(changeOutcome.error, reason);
});

When("a pending invite that is still in date is opened", () => {
  redeemOutcome = isInviteRedeemable({ status: "pending", expiresAt: FUTURE }, NOW);
});

When("an accepted invite is opened", () => {
  redeemOutcome = isInviteRedeemable({ status: "accepted", expiresAt: FUTURE }, NOW);
});

When("a pending invite that has expired is opened", () => {
  redeemOutcome = isInviteRedeemable({ status: "pending", expiresAt: PAST }, NOW);
});

Then("redemption is permitted", () => {
  assert.ok(redeemOutcome && isOk(redeemOutcome), "expected redemption to be permitted");
});

Then("redemption is refused as {string}", (reason: string) => {
  assert.ok(redeemOutcome && isErr(redeemOutcome), "expected redemption to be refused");
  assert.equal(redeemOutcome.error, reason);
});
