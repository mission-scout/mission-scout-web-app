import { Given, Then } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import { shouldBlockUserAgent } from "@/domain/security/user-agent-blocklist";

// Module-level scenario state. cucumber-js runs scenarios serially and every
// scenario opens with a Given that sets it, so there is no leakage. (The single
// World constructor belongs to auth.steps.ts; these steps do not touch it.)
let blocked = false;

Given("a request whose user agent is {string}", (userAgent: string) => {
  blocked = shouldBlockUserAgent(userAgent);
});

Given("a request with no user agent", () => {
  blocked = shouldBlockUserAgent(null);
});

Then("the request is blocked at the edge", () => {
  assert.equal(blocked, true, "expected the request to be blocked at the edge");
});

Then("the request is allowed through", () => {
  assert.equal(blocked, false, "expected the request to be allowed through");
});
