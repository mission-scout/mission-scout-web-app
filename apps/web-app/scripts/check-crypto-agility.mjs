#!/usr/bin/env node
// Crypto-agility drift gate (arch-encode) for repo ADR-0020 (cryptographic
// agility). NIST IR 8547 requires building long-term crypto agility so a forced
// algorithm migration (off a broken cipher, or to a post-quantum one) is a
// configuration change, not a rewrite. That only works if every ciphertext is
// tagged with WHICH algorithm and WHICH key produced it.
//
// Rule: any file under src/ that constructs a cipher — node:crypto
// (createCipheriv / createDecipheriv) or Web Crypto (subtle.encrypt / subtle.wrapKey) —
// must also carry an algorithm-id token and a key-id token in the same file, so the
// envelope it writes is self-describing.
//
//   algorithm id:  algId / algorithmId / alg_id / algorithm_id
//   key id:        keyId / kid / keyRef / keyVersion / key_id
//
// A file that does no cipher construction is not subject to the rule. With no
// crypto module yet, this gate passes (nothing constructs a cipher) and activates
// the moment encryption code lands — its detection is proven now by a discriminating
// test that plants a cipher without tags.
//
// Fails CLOSED: a missing src/ tree or zero scanned files exits non-zero.
// Exit: 0 clean, 1 an untagged cipher file, 2 could not run / nothing scanned.
//
// Comments are blanked before matching, so neither a cipher call nor a tag that
// lives only in a comment counts (a commented cipher does not trigger the rule, and
// a commented tag does not satisfy it).
//
// Limitation: static and token-based over src/ only. It proves the tags are PRESENT
// in the producing file, not that they are written into every ciphertext at runtime;
// that end-to-end guarantee is a unit test on the envelope module, landed with it.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

const CONSTRUCTS_CIPHER = /\bcreate(Cipher|Decipher)iv\s*\(|\bsubtle\.(encrypt|wrapKey)\s*\(/;
const HAS_ALG_ID = /\balg(orithm)?[_]?id\b/i;
const HAS_KEY_ID = /\b(key[_]?id|kid|key[_]?ref|key[_]?version)\b/i;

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

// Blank /* */ and // comments, keeping length and newlines. `[^:]` before // leaves
// `https://` URLs intact.
function blankComments(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:])\/\/[^\n]*/g, (m, p1) => p1 + " ".repeat(m.length - p1.length));
}

if (!existsSync(SRC)) {
  console.error("check-crypto-agility: FAIL (closed) — no src/ directory found");
  process.exit(2);
}
const files = walk(SRC);
if (files.length === 0) {
  console.error("check-crypto-agility: FAIL (closed) — zero source files scanned under src/");
  process.exit(2);
}

const violations = [];
let cipherFiles = 0;
for (const file of files) {
  const rel = relative(ROOT, file).split(sep).join("/");
  const src = blankComments(readFileSync(file, "utf8"));
  if (!CONSTRUCTS_CIPHER.test(src)) continue;
  cipherFiles++;
  const missing = [];
  if (!HAS_ALG_ID.test(src)) missing.push("an algorithm id (algId)");
  if (!HAS_KEY_ID.test(src)) missing.push("a key id (keyId)");
  if (missing.length > 0) {
    violations.push(`${rel} constructs a cipher but is missing ${missing.join(" and ")} (ADR-0020)`);
  }
}

if (violations.length > 0) {
  console.error(`\ncheck-crypto-agility: FAIL — ${violations.length} untagged cipher file(s):`);
  for (const v of violations) console.error(`  ✖ ${v}`);
  console.error(
    "\nEvery ciphertext must carry an algorithm id and a key id so the algorithm or key " +
      "can be swapped without a rewrite (ADR-0020). Tag the envelope in the file that builds it.",
  );
  process.exit(1);
}

console.log(
  `check-crypto-agility: OK — ${files.length} file(s) scanned, ${cipherFiles} construct a cipher, all tagged (ADR-0020).`,
);
process.exit(0);
