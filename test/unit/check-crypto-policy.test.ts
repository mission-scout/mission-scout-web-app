import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the crypto-policy gate (ADR-0017). The gate scans src/
// under its working directory, so each case runs the REAL gate as a subprocess
// with cwd set to a fixture root holding its own src/. It must PASS AES-256-GCM
// and signature (ES256) code, FAIL AES-128, non-AEAD AES-256, and asymmetric
// encryption / key-agreement, NOT false-flag forbidden tokens inside comments,
// and FAIL CLOSED on a missing or empty tree. A no-op'd gate turns every FAIL
// case green, so the mutation gate (verify-check-discrimination) catches it.

const GATE = join(process.cwd(), "scripts", "check-crypto-policy.mjs");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "crypto-policy-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function withSrc(body: string): void {
  mkdirSync(join(root, "src", "infrastructure", "crypto"), { recursive: true });
  writeFileSync(join(root, "src", "infrastructure", "crypto", "envelope.ts"), body);
}

function run(): number {
  try {
    execFileSync("node", [GATE], { encoding: "utf8", stdio: "pipe", cwd: root });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

describe("check-crypto-policy gate (quantum-safe data at rest, ADR-0017)", () => {
  it("passes AES-256-GCM (exit 0)", () => {
    withSrc(`const c = createCipheriv("aes-256-gcm", key, iv);\n`);
    expect(run()).toBe(0);
  });

  it("does NOT block digital signatures / ES256 (exit 0)", () => {
    withSrc(
      `const s = sign("sha256", data, privateKey);\nconst ok = verify("sha256", data, pub, sig);\n`,
    );
    expect(run()).toBe(0);
  });

  it("FAILS on AES-128 (exit 1)", () => {
    withSrc(`const c = createCipheriv("aes-128-gcm", key, iv);\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on a non-AEAD AES-256 mode (exit 1)", () => {
    withSrc(`const c = createCipheriv("aes-256-cbc", key, iv);\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on RSA encryption / key wrapping (exit 1)", () => {
    withSrc(`const wrapped = publicEncrypt(kek, dek);\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on ECDH key agreement (exit 1)", () => {
    withSrc(`const ecdh = createECDH("prime256v1");\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on Web Crypto RSA-OAEP encryption (exit 1)", () => {
    withSrc(`await crypto.subtle.encrypt({ name: "RSA-OAEP" }, pub, dek);\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on Web Crypto AES-CBC, a non-AEAD mode (exit 1)", () => {
    withSrc(`await crypto.subtle.encrypt({ name: "AES-CBC", iv }, key, data);\n`);
    expect(run()).toBe(1);
  });

  it("FAILS on AES-256-CCM, a non-GCM AEAD (exit 1)", () => {
    withSrc(`const c = createCipheriv("aes-256-ccm", key, iv);\n`);
    expect(run()).toBe(1);
  });

  it("passes AES-256-GCM-SIV (exit 0)", () => {
    withSrc(`const c = createCipheriv("aes-256-gcm-siv", key, iv);\n`);
    expect(run()).toBe(0);
  });

  it("passes Web Crypto AES-GCM (exit 0)", () => {
    withSrc(`await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);\n`);
    expect(run()).toBe(0);
  });

  it("does NOT block Web Crypto ECDSA signing (exit 0)", () => {
    withSrc(`await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, data);\n`);
    expect(run()).toBe(0);
  });

  it("does NOT false-flag forbidden tokens inside comments (exit 0)", () => {
    withSrc(
      `// never use aes-128-cbc or publicEncrypt() for wrapping\n` +
        `/* aes-256-ecb is banned too */\n` +
        `const c = createCipheriv("aes-256-gcm", key, iv);\n`,
    );
    expect(run()).toBe(0);
  });

  it("FAILS CLOSED when there is no src tree (exit 2)", () => {
    expect(run()).toBe(2);
  });

  it("FAILS CLOSED on an empty src tree (exit 2)", () => {
    mkdirSync(join(root, "src"), { recursive: true });
    expect(run()).toBe(2);
  });
});
