// Domain layer: pure, framework-free (enforced by scripts/check-architecture.mjs).
//
// The edge User-Agent blocklist decision (repo ADR-0029). This is the second,
// service/domain-layer network control that pairs with the Vercel WAF rules: the
// WAF is hard-capped at 40 custom rules, far too few for a ~1,500-entry list, so
// the full blocklist lives here in code where there is no cap, and runs in the
// proxy (src/proxy.ts) before any handler.
//
// This module owns the DECISION as a pure function over the User-Agent string. It
// touches no request or response object, so it is unit-testable on its own. The
// proxy reads the header and applies the 403.
//
// HONEST LIMITS, stated not hidden:
//  - A User-Agent is attacker-controlled. This blocks NAMED bad agents (scrapers,
//    scanners, known-bad tools), NOT a disguised attacker who sends a normal
//    browser string. The defense against a spoofed browser is behavioral
//    (Vercel Bot Protection / BotID challenge), a different layer.
//  - The blocklist is a substring match, which is inherently false-positive prone.
//    The patterns are the COLLISION-SAFE STRICT subset (see the data file header):
//    every one was tested against a 40-UA corpus of real browsers and verified
//    crawlers and dropped if it matched. The verified-crawler allowlist below is a
//    second safety net so SEO and AEO crawlers are never blocked.

import { BLOCKED_USER_AGENT_PATTERNS } from "./blocked-user-agents.data";

/** Only the first this-many characters of the User-Agent are examined. A real
 *  User-Agent is well under this; the bound guards against a pathological
 *  megabyte-long header forcing needless regex work (a cheap DoS). */
export const MAX_USER_AGENT_LENGTH = 1024;

/**
 * Verified good crawlers: search engines (SEO) and AI assistants (AEO) plus the
 * social link-unfurlers. Checked FIRST and, on a match, the request is ALWAYS
 * allowed — even if a blocklist pattern would also match — so a crawler is never
 * blocked. This string is itself spoofable, but allowing a spoofed crawler is
 * low-risk; the cost it avoids (ever blocking a real Googlebot or GPTBot, which
 * would silently destroy SEO/AEO) is high. Commercial SEO-tool crawlers and
 * aggressive scrapers are deliberately NOT here: the blocklist is meant to stop
 * them.
 */
const VERIFIED_CRAWLER_TOKENS: readonly string[] = [
  // Google (search + AI + ads infrastructure)
  "Googlebot",
  "Google-InspectionTool",
  "Storebot-Google",
  "Google-Extended",
  "APIs-Google",
  "AdsBot-Google",
  "Mediapartners-Google",
  "FeedFetcher-Google",
  "GoogleOther",
  "Google-Safety",
  "Google Favicon",
  // Other search engines
  "bingbot",
  "BingPreview",
  "msnbot",
  "adidxbot",
  "Slurp",
  "DuckDuckBot",
  "DuckAssistBot",
  "YandexBot",
  "Baiduspider",
  "Applebot",
  // AI assistants / answer engines (AEO)
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-Web",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Amazonbot",
  "YouBot",
  "cohere-ai",
  // Social / link unfurlers
  "facebookexternalhit",
  "facebookcatalog",
  "meta-externalagent",
  "Twitterbot",
  "LinkedInBot",
  "Pinterest",
  "redditbot",
  "Slackbot",
  "Discordbot",
  "TelegramBot",
  "WhatsApp",
  "Embedly",
];

/** Escape the regex metacharacters in a literal allowlist token so it matches as
 *  a plain substring. Exported for direct testing (the built-in crawler tokens are
 *  all plain text, so the escape path would otherwise never be exercised). */
export function escapeLiteral(token: string): string {
  return token.replace(/[.*+?()|{}$^[\]\\]/g, (m) => `\\${m}`);
}

const VERIFIED_CRAWLER_RE = new RegExp(
  `(?:${VERIFIED_CRAWLER_TOKENS.map(escapeLiteral).join("|")})`,
  "i",
);

// The blocklist is compiled as several chunked regexes rather than one giant
// alternation: it keeps each compiled pattern small and well under any engine
// size limit, and matching short-circuits on the first chunk that hits. The
// patterns are already regex fragments (see the data file).
const CHUNK_SIZE = 350;

/**
 * Compile the blocklist fragments into chunked regexes, DEFENSIVELY. The data file
 * is regenerated from changing external lists, so a future refresh could introduce
 * a malformed fragment. A chunk whose combined pattern fails to compile is retried
 * fragment-by-fragment: the good fragments stay live and the bad ones are recorded
 * in `skipped` (reported, not swallowed). This guarantees module load never throws,
 * so one bad pattern can never 500 every request by breaking the middleware import.
 * Exported for testing.
 */
export function compileBlocklist(patterns: readonly string[]): {
  chunks: RegExp[];
  skipped: string[];
} {
  const chunks: RegExp[] = [];
  const skipped: string[] = [];
  for (let i = 0; i < patterns.length; i += CHUNK_SIZE) {
    const slice = patterns.slice(i, i + CHUNK_SIZE);
    try {
      chunks.push(new RegExp(`(?:${slice.join("|")})`, "i"));
    } catch {
      for (const pattern of slice) {
        try {
          chunks.push(new RegExp(pattern, "i"));
        } catch {
          skipped.push(pattern);
        }
      }
    }
  }
  return { chunks, skipped };
}

const { chunks: BLOCKLIST_CHUNKS } = compileBlocklist(BLOCKED_USER_AGENT_PATTERNS);

/** True when the (already length-bounded) User-Agent is a verified SEO/AEO/social
 *  crawler that must never be blocked. */
export function isVerifiedCrawler(userAgent: string): boolean {
  return VERIFIED_CRAWLER_RE.test(userAgent);
}

/** True when the (already length-bounded) User-Agent matches a known-bad pattern. */
export function matchesBlocklist(userAgent: string): boolean {
  return BLOCKLIST_CHUNKS.some((re) => re.test(userAgent));
}

/**
 * The decision the proxy enforces: should this request be blocked at the edge for
 * its User-Agent? A missing or empty User-Agent is NOT blocked (many legitimate
 * clients omit it, and blocking empties is a false-positive risk the behavioral
 * layer handles better). A verified crawler is never blocked. Otherwise, block iff
 * the User-Agent matches the known-bad blocklist.
 */
export function shouldBlockUserAgent(userAgent: string | null | undefined): boolean {
  if (!userAgent) return false;
  const bounded = userAgent.slice(0, MAX_USER_AGENT_LENGTH);
  if (isVerifiedCrawler(bounded)) return false;
  return matchesBlocklist(bounded);
}
