import { randomBytes, createHash } from "node:crypto";
import type {
  InviteToken,
  InviteTokenCodec,
} from "@/application/tenancy/invite-token";

// Infrastructure: the invite-token codec (repo ADR-0024). A 256-bit token from the
// platform CSPRNG (node:crypto randomBytes), URL-safe base64url, hashed with SHA-256;
// only the hash is ever stored or compared, so a database leak exposes no usable
// link. This is the crypto-agility seam (repo ADR-0020): swapping the algorithm lives
// here alone. Post-quantum-secure on its own — symmetric/hash primitives lose at most
// half their strength to Grover (256 -> 128 bit), with no public-key crypto in the
// path. Infrastructure, so exercised by integration tests, not unit coverage.

const TOKEN_BYTES = 32; // 256 bits

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export class NodeInviteTokenCodec implements InviteTokenCodec {
  generate(): InviteToken {
    const token = randomBytes(TOKEN_BYTES).toString("base64url");
    return { token, tokenHash: sha256Hex(token) };
  }

  hash(token: string): string {
    return sha256Hex(token);
  }
}
