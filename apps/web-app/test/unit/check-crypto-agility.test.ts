import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Discrimination test for the crypto-agility gate (ADR-0020). The gate scans src/
// under its working directory, so each case runs the REAL gate as a subprocess
// with cwd set to a fixture root holding its own src/. It must PASS a cipher file
// that tags algId and keyId, PASS a file that constructs no cipher, FAIL a cipher
// file missing either tag, NOT count a commented cipher, and FAIL CLOSED on a
// missing or empty tree. A no-op'd gate turns every FAIL case green, so the
// mutation gate catches it.

const GATE = join(process.cwd(), "scripts", "check-crypto-agility.mjs");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "crypto-agility-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function withSrc(body: string, name = "envelope.ts"): void {
  mkdirSync(join(root, "src", "infrastructure", "crypto"), { recursive: true });
  writeFileSync(join(root, "src", "infrastructure", "crypto", name), body);
}

function run(): number {
  try {
    execFileSync("node", [GATE], { encoding: "utf8", stdio: "pipe", cwd: root });
    return 0;
  } catch (e) {
    return (e as { status?: number }).status ?? 1;
  }
}

describe("check-crypto-agility gate (tag every ciphertext, ADR-0020)", () => {
  it("passes a cipher file that tags algId and keyId (exit 0)", () => {
    withSrc(
      `const algId = "AES_256_GCM_V1";\nconst keyId = currentKeyId();\n` +
        `const c = createCipheriv("aes-256-gcm", key, iv);\n`,
    );
    expect(run()).toBe(0);
  });

  it("passes a file that constructs no cipher (exit 0)", () => {
    withSrc(`export function formatName(n: string) { return n.trim(); }\n`);
    expect(run()).toBe(0);
  });

  it("FAILS a cipher file missing the key id (exit 1)", () => {
    withSrc(`const algId = "AES_256_GCM_V1";\nconst c = createCipheriv("aes-256-gcm", key, iv);\n`);
    expect(run()).toBe(1);
  });

  it("FAILS a cipher file missing the algorithm id (exit 1)", () => {
    withSrc(`const keyId = currentKeyId();\nconst c = createCipheriv("aes-256-gcm", key, iv);\n`);
    expect(run()).toBe(1);
  });

  it("FAILS a Web Crypto encrypt file missing the tags (exit 1)", () => {
    withSrc(`await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);\n`);
    expect(run()).toBe(1);
  });

  it("passes a Web Crypto encrypt file that tags algId and keyId (exit 0)", () => {
    withSrc(
      `const algId = "AES_GCM_V1";\nconst keyId = currentKeyId();\n` +
        `await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data);\n`,
    );
    expect(run()).toBe(0);
  });

  it("does NOT count a cipher that lives only in a comment (exit 0)", () => {
    withSrc(`// example: createCipheriv("aes-256-gcm", key, iv) needs algId + keyId\n` + `export const x = 1;\n`);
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
