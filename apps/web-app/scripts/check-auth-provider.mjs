#!/usr/bin/env node
// Auth-provider drift gate (arch-encode): enforces ADR-0004's decision that
// authentication is GOOGLE-ONLY — "Google-only sign-in through Supabase Auth
// (OIDC), no app passwords and no MFA in v1". This is the Q1 demonstration that an
// ADR decision is gated against drift mechanically, the same way ADR-0002's
// Dependency Rule is (check-architecture.mjs). If someone later adds password
// sign-in, OTP / magic-link, SSO, password signup, or an OAuth provider other than
// Google, the build fails here instead of the constraint eroding silently.
//
// What it forbids in src/:
//   - the Supabase non-Google auth methods, matched as method CALLS so a component
//     named e.g. SignUpButton is not a false hit:
//     signInWithPassword, signInWithOtp, verifyOtp, resetPasswordForEmail,
//     signInWithSSO, signUp, reauthenticate
//   - any `provider: "<x>"` whose value is not "google"
//
// Fails CLOSED: a missing src tree or zero scanned files exits non-zero.
// Exit: 0 clean, 1 a Google-only violation, 2 could not run / nothing scanned.
//
// Comments are blanked before matching (length- and newline-preserving, so line
// numbers stay correct), so a doc comment that merely MENTIONS a forbidden method
// or provider (e.g. `// never call .signUp()`) does not false-fail a clean commit.
//
// Limitation: static and token-based. It cannot catch a fully hand-rolled auth
// path that avoids these Supabase method names; it does not blank string literals
// (doing so would blind the provider check, whose drift value IS a string), so a
// forbidden token inside a runtime string is a rare residual false-positive; and
// the provider check reads any `provider:` string key (today only the OAuth one). A
// non-auth `provider:` field added later would need tuning here; it fails safe
// (flags, not misses). A genuine, reasoned exception is recorded as a new ADR that
// supersedes or amends ADR-0004, not a silent edit to this list.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const ALLOWED_PROVIDER = "google";

const FORBIDDEN_CALL =
  /\.(signInWithPassword|signInWithOtp|verifyOtp|resetPasswordForEmail|signInWithSSO|signUp|reauthenticate)\s*\(/g;
const PROVIDER = /\bprovider\s*:\s*["']([^"']+)["']/g;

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

// Blank /* */ and // comments, keeping length and newlines so match offsets and
// line numbers stay aligned. `[^:]` before // leaves `https://` URLs intact.
function blankComments(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + " ".repeat(m.length - p1.length));
}

if (!existsSync(SRC)) {
  console.error("check-auth-provider: FAIL (closed) — no src/ directory found");
  process.exit(2);
}
const files = walk(SRC);
if (files.length === 0) {
  console.error("check-auth-provider: FAIL (closed) — zero source files scanned under src/");
  process.exit(2);
}

const violations = [];
for (const file of files) {
  const rel = relative(ROOT, file).split(sep).join("/");
  const src = blankComments(readFileSync(file, "utf8"));
  for (const m of src.matchAll(FORBIDDEN_CALL)) {
    violations.push(`${rel}:${lineAt(src, m.index)} uses ${m[1]}() — not a Google-only sign-in path`);
  }
  for (const m of src.matchAll(PROVIDER)) {
    if (m[1] !== ALLOWED_PROVIDER) {
      violations.push(`${rel}:${lineAt(src, m.index)} sets provider: "${m[1]}" — only "${ALLOWED_PROVIDER}" is allowed`);
    }
  }
}

if (violations.length > 0) {
  console.error(`\ncheck-auth-provider: FAIL — ${violations.length} Google-only violation(s):`);
  for (const v of violations) console.error(`  ✖ ${v}`);
  console.error(
    "\nAuthentication is Google-only (ADR-0004). To add another method, write an ADR " +
      "that supersedes or amends ADR-0004, then update this gate in the same change.",
  );
  process.exit(1);
}

console.log(`check-auth-provider: OK — ${files.length} file(s) scanned, authentication is Google-only.`);
process.exit(0);
