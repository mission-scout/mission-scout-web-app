// Regenerates src/domain/security/blocked-user-agents.data.ts from the two vendored
// source lists in ./ua-blocklist-sources (repo ADR-0029). Run manually when refreshing
// the lists:  node scripts/gen-ua-blocklist.mjs
//
// This script IS the collision-safety and ReDoS-safety gate for the data. It:
//   1. turns each source entry into a case-insensitive regex FRAGMENT (substring match),
//   2. strips leading/trailing ".*" (redundant under RegExp.test, which already scans
//      for a substring) and collapses adjacent wildcard runs,
//   3. DROPS any fragment left with >= 2 interior ".*" — those cause cubic backtracking
//      (ReDoS) in V8 and would let a <1KB User-Agent pin a CPU for seconds,
//   4. DROPS any fragment whose literal core is < MIN_CORE_LENGTH characters (applied to
//      BOTH lists) — short bare substrings like "Bolt"/"Zeus"/"TMP" match legit clients,
//   5. DROPS mthcht entries under 8 characters (unsafe substrings like "OK"/"hi"/"IE"),
//   6. DROPS any fragment that matches a real browser or verified crawler in GOOD below.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "ua-blocklist-sources");
const OUT = join(HERE, "..", "src", "domain", "security", "blocked-user-agents.data.ts");
const MIN_CORE_LENGTH = 5;

function parseRow(line) {
  const out = []; let i = 0, cur = "", q = false;
  while (i < line.length) { const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i += 2; continue; } q = false; i++; continue; } cur += c; i++; }
    else { if (c === '"') { q = true; i++; } else if (c === ",") { out.push(cur); cur = ""; i++; } else { cur += c; i++; } } }
  out.push(cur); return out;
}
function litToRe(ua) {
  let o = ""; for (const ch of ua) {
    if (ch === "*") o += ".*";
    else if (".+?()|{}$".includes(ch)) o += "[" + ch + "]";
    else if (ch === "^") o += "\\^"; else if (ch === "[") o += "\\["; else if (ch === "]") o += "\\]"; else if (ch === "\\") o += "\\\\";
    else o += ch;
  } return o;
}
const krogzaToRe = (line) => line.replace(/\\\./g, "[.]");

// Normalize a fragment; return null if it must be dropped (ReDoS or too-short core).
function normalize(re) {
  re = re.replace(/(\.\*){2,}/g, ".*"); // collapse adjacent wildcard runs
  let prev;
  do { prev = re; re = re.replace(/^\.\*/, "").replace(/\.\*$/, ""); } while (re !== prev);
  if (re === "" || re === ".*") return null;
  const interiorWildcards = (re.match(/\.\*/g) || []).length;
  if (interiorWildcards >= 2) return null; // ReDoS guard
  const core = re.replace(/\.\*/g, "").replace(/[[\]\\]/g, "").replace(/[^A-Za-z0-9]/g, "");
  if (core.length < MIN_CORE_LENGTH) return null; // too-short substring core (both lists)
  return re;
}

const GOOD = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36 OPR/105.0.0.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (X11; Fedora; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/120.0.0.0 Mobile Safari/537.36",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "Mozilla/5.0 (compatible; DuckDuckBot/1.1; +http://duckduckgo.com/duckduckbot.html)",
  "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)",
  "Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)",
  "Mozilla/5.0 (compatible; Applebot/0.1; +http://www.apple.com/go/applebot)",
  "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; +https://openai.com/gptbot)",
  "Mozilla/5.0 (compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
  "Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)",
  "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  "Mozilla/5.0 (compatible; Claude-Web/1.0; +claudebot@anthropic.com)",
  "Mozilla/5.0 (compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
  "Mozilla/5.0 (compatible; Amazonbot/0.1; +https://developer.amazon.com/support/amazonbot)",
  "Mozilla/5.0 (compatible; Google-Extended/1.0)",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Mozilla/5.0 (compatible; Twitterbot/1.0)",
  "Mozilla/5.0 (compatible; LinkedInBot/1.0; +https://www.linkedin.com)",
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  "TelegramBot (like TwitterBot)",
  "WhatsApp/2.23.20.0",
  // Headless Chromium: the project's own Playwright e2e and legit synthetic monitors send
  // this; UA-blocking it breaks CI. Behavioral BotID is the right layer for headless.
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36",
];
const collides = (reStr) => { let re; try { re = new RegExp(reStr, "i"); } catch { return true; } return GOOD.some((g) => re.test(g)); };

const counters = { redosOrShort: 0, collision: 0, invalid: 0 };
function accept(reRaw) {
  const re = normalize(reRaw);
  if (re === null) { counters.redosOrShort++; return null; }
  try { new RegExp(re, "i"); } catch { counters.invalid++; return null; }
  if (collides(re)) { counters.collision++; return null; }
  return re;
}

const krogza = readFileSync(join(SRC, "krogza-bad-user-agents.list"), "utf8")
  .split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
const kTokens = []; for (const l of krogza) { const t = accept(krogzaToRe(l)); if (t) kTokens.push(t); }

const rows = readFileSync(join(SRC, "mthcht-suspicious-user-agents.csv"), "utf8")
  .split(/\r?\n/).filter(Boolean).slice(1).map(parseRow);
const mTokens = []; for (const r of rows) { const ua = r[0]; if (!ua || ua.length < 8) continue; const t = accept(litToRe(ua)); if (t) mTokens.push(t); }

const seen = new Set(); const all = [];
for (const t of [...kTokens, ...mTokens]) { if (!seen.has(t)) { seen.add(t); all.push(t); } }
all.sort();

const header = `// GENERATED FILE - do not edit by hand. Regenerate with scripts/gen-ua-blocklist.mjs.
//
// The known-bad / suspicious User-Agent patterns denied at the edge (domain layer).
// Source lists, vendored under scripts/ua-blocklist-sources/, retrieved 2027-01-01:
//   - mitchellkrogza/nginx-ultimate-bad-bot-blocker (_generator_lists/bad-user-agents.list)
//   - mthcht/awesome-lists (Lists/suspicious_http_user_agents_list.csv)
// ${all.length} patterns, the COLLISION-SAFE, ReDoS-SAFE strict subset. The generator
// strips redundant end-wildcards, DROPS any fragment with >= 2 interior ".*" (ReDoS) or a
// literal core under ${MIN_CORE_LENGTH} characters (both lists), drops mthcht entries under
// 8 characters, and drops any fragment matching a real browser or verified crawler. Each
// pattern is a case-insensitive regex FRAGMENT (a substring match). A User-Agent is
// attacker-controlled, so this blocks NAMED agents, not a disguised attacker (ADR-0029).\n`;
writeFileSync(OUT, header + "\nexport const BLOCKED_USER_AGENT_PATTERNS: readonly string[] = [\n" +
  all.map((t) => "  " + JSON.stringify(t) + ",").join("\n") + "\n];\n");
console.log(`wrote ${all.length} patterns (krogza ${kTokens.length} + mthcht ${mTokens.length}); dropped:`, counters);
