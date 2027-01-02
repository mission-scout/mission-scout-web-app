import { describe, it, expect } from "vitest";
import { isBotBlocked, type BotVerdict } from "@/domain/security/bot-policy";

// The pure bot-protection policy (repo ADR-0032). BotID's own verdict cannot run off
// Vercel, so these tests pin the one business rule that turns a verdict into an
// allow/deny decision for the mutation endpoints (sign-in, create-organization).

function verdict(over: Partial<BotVerdict> = {}): BotVerdict {
  return {
    isBot: false,
    isVerifiedBot: false,
    verifiedBotName: null,
    bypassed: false,
    ...over,
  };
}

describe("isBotBlocked", () => {
  it("allows a human", () => {
    expect(isBotBlocked(verdict({ isBot: false }))).toBe(false);
  });

  it("blocks a detected bot", () => {
    expect(isBotBlocked(verdict({ isBot: true }))).toBe(true);
  });

  it("blocks a VERIFIED bot too — a crawler has no business signing in or creating an org", () => {
    expect(
      isBotBlocked(
        verdict({ isBot: true, isVerifiedBot: true, verifiedBotName: "googlebot" }),
      ),
    ).toBe(true);
  });

  it("allows a bypassed verdict (off-Vercel / dev) so the app never self-locks-out", () => {
    // Off Vercel, BotID returns bypassed with isBot false; blocking on bypass would
    // break every non-Vercel runtime while adding no protection.
    expect(isBotBlocked(verdict({ isBot: false, bypassed: true }))).toBe(false);
  });

  it("still blocks a bot even if the verdict is also marked bypassed", () => {
    // Defence in depth: the decision is driven by isBot, not by the bypass flag.
    expect(isBotBlocked(verdict({ isBot: true, bypassed: true }))).toBe(true);
  });
});
