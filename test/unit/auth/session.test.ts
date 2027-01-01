import { describe, it, expect } from "vitest";
import {
  evaluateSession,
  IDLE_LIMIT_MS,
  ABSOLUTE_LIMIT_MS,
  type SessionClock,
} from "@/domain/auth/session";

const NOW = 1_700_000_000_000; // fixed reference instant (epoch ms)
const MIN = 60 * 1000;

describe("evaluateSession", () => {
  it("accepts a session within both the idle and absolute windows", () => {
    const clock: SessionClock = { issuedAt: NOW - 10 * MIN, lastActiveAt: NOW - MIN };
    const r = evaluateSession(clock, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(clock);
  });

  it("accepts a just-issued session at the boundary (issuedAt === lastActiveAt === now)", () => {
    // Exercises the exact-equality edges of the fail-closed guard: lastActiveAt is
    // not BEFORE issuedAt and now is not BEFORE issuedAt when all three are equal,
    // so a freshly issued session with zero elapsed time is valid, not malformed.
    const clock: SessionClock = { issuedAt: NOW, lastActiveAt: NOW };
    const r = evaluateSession(clock, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe(clock);
  });

  it("rejects as idle once past the idle limit (exactly at the boundary)", () => {
    const issuedAt = NOW - 90 * MIN;
    const clock: SessionClock = { issuedAt, lastActiveAt: NOW - IDLE_LIMIT_MS };
    const r = evaluateSession(clock, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("idle");
  });

  it("rejects as absolute once past the absolute cap, even if recently active", () => {
    const clock: SessionClock = {
      issuedAt: NOW - ABSOLUTE_LIMIT_MS,
      lastActiveAt: NOW - MIN,
    };
    const r = evaluateSession(clock, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("absolute");
  });

  it("checks the absolute cap before idle (old issue beats recent activity)", () => {
    const clock: SessionClock = {
      issuedAt: NOW - (ABSOLUTE_LIMIT_MS + MIN),
      lastActiveAt: NOW, // not idle at all
    };
    const r = evaluateSession(clock, NOW);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("absolute");
  });

  it.each<[string, SessionClock, number]>([
    ["non-finite issuedAt", { issuedAt: NaN, lastActiveAt: NOW }, NOW],
    ["non-finite lastActiveAt", { issuedAt: NOW - MIN, lastActiveAt: Infinity }, NOW],
    ["non-finite now", { issuedAt: NOW - MIN, lastActiveAt: NOW - MIN }, NaN],
    ["non-positive issuedAt", { issuedAt: 0, lastActiveAt: 0 }, NOW],
    ["activity before issuance", { issuedAt: NOW - MIN, lastActiveAt: NOW - 2 * MIN }, NOW],
    ["session dated in the future", { issuedAt: NOW + MIN, lastActiveAt: NOW + MIN }, NOW],
    ["activity dated after now", { issuedAt: NOW - MIN, lastActiveAt: NOW + MIN }, NOW],
  ])("rejects a malformed clock: %s", (_label, clock, now) => {
    const r = evaluateSession(clock, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("malformed");
  });
});
