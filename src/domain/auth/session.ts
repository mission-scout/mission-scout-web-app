// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// Session lifetime policy for UC21 sign-in. The app holds the session server-side
// (BFF) and decides expiry from the session's OWN recorded timestamps — never
// from anything the client sends (requirements ADR-0041 decision 11/30, ADR-0048).
//
// A session is valid only while it is BOTH within the idle window (time since the
// last activity) AND within the absolute cap (time since it was first issued),
// whichever runs out first. Fails closed: a malformed or impossible clock is an
// invalid session that forces a fresh Google sign-in, not a trusted one.

import { ok, err, type Result } from "@/domain/result";

/** Maximum idle time before re-authentication (requirements ADR-0048: 60 minutes). */
export const IDLE_LIMIT_MS = 60 * 60 * 1000;

/** Maximum total session age regardless of activity (requirements ADR-0048: 24 hours). */
export const ABSOLUTE_LIMIT_MS = 24 * 60 * 60 * 1000;

export interface SessionClock {
  /** Epoch ms when the session was first established at sign-in. */
  readonly issuedAt: number;
  /** Epoch ms of the most recent activity on the session. */
  readonly lastActiveAt: number;
}

/** Why a session is not valid. "malformed" covers a forged or tampered clock. */
export type SessionExpiry = "malformed" | "absolute" | "idle";

/**
 * Decide whether a session is still valid at `now` (epoch ms).
 *
 * Fail-closed guard first: every timestamp must be a finite, positive number,
 * last activity cannot precede issuance, and the session cannot be dated in the
 * future. Anything else is "malformed" — the shape a forged or tampered cookie
 * would take — and is rejected rather than trusted.
 */
export function evaluateSession(
  clock: SessionClock,
  now: number,
): Result<SessionClock, SessionExpiry> {
  const { issuedAt, lastActiveAt } = clock;
  if (
    !Number.isFinite(issuedAt) ||
    !Number.isFinite(lastActiveAt) ||
    !Number.isFinite(now) ||
    issuedAt <= 0 ||
    lastActiveAt < issuedAt ||
    now < issuedAt ||
    lastActiveAt > now
  ) {
    return err("malformed");
  }
  if (now - issuedAt >= ABSOLUTE_LIMIT_MS) return err("absolute");
  if (now - lastActiveAt >= IDLE_LIMIT_MS) return err("idle");
  return ok(clock);
}
