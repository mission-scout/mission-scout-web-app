#!/usr/bin/env node
// Session-verification drift gate (arch-encode) for repo ADR-0019 (ES256 JWT,
// defense in depth). In a Supabase server/BFF app, two reads look alike but are
// not: getUser() and getClaims() revalidate the token with the auth server, while
// getSession() returns whatever is in the cookie WITHOUT revalidating it. A
// server-side trust decision made on getSession() trusts an unverified token, so
// this gate forbids getSession() under src/ and requires the verified reads.
//
// This is NOT the alg:none / cookie lint (that is check-owasp-lints.mjs, ADR-0010)
// and NOT the claim validation (that is owned by src/domain/auth/identity.ts with
// its own tests). It owns one invariant nothing else owns: no unverified session
// read drives a trust decision.
//
// Escape hatch: a legitimate non-trust read can annotate its line with
//   // auth-verify:ignore=<reason>
// and the gate skips that line, so a waiver is explicit and attributed (the same
// shape as owasp-lint:ignore already used in this repo).
//
// Fails CLOSED: a missing src/ tree or zero scanned files exits non-zero.
// Exit: 0 clean, 1 an unverified-read violation, 2 could not run / nothing scanned.
//
// Comments are blanked before matching (length- and newline-preserving), so a doc
// comment that merely mentions getSession() does not false-fail a clean commit.
//
// Limitation: static, token-based, over src/ only. It matches the call by name, so
// a session read reached purely through a runtime-built property name is out of
// scope and covered by review. The escape hatch is honored on the matched line's
// raw text.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

// The unverified session read. getUser()/getClaims() are the verified reads and
// are intentionally allowed.
const FORBIDDEN = /\bgetSession\s*\(/g;
const IGNORE = /auth-verify:ignore/;

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === ".next") continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

function lineAt(src, index) {
  let line = 1;
  for (let i = 0; i < index && i < src.length; i++) if (src[i] === "\n") line++;
  return line;
}

// Blank /* */ and // comments, keeping length and newlines so offsets and line
// numbers stay aligned. `[^:]` before // leaves `https://` URLs intact.
function blankComments(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + " ".repeat(m.length - p1.length));
}

if (!existsSync(SRC)) {
  console.error("check-session-verification: FAIL (closed) — no src/ directory found");
  process.exit(2);
}
const files = walk(SRC);
if (files.length === 0) {
  console.error("check-session-verification: FAIL (closed) — zero source files scanned under src/");
  process.exit(2);
}

const violations = [];
for (const file of files) {
  const rel = relative(ROOT, file).split(sep).join("/");
  const raw = readFileSync(file, "utf8");
  const rawLines = raw.split("\n");
  const src = blankComments(raw);
  for (const m of src.matchAll(FORBIDDEN)) {
    const line = lineAt(src, m.index);
    if (IGNORE.test(rawLines[line - 1] ?? "")) continue;
    violations.push(
      `${rel}:${line} uses getSession() — server-side trust must use the verified getUser()/getClaims() (ADR-0019)`,
    );
  }
}

if (violations.length > 0) {
  console.error(
    `\ncheck-session-verification: FAIL — ${violations.length} unverified-read violation(s):`,
  );
  for (const v of violations) console.error(`  ✖ ${v}`);
  console.error(
    "\ngetSession() returns the cookie token without revalidating it. Use getUser() or " +
      "getClaims() for any trust decision. For a legitimate non-trust read, annotate the " +
      "line with // auth-verify:ignore=<reason>.",
  );
  process.exit(1);
}

console.log(
  `check-session-verification: OK — ${files.length} file(s) scanned, no unverified session reads (ADR-0019).`,
);
process.exit(0);
