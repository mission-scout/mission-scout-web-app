import { Given, When, Then } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import { isBotBlocked, type BotVerdict } from "@/domain/security/bot-policy";

// Binds the @security bot-protection scenarios to the pure policy (repo ADR-0032).
// BotID's real verdict cannot run off Vercel, so the scenarios drive the policy with
// explicit verdicts, exactly the shape the infrastructure gateway produces.

let verdict: BotVerdict;
let blocked: boolean | undefined;

function base(): BotVerdict {
  return {
    isBot: false,
    isVerifiedBot: false,
    verifiedBotName: null,
    bypassed: false,
  };
}

Given("a bot verdict that is human", () => {
  verdict = base();
  blocked = undefined;
});

Given("a bot verdict that is an automated client", () => {
  verdict = { ...base(), isBot: true };
  blocked = undefined;
});

Given(
  "a bot verdict that is a verified crawler named {string}",
  (name: string) => {
    verdict = {
      ...base(),
      isBot: true,
      isVerifiedBot: true,
      verifiedBotName: name,
    };
    blocked = undefined;
  },
);

Given(
  "a bot verdict that was bypassed because BotID could not evaluate it",
  () => {
    verdict = { ...base(), bypassed: true };
    blocked = undefined;
  },
);

Given(
  "a bot verdict that is an automated client and also marked bypassed",
  () => {
    verdict = { ...base(), isBot: true, bypassed: true };
    blocked = undefined;
  },
);

When("the bot policy evaluates the request", () => {
  blocked = isBotBlocked(verdict);
});

Then("the bot policy allows the request", () => {
  assert.equal(blocked, false);
});

Then("the bot policy blocks the request", () => {
  assert.equal(blocked, true);
});
