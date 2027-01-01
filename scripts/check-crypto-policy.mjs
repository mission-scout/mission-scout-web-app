#!/usr/bin/env node
// Crypto-policy drift gate (arch-encode) for repo ADR-0017 (quantum-safe data at
// rest). Two rules, enforced so the at-rest design cannot erode as encryption code
// is added later:
//
//   1) Symmetric cipher: the only allowed AES cipher is AES-256-GCM (or -GCM-SIV).
//      Forbidden in src/:
//        - any AES-128 / AES-192 cipher (weakened by Grover; ADR-0017 needs AES-256)
//        - AES-256 in any non-GCM mode (CBC, ECB, CTR, CFB, OFB, CCM, ...): no AEAD,
//          or a non-approved AEAD
//        - the Web Crypto non-AEAD names "AES-CBC" / "AES-CTR" / "AES-ECB"
//   2) No asymmetric cryptography in the at-rest / key-wrap confidentiality path.
//      Forbidden in src/:
//        - Node: publicEncrypt / privateDecrypt / privateEncrypt / publicDecrypt
//          (RSA encryption) and createECDH / computeSecret (ECDH key agreement)
//        - Web Crypto names "RSA-OAEP" (RSA encryption) and "ECDH" (key agreement)
//      These are harvest-now-decrypt-later exposures (Shor). Data keys are wrapped
//      with a SYMMETRIC key-encrypting key only.
//
// Covers BOTH crypto APIs this Next.js app can reach: node:crypto and the Web
// Crypto API (crypto.subtle), the latter being the only one in the edge runtime.
//
// NOT forbidden: digital SIGNATURES (node sign/verify, Web Crypto "ECDSA" /
// "RSA-PSS", JWT ES256 — ADR-0019), hashing, HMAC, AES-256-GCM, and AES key wrap
// ("AES-KW", a symmetric KEK). This gate is about confidentiality, not signing.
//
// Fails CLOSED: a missing src/ tree or zero scanned files exits non-zero.
// Exit: 0 clean, 1 a crypto-policy violation, 2 could not run / nothing scanned.
//
// Comments are blanked before matching (length- and newline-preserving), so a doc
// comment that merely names a forbidden cipher does not false-fail a clean commit.
//
// Limitation: static, over src/ only. It matches Node cipher/call names and Web
// Crypto algorithm-name string LITERALS. An algorithm chosen at runtime from a
// variable, or a separator-less Node name (which Node itself rejects), is out of
// scope and covered by review; it fails safe (a miss, never a false-flag). A
// reasoned exception is an ADR that amends ADR-0017, not a silent edit here.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const SRC = join(ROOT, "src");

// Any Node-style AES cipher token; each is checked against the allowlist below, so
// a new non-GCM mode (e.g. aes-256-ccm) is forbidden by default, not by denylist.
const AES_TOKEN = /\baes[-_]?\d{3}[-_][a-z0-9-]+\b/gi;
const AES_ALLOWED = new Set(["aes-256-gcm", "aes-256-gcm-siv"]);
// Web Crypto algorithm-name literals that are non-AEAD or asymmetric-confidential.
const WEBCRYPTO_FORBIDDEN = /["'](AES-CBC|AES-CTR|AES-ECB|RSA-OAEP|ECDH)["']/g;
// Node asymmetric confidentiality (encryption / key agreement) calls, matched as
// calls. Signatures (sign/verify) are intentionally absent.
const NODE_ASYM =
  /\b(publicEncrypt|privateDecrypt|privateEncrypt|publicDecrypt|computeSecret|createECDH)\s*\(/g;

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
  console.error("check-crypto-policy: FAIL (closed) — no src/ directory found");
  process.exit(2);
}
const files = walk(SRC);
if (files.length === 0) {
  console.error("check-crypto-policy: FAIL (closed) — zero source files scanned under src/");
  process.exit(2);
}

const violations = [];
for (const file of files) {
  const rel = relative(ROOT, file).split(sep).join("/");
  const src = blankComments(readFileSync(file, "utf8"));
  for (const m of src.matchAll(AES_TOKEN)) {
    const tok = m[0].toLowerCase().replace(/_/g, "-");
    if (AES_ALLOWED.has(tok)) continue;
    violations.push(
      `${rel}:${lineAt(src, m.index)} uses ${m[0]} — only AES-256-GCM is allowed (ADR-0017)`,
    );
  }
  for (const m of src.matchAll(WEBCRYPTO_FORBIDDEN)) {
    violations.push(
      `${rel}:${lineAt(src, m.index)} uses Web Crypto "${m[1]}" — non-AEAD or asymmetric confidentiality, forbidden (ADR-0017)`,
    );
  }
  for (const m of src.matchAll(NODE_ASYM)) {
    violations.push(
      `${rel}:${lineAt(src, m.index)} uses ${m[1]}() — no asymmetric crypto in the at-rest/key-wrap path (ADR-0017)`,
    );
  }
}

if (violations.length > 0) {
  console.error(`\ncheck-crypto-policy: FAIL — ${violations.length} crypto-policy violation(s):`);
  for (const v of violations) console.error(`  ✖ ${v}`);
  console.error(
    "\nData at rest is AES-256-GCM wrapped by a symmetric key (ADR-0017). To change the " +
      "cipher or the wrapping, write an ADR that supersedes or amends ADR-0017, then update " +
      "this gate in the same change.",
  );
  process.exit(1);
}

console.log(`check-crypto-policy: OK — ${files.length} file(s) scanned, crypto policy (ADR-0017) holds.`);
process.exit(0);
