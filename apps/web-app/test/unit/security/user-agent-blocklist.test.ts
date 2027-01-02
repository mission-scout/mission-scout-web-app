import { describe, it, expect } from "vitest";
import {
  shouldBlockUserAgent,
  isVerifiedCrawler,
  matchesBlocklist,
  escapeLiteral,
  compileBlocklist,
  MAX_USER_AGENT_LENGTH,
} from "@/domain/security/user-agent-blocklist";
import { BLOCKED_USER_AGENT_PATTERNS } from "@/domain/security/blocked-user-agents.data";

// Real, current User-Agents that MUST be allowed (a representative spread across
// OS and engine). A regression here means we started blocking real people.
const REAL_BROWSERS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15",
  "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (X11; Ubuntu; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
  // The project's own Playwright e2e sends HeadlessChrome; it must NOT be blocked.
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36",
];

// Verified crawlers that MUST be allowed so SEO and AEO are never broken.
const VERIFIED_CRAWLERS = [
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "Mozilla/5.0 (compatible; DuckDuckBot/1.1; +http://duckduckgo.com/duckduckbot.html)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; +https://openai.com/gptbot)",
  "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Mozilla/5.0 (compatible; Twitterbot/1.0)",
];

// Known-bad agents present in the committed data (verified by grep of the data file).
const BAD_AGENTS = [
  "AhrefsBot/7.0 (+http://ahrefs.com/robot/)",
  "Mozilla/5.0 (compatible; MJ12bot/v1.4.8; http://mj12bot.com/)",
  "360Spider",
  "Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)",
  "Mozilla/5.0 (compatible; DotBot/1.2; +https://opensiteexplorer.org/dotbot)",
  "Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)",
  "Mozilla/5.0 (compatible; Petalbot; +https://webmaster.petalsearch.com/site/petalbot)",
  "Mozilla/5.0 (compatible; DataForSeoBot/1.0; +https://dataforseo.com/dataforseo-bot)",
];

describe("shouldBlockUserAgent", () => {
  it("allows every real browser User-Agent", () => {
    for (const ua of REAL_BROWSERS) {
      expect(shouldBlockUserAgent(ua), ua).toBe(false);
    }
  });

  it("allows every verified SEO/AEO/social crawler", () => {
    for (const ua of VERIFIED_CRAWLERS) {
      expect(shouldBlockUserAgent(ua), ua).toBe(false);
    }
  });

  it("blocks known-bad agents present in the blocklist", () => {
    for (const ua of BAD_AGENTS) {
      expect(shouldBlockUserAgent(ua), ua).toBe(true);
    }
  });

  it("does not block a missing, empty, null, or undefined User-Agent", () => {
    expect(shouldBlockUserAgent(null)).toBe(false);
    expect(shouldBlockUserAgent(undefined)).toBe(false);
    expect(shouldBlockUserAgent("")).toBe(false);
  });

  it("lets a verified crawler through even if a blocklist token is also present", () => {
    // Allowlist is checked first and wins: a request that looks like Googlebot is
    // never blocked, even when a bad-bot token is appended to the string.
    const ua = "Mozilla/5.0 (compatible; Googlebot/2.1) AhrefsBot";
    expect(matchesBlocklist(ua)).toBe(true); // the bad token does match
    expect(isVerifiedCrawler(ua)).toBe(true); // but it is a verified crawler
    expect(shouldBlockUserAgent(ua)).toBe(false); // so it is allowed
  });

  it("only examines the first MAX_USER_AGENT_LENGTH characters (DoS bound)", () => {
    // Appending a token PAST the bound cannot change the verdict, because the
    // slice never reaches it. (Asserted relatively, so it holds whatever the
    // filler itself matches.)
    const filler = " ".repeat(MAX_USER_AGENT_LENGTH + 50);
    expect(shouldBlockUserAgent(filler + "AhrefsBot")).toBe(
      shouldBlockUserAgent(filler),
    );
    // The same token WITHIN the bound is blocked.
    expect(shouldBlockUserAgent("AhrefsBot " + "b".repeat(10))).toBe(true);
  });
});

describe("isVerifiedCrawler", () => {
  it("is true for a verified crawler and false for a normal browser", () => {
    expect(isVerifiedCrawler(VERIFIED_CRAWLERS[0])).toBe(true);
    expect(isVerifiedCrawler(REAL_BROWSERS[0])).toBe(false);
  });
});

describe("matchesBlocklist", () => {
  it("matches a known-bad agent and not a real browser", () => {
    expect(matchesBlocklist(BAD_AGENTS[0])).toBe(true);
    expect(matchesBlocklist(REAL_BROWSERS[0])).toBe(false);
  });
});

describe("escapeLiteral", () => {
  it("escapes every regex metacharacter so a token matches as a plain substring", () => {
    expect(escapeLiteral("a.b*c+d?e(f)g|h{i}j$k^l[m]n\\o")).toBe(
      "a\\.b\\*c\\+d\\?e\\(f\\)g\\|h\\{i\\}j\\$k\\^l\\[m\\]n\\\\o",
    );
  });

  it("leaves a plain alphanumeric token unchanged", () => {
    expect(escapeLiteral("Googlebot")).toBe("Googlebot");
  });
});

describe("compileBlocklist (fail-open-safe, never throws at load)", () => {
  it("skips a malformed fragment and keeps the good ones live", () => {
    const { chunks, skipped } = compileBlocklist(["AhrefsBot", "(unclosed["]);
    expect(skipped).toEqual(["(unclosed["]);
    // The good fragment still compiled and still matches.
    expect(chunks.some((re) => re.test("AhrefsBot/7.0"))).toBe(true);
  });

  it("compiles the whole committed list with zero malformed fragments", () => {
    const { skipped } = compileBlocklist(BLOCKED_USER_AGENT_PATTERNS);
    expect(skipped).toEqual([]);
  });
});

describe("the committed blocklist is ReDoS-safe by construction", () => {
  // Every pattern may contain AT MOST ONE ".*". Two or more interior wildcards make
  // V8 backtracking cubic, which a <1KB User-Agent could exploit to pin a CPU. This
  // invariant is the structural guarantee (discriminating: a reintroduced
  // multi-wildcard pattern fails this test).
  it("has no pattern with two or more wildcards", () => {
    const offenders = BLOCKED_USER_AGENT_PATTERNS.filter(
      (p) => (p.match(/\.\*/g) ?? []).length >= 2,
    );
    expect(offenders).toEqual([]);
  });

  it("matches a hostile multi-token User-Agent in well under a second", () => {
    // The classic ReDoS trigger ("SELECT FROM SELECT FROM ...") at the length bound.
    const hostile = "SELECT FROM ".repeat(MAX_USER_AGENT_LENGTH / 12);
    const start = performance.now();
    shouldBlockUserAgent(hostile);
    expect(performance.now() - start).toBeLessThan(100);
  });
});
