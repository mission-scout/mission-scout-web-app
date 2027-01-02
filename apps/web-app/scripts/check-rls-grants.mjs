#!/usr/bin/env node
// install-scope: consumer
// RLS-grant drift gate (arch-encode) for repo ADR-0013/ADR-0033.
//
// The failure this prevents (observed on PR #26): a new migration shipped a table
// with RLS policies, but the integration-test harness grants coarse table
// privileges to the `authenticated`/`anon` roles from a HAND-KEPT per-table list.
// The new table was not on the list, so every RLS test against it errored with
// "permission denied for table" — the harness silently diverged from production
// (real Supabase grants coarse privileges on every `public` table by default and
// lets RLS be the fine gate). A second, quieter variant: a table ships with RLS
// ENABLED but no policy, which denies every row to everyone — a silent lockout.
//
// This gate makes both structurally impossible to merge. For every table the
// migrations put under row-level security it asserts, from committed files alone:
//   1) the harness grants `authenticated` the full coarse write set
//      (select, insert, update, delete — or `all`), so a member can exercise the
//      table exactly as Supabase allows;
//   2) the harness grants `anon` SELECT, so an anonymous read returns 0 rows via
//      RLS rather than a permission error;
//   3) the table has at least one RLS policy (RLS without a policy is deny-all).
// It accepts BOTH grant forms — `... on all tables in schema public ...` (the
// drift-proof form) and the legacy `... on table public.a, public.b ...` list —
// so reverting the harness to a list that drops a table fails this gate.
//
// Fails CLOSED: a missing migrations dir, zero migrations, or a missing harness
// setup file exits non-zero rather than passing vacuously.
// Exit: 0 clean, 1 a drifted/again-locked table, 2 could not run / nothing scanned.
//
// Limitation: static over the migration SQL and the harness setup file. It proves
// the coarse grant and a policy EXIST for each RLS table; that each policy's USING
// clause scopes the right rows is proven by the per-table integration RLS tests,
// not here.
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const MIGRATIONS_DIR = join(ROOT, "supabase", "migrations");
const HARNESS = join(ROOT, "test", "integration", "support", "global-setup.ts");

const WRITE_PRIVS = ["select", "insert", "update", "delete"];

function die(code, msg) {
  console.error(`check-rls-grants: ${msg}`);
  process.exit(code);
}

// Strip `--` SQL comments and `//` JS line comments so a grant/policy word that
// lives only in a comment cannot be mistaken for a real statement.
function stripComments(text) {
  return text
    .split("\n")
    .map((line) => line.replace(/--.*$/, "").replace(/\/\/.*$/, ""))
    .join("\n");
}

// Every `grant <privs> on <scope> to <roles>;` statement in the SQL text.
function grantStatements(sql) {
  const out = [];
  const re = /grant\s+([\s\S]+?)\s+on\s+([\s\S]+?)\s+to\s+([\s\S]+?);/gi;
  let m;
  while ((m = re.exec(sql)) !== null) {
    out.push({
      privs: m[1].toLowerCase(),
      scope: m[2].toLowerCase(),
      roles: m[3].toLowerCase(),
    });
  }
  return out;
}

function rolesInclude(roles, role) {
  return roles.split(",").some((r) => r.trim() === role);
}

function privsInclude(privs, priv) {
  if (/\ball\b/.test(privs)) return true;
  return privs.split(",").some((p) => p.trim() === priv);
}

// Tables a grant's scope names: either the wildcard 'all', or an explicit set of
// `public.<name>` identifiers from a `table public.a, public.b` list.
function scopeTables(scope) {
  if (/\ball\s+tables\s+in\s+schema\s+public\b/.test(scope)) return "all";
  const set = new Set();
  const re = /(?:table\s+)?public\.([a-z_][a-z0-9_]*)/g;
  let m;
  while ((m = re.exec(scope)) !== null) set.add(m[1]);
  return set;
}

// Does some grant give `role` privilege `priv` on `table`?
function granted(grants, role, priv, table) {
  return grants.some((g) => {
    if (!rolesInclude(g.roles, role)) return false;
    if (!privsInclude(g.privs, priv)) return false;
    const t = scopeTables(g.scope);
    return t === "all" || t.has(table);
  });
}

// --- load inputs, fail closed ---------------------------------------------
if (!existsSync(MIGRATIONS_DIR) || !statSync(MIGRATIONS_DIR).isDirectory()) {
  die(2, `FAIL (closed) — migrations dir not found at ${MIGRATIONS_DIR}`);
}
const files = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();
if (files.length === 0) {
  die(2, `FAIL (closed) — no .sql migrations in ${MIGRATIONS_DIR}`);
}
if (!existsSync(HARNESS)) {
  die(2, `FAIL (closed) — integration harness not found at ${HARNESS}`);
}

const migrationSql = stripComments(
  files.map((f) => readFileSync(join(MIGRATIONS_DIR, f), "utf8")).join("\n"),
);
const harnessGrants = grantStatements(stripComments(readFileSync(HARNESS, "utf8")));

// RLS-enabled public tables, and the tables that have at least one policy.
const rlsTables = new Set();
{
  const re = /alter\s+table\s+public\.([a-z_][a-z0-9_]*)\s+enable\s+row\s+level\s+security/gi;
  let m;
  while ((m = re.exec(migrationSql)) !== null) rlsTables.add(m[1]);
}
const policied = new Set();
{
  const re = /create\s+policy\s+[a-z_][a-z0-9_]*\s+on\s+public\.([a-z_][a-z0-9_]*)/gi;
  let m;
  while ((m = re.exec(migrationSql)) !== null) policied.add(m[1]);
}

if (rlsTables.size === 0) {
  die(2, `FAIL (closed) — no RLS-enabled public tables found; expected at least one`);
}

// --- the invariant --------------------------------------------------------
const violations = [];
for (const t of [...rlsTables].sort()) {
  if (!policied.has(t)) {
    violations.push(`${t}: RLS is enabled but the table has no policy (deny-all / silent lockout)`);
  }
  const missingWrite = WRITE_PRIVS.filter((p) => !granted(harnessGrants, "authenticated", p, t));
  if (missingWrite.length > 0) {
    violations.push(
      `${t}: the integration harness does not grant authenticated [${missingWrite.join(", ")}] ` +
        `(add it to the "all tables in schema public" grant in test/integration/support/global-setup.ts)`,
    );
  }
  if (!granted(harnessGrants, "anon", "select", t)) {
    violations.push(
      `${t}: the integration harness does not grant anon SELECT ` +
        `(an anonymous read must return 0 rows via RLS, not a permission error)`,
    );
  }
}

if (violations.length > 0) {
  console.error("check-rls-grants: FAIL — RLS tables not reachable by the test harness:");
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(
  `check-rls-grants: OK — ${files.length} migrations scanned, ` +
    `${rlsTables.size} RLS-enabled table(s), each policied and reachable ` +
    `(authenticated read+write, anon select) by the integration harness.`,
);
process.exit(0);
