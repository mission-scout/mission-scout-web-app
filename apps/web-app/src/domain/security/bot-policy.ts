// Bot-protection POLICY as pure data (repo ADR-0035). BotID (the Vercel vendor)
// decides whether a request is automated; THIS module owns the one business rule
// that turns that verdict into an allow/deny decision for Mission Scout's
// mutation endpoints. It imports no framework and no vendor, so it is unit-tested
// in isolation and cannot drift with the wiring that carries it.

/**
 * A bot verdict reduced to the facts the policy needs. The infrastructure gateway
 * (`detectBot`) maps Vercel BotID's richer result onto this shape so the domain
 * never depends on the vendor's types.
 */
export interface BotVerdict {
  /** BotID classified the caller as automated. */
  readonly isBot: boolean;
  /** A bot confirmed by Vercel (IP / reverse DNS / Web Bot Auth), e.g. a crawler. */
  readonly isVerifiedBot: boolean;
  /** The verified bot's name, or null when not a verified bot. */
  readonly verifiedBotName: string | null;
  /** BotID could not evaluate this request (e.g. running outside Vercel). */
  readonly bypassed: boolean;
}

/**
 * Whether a request to a MUTATION endpoint (sign-in, create-organization) must be
 * blocked. No legitimate bot — verified crawler or otherwise — submits these forms:
 * a search crawler does not sign a user in, and an AI assistant cannot complete
 * Google OIDC. So the rule is simply "any detected bot is blocked," and being a
 * VERIFIED bot is NOT an exemption here (unlike read/crawl endpoints, where verified
 * crawlers are allowed so the site stays indexed and AEO-visible).
 *
 * `bypassed` is deliberately NOT treated as a block. When BotID cannot run (local
 * development, or any non-Vercel runtime) it returns `bypassed: true` with
 * `isBot: false`; blocking on bypass would break every non-Vercel environment,
 * while the real protection (a genuine bot on Vercel reports `isBot: true`) is
 * unaffected. A production request that is bypassed is a misconfiguration to LOG
 * (the gateway does that), not a request to deny, so the site never self-locks-out.
 */
export function isBotBlocked(verdict: BotVerdict): boolean {
  return verdict.isBot;
}
