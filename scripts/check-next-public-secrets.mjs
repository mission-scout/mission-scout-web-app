#!/usr/bin/env node
// NEXT_PUBLIC secret-leak gate (howtoharden Vercel 6.4; OWASP Secrets Management
// cheat sheet, retrieved 2026-10-11; repo ADR-0034).
//
// Next.js inlines every `NEXT_PUBLIC_*` environment variable into the CLIENT
// bundle at build time, so anything named like a secret and exposed that way is
// shipped to every visitor. This gate fails the build when a `NEXT_PUBLIC_`
// identifier has a SECRET-SHAPED name (SECRET, PRIVATE, API_KEY, TOKEN, PASSWORD,
// CREDENTIAL, SERVICE_ROLE, DATABASE_URL, …), wherever it appears: source under
// src/ and any committed .env* example file.
//
// It is a NAME heuristic, deliberately: it reports variable NAMES only, never
// values, so running it can never itself leak a secret. The guide calls this a
// heuristic, not proof; it fails SAFE (flags a suspicious name, does not miss by
// reading values). A genuinely-public variable that unavoidably carries such a
// token is handled by a reasoned ADR that amends this list, never a silent edit.
//
// Fails CLOSED: if neither src/ nor any .env* file can be scanned (zero files),
// it exits non-zero rather than passing vacuously.
// Exit: 0 clean (prints the scan count), 1 a secret-shaped NEXT_PUBLIC_ name
// found, 2 could not run / nothing scanned.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

// Secret-shaped tokens. Whole-token matches against the suffix after
// `NEXT_PUBLIC_`, so a safe publishable name (SUPABASE_ANON_KEY, SUPABASE_URL,
// MAPBOX_PUBLIC_TOKEN is still flagged by TOKEN — intentional, it fails safe) is
// judged on its name. Ordered roughly specific-first for a clearer report.
const SECRET_TOKENS = [
  "CLIENT_SECRET",
  "WEBHOOK_SECRET",
  "SESSION_SECRET",
  "OAUTH_SECRET",
  "JWT_SECRET",
  "STRIPE_SECRET",
  "SIGNING_KEY",
  "ENCRYPTION_KEY",
  "PRIVATE_KEY",
  "AWS_SECRET_ACCESS_KEY",
  "SENDGRID_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "API_KEY",
  "APIKEY",
  "SERVICE_ROLE",
  "SERVICE_ACCOUNT",
  "DATABASE_URL",
  "DB_URL",
  "DB_PASSWORD",
  "PASSWORD",
  "PASSWD",
  "CREDENTIAL",
  "SECRET",
  "PRIVATE",
  "TOKEN",
];
// A NEXT_PUBLIC_ identifier. The `NEXT_PUBLIC_` PREFIX is exact (Next.js inlines
// only that literal prefix), but the SUFFIX may be MIXED CASE and Next.js still
// inlines its value, so match any case in the suffix and compare case-insensitively
// below. Without this a name like `NEXT_PUBLIC_Stripe_SECRET_KEY` would slip past.
const NEXT_PUBLIC = /\bNEXT_PUBLIC_([A-Za-z0-9_]+)\b/g;

function isSecretShaped(suffix) {
  const upper = suffix.toUpperCase();
  return SECRET_TOKENS.find((t) => upper.includes(t));
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (name === "node_modules" || name === ".next" || name === ".git") continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|json)$/.test(name)) {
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

// The files to scan: every source file under src/, plus any committed .env* file
// (examples; real .env* are gitignored, but an example can still carry a bad name).
const files = [];
if (existsSync(SRC) && statSync(SRC).isDirectory()) files.push(...walk(SRC));
for (const name of readdirSync(ROOT)) {
  if (/^\.env($|\.)/.test(name) && statSync(join(ROOT, name)).isFile()) {
    files.push(join(ROOT, name));
  }
}

if (files.length === 0) {
  console.error(
    "check-next-public-secrets: FAIL (closed) — nothing to scan (no src/ tree and no .env* files).",
  );
  process.exit(2);
}

const findings = [];
for (const file of files) {
  const src = readFileSync(file, "utf8");
  for (const m of src.matchAll(NEXT_PUBLIC)) {
    const suffix = m[1];
    const token = isSecretShaped(suffix);
    if (token) {
      findings.push({
        file: relative(ROOT, file),
        line: lineAt(src, m.index ?? 0),
        name: `NEXT_PUBLIC_${suffix}`,
        token,
      });
    }
  }
}

if (findings.length > 0) {
  console.error(
    `check-next-public-secrets: FAIL — ${findings.length} secret-shaped NEXT_PUBLIC_ name(s). These are inlined into the client bundle:`,
  );
  // Names only — never values.
  for (const f of findings) {
    console.error(`  ${f.file}:${f.line}  ${f.name}  (matched "${f.token}")`);
  }
  console.error(
    "Rename to a server-only variable (drop NEXT_PUBLIC_), or amend the allowed list in a reasoned ADR if the value is genuinely public.",
  );
  process.exit(1);
}

console.log(
  `check-next-public-secrets: OK — ${files.length} file(s) scanned, 0 secret-shaped NEXT_PUBLIC_ names.`,
);
process.exit(0);
