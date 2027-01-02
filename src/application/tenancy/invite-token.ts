// Application layer: the port for the invite link's capability token (repo ADR-0024).
// The infrastructure adapter IMPLEMENTS this with node:crypto; keeping generation and
// hashing behind a port keeps the domain/service pure and testable, and makes the
// algorithm swappable under the crypto-agility posture (repo ADR-0020).
//
// The token is a 256-bit cryptographically random value; only its SHA-256 hash is
// stored, so a database leak exposes no usable link. This is post-quantum-secure on
// its own: symmetric/hash primitives lose at most half their strength to Grover
// (256 -> 128 bit, still infeasible), and there is no public-key crypto in the path.

/** A freshly minted token: the raw value for the link, and the hash to store. */
export interface InviteToken {
  /** The raw 256-bit token, URL-safe; goes only in the link, never to the database. */
  readonly token: string;
  /** The hash of `token`; the only form persisted and compared. */
  readonly tokenHash: string;
}

export interface InviteTokenCodec {
  /** Mint a new random token and its hash. */
  generate(): InviteToken;
  /** Hash a raw token for lookup, using the same algorithm as `generate`. */
  hash(token: string): string;
}
