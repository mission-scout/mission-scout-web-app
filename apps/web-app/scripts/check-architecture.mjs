#!/usr/bin/env node
// Architecture gate (the mandatory `npm run check:architecture`).
//
// Enforces the Dependency Rule (Clean Architecture): source dependencies point
// INWARD only. Inner layers must not import outer layers or the framework.
//
//   domain        (innermost: pure business logic)
//     ^  application  (use-cases / services; depends on domain only)
//     ^    infrastructure (adapters: db, external services; implements ports)
//     ^      app / components (outermost: Next.js routes + UI)
//
// This catches "drift from architecture decisions" (Week 5) mechanically, e.g.
// a domain file importing `next/headers` or a screen reaching past a service.
//
// Fails CLOSED: a missing src tree or zero scanned files exits non-zero.
// Exit codes: 0 = clean, 1 = violations found, 2 = could not run / nothing scanned.
//
// Limitation: import detection is static and string-literal based (import /
// export-from / require / dynamic import). It does not resolve re-exports or
// computed specifiers. Those are rare in this codebase; widen the parser if a
// real case escapes (treat an escaped drift as a missing rule, per arch-encode).

import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

// Layer -> import specifiers it may NOT use. A specifier matches if it equals
// the entry or starts with entry + "/".
const FORBIDDEN = {
  domain: [
    "next",
    "react",
    "react-dom",
    "server-only",
    "client-only",
    "@/app",
    "@/application",
    "@/infrastructure",
    "@/components",
    "@/lib", // @/lib holds presentation utils (shadcn cn); pure shared helpers go in @/domain
  ],
  application: [
    "next",
    "react",
    "react-dom",
    "@/app",
    "@/infrastructure",
    "@/components",
    "@/lib",
  ],
  infrastructure: ["react", "react-dom", "@/app", "@/components", "@/lib"],
};

// Map a repo-relative path to its layer, or null if the gate does not govern it.
function layerOf(relPath) {
  const p = relPath.split(sep).join("/");
  if (p.startsWith("src/domain/")) return "domain";
  if (p.startsWith("src/application/")) return "application";
  if (p.startsWith("src/infrastructure/")) return "infrastructure";
  return null; // app/, components/, lib/ are outer layers: not constrained here
}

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

const IMPORT_RE =
  /(?:import\s[^'"]*from\s*|import\s*|export\s[^'"]*from\s*|require\s*\(\s*|import\s*\(\s*)['"]([^'"]+)['"]/g;

function importsOf(source) {
  const specs = [];
  let m;
  while ((m = IMPORT_RE.exec(source)) !== null) specs.push(m[1]);
  return specs;
}

function matches(spec, entry) {
  return spec === entry || spec.startsWith(entry + "/");
}

function main() {
  if (!existsSync(SRC)) {
    console.error("check-architecture: FAIL (closed) — no src/ directory found");
    process.exit(2);
  }

  const files = walk(SRC);
  if (files.length === 0) {
    console.error(
      "check-architecture: FAIL (closed) — zero source files scanned under src/",
    );
    process.exit(2);
  }

  const violations = [];
  const perLayer = { domain: 0, application: 0, infrastructure: 0, other: 0 };

  for (const file of files) {
    const rel = relative(ROOT, file);
    const layer = layerOf(rel);
    if (!layer) {
      perLayer.other++;
      continue;
    }
    perLayer[layer]++;
    const forbidden = FORBIDDEN[layer];
    const src = readFileSync(file, "utf8");
    for (const spec of importsOf(src)) {
      for (const entry of forbidden) {
        if (matches(spec, entry)) {
          violations.push({ rel: rel.split(sep).join("/"), layer, spec, entry });
        }
      }
    }
  }

  const governed = perLayer.domain + perLayer.application + perLayer.infrastructure;
  console.log(
    `check-architecture: scanned ${files.length} files ` +
      `(${perLayer.domain} domain, ${perLayer.application} application, ` +
      `${perLayer.infrastructure} infrastructure, ${perLayer.other} other)`,
  );

  if (violations.length > 0) {
    console.error(
      `\ncheck-architecture: FAIL — ${violations.length} dependency-rule violation(s):`,
    );
    for (const v of violations) {
      console.error(`  ${v.rel} [${v.layer}] imports "${v.spec}" (forbidden: ${v.entry})`);
    }
    console.error(
      "\nInner layers must not import outer layers or the framework. Move the " +
        "logic to the right layer or depend through a port. See docs/adr/0002.",
    );
    process.exit(1);
  }

  console.log(
    `check-architecture: OK — 0 violations across ${governed} governed file(s).`,
  );
  process.exit(0);
}

main();
