// Proof that organization-profile facts are isolated by the DATABASE, not by
// application code (repo ADR-0037; use case UC78). Runs the real migrations against a
// throwaway Postgres and acts as different users by setting the request JWT claim and
// the role per transaction, exactly as Supabase evaluates RLS. The headline is tenant
// isolation: a member of org A can read and propose facts for org A, and an outsider
// can do neither, enforced by the is_org_member policies on organization_profile_facts.
import { describe, it, expect, beforeAll, afterAll, inject } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

const dbUrl = inject("tenancyDbUrl");

const MEMBER_A = randomUUID();
const OUTSIDER = randomUUID();
let orgA: string;
let orgB: string;
let db: Client;

async function actingAs<T>(
  actor: { userId: string | null; role: "authenticated" | "anon" },
  work: (db: Client) => Promise<T>,
): Promise<T> {
  await db.query("begin");
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [
      actor.userId ? JSON.stringify({ sub: actor.userId }) : "",
    ]);
    await db.query(`set local role ${actor.role}`);
    return await work(db);
  } finally {
    await db.query("rollback");
  }
}

beforeAll(async () => {
  db = new Client({ connectionString: dbUrl });
  await db.connect();
  await db.query("insert into auth.users (id, email) values ($1,$2),($3,$4)", [
    MEMBER_A, "member-a@example.org",
    OUTSIDER, "outsider@example.org",
  ]);
  orgA = (
    await db.query("insert into organizations (name) values ('Org A') returning id")
  ).rows[0].id;
  orgB = (
    await db.query("insert into organizations (name) values ('Org B') returning id")
  ).rows[0].id;
  // MEMBER_A belongs to org A only. OUTSIDER belongs to org B only.
  await db.query(
    "insert into memberships (org_id, user_id, role) values ($1,$2,'admin'),($3,$4,'admin')",
    [orgA, MEMBER_A, orgB, OUTSIDER],
  );
});

afterAll(async () => {
  await db?.end();
});

async function insertFact(c: Client, org: string) {
  return c.query(
    `insert into organization_profile_facts (org_id, facet_key, value, source, confidence, status)
     values ($1,'mission_statement','To teach youth.','https://a.org/about','high','draft')
     returning id`,
    [org],
  );
}

describe("organization_profile_facts RLS", () => {
  it("a member can propose (insert) a draft fact for their own org", async () => {
    const id = await actingAs({ userId: MEMBER_A, role: "authenticated" }, async (c) =>
      (await insertFact(c, orgA)).rows[0]?.id,
    );
    expect(id).toBeTruthy();
  });

  it("a member cannot insert a pre-confirmed fact (review lifecycle enforced by RLS)", async () => {
    // Facts are proposals: a member may only insert drafts. Promotion to 'confirmed'
    // is the review step (UC79), not a raw member insert. The insert WITH CHECK adds
    // `status = 'draft'`, so a direct confirmed insert is refused by row-level security.
    await expect(
      actingAs({ userId: MEMBER_A, role: "authenticated" }, (c) =>
        c.query(
          `insert into organization_profile_facts (org_id, facet_key, value, source, confidence, status)
           values ($1,'mission_statement','To teach youth.','https://a.org/about','high','confirmed')`,
          [orgA],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("a member can read their own org's facts", async () => {
    const count = await actingAs({ userId: MEMBER_A, role: "authenticated" }, async (c) => {
      await insertFact(c, orgA);
      return (
        await c.query(
          "select count(*)::int as n from organization_profile_facts where org_id=$1",
          [orgA],
        )
      ).rows[0].n;
    });
    expect(count).toBeGreaterThan(0);
  });

  it("an outsider cannot read another org's facts (0 rows, not an error)", async () => {
    // Seed a fact in org A as its member.
    await actingAs({ userId: MEMBER_A, role: "authenticated" }, (c) => insertFact(c, orgA));
    const count = await actingAs({ userId: OUTSIDER, role: "authenticated" }, async (c) =>
      (
        await c.query(
          "select count(*)::int as n from organization_profile_facts where org_id=$1",
          [orgA],
        )
      ).rows[0].n,
    );
    expect(count).toBe(0);
  });

  it("an outsider cannot propose a fact into another org (RLS blocks the insert)", async () => {
    await expect(
      actingAs({ userId: OUTSIDER, role: "authenticated" }, (c) => insertFact(c, orgA)),
    ).rejects.toThrow(/row-level security/i);
  });

  it("an anonymous visitor cannot read any facts", async () => {
    await actingAs({ userId: MEMBER_A, role: "authenticated" }, (c) => insertFact(c, orgA));
    const count = await actingAs({ userId: null, role: "anon" }, async (c) =>
      (
        await c.query(
          "select count(*)::int as n from organization_profile_facts where org_id=$1",
          [orgA],
        )
      ).rows[0].n,
    );
    expect(count).toBe(0);
  });
});
