// Proof that tenant isolation is enforced by the database, not by application code
// (repo ADR-0013; requirements ADR-0009/0024). Runs the real migration against a
// throwaway Postgres and acts as different users by setting the request JWT claim
// and the database role per transaction, exactly as Supabase evaluates RLS.
import { describe, it, expect, beforeAll, afterAll, inject } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

const dbUrl = inject("tenancyDbUrl");

const USER_A = randomUUID();
const USER_B = randomUUID();
const USER_M = randomUUID(); // a plain member of organization A (the role gate)
let orgA: string;
let orgB: string;
let db: Client;

/** Run `work` in a rolled-back transaction, acting as a given role + JWT subject. */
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
  // Seed as the privileged role (bypasses RLS), standing in for the service role.
  await db.query("insert into auth.users (id) values ($1),($2),($3)", [
    USER_A,
    USER_B,
    USER_M,
  ]);
  orgA = (
    await db.query("insert into organizations (name) values ('Org A') returning id")
  ).rows[0].id;
  orgB = (
    await db.query("insert into organizations (name) values ('Org B') returning id")
  ).rows[0].id;
  // USER_A administers A, USER_B administers B, USER_M is a plain member of A.
  await db.query(
    "insert into memberships (org_id, user_id, role) values ($1,$2,'admin'),($3,$4,'admin'),($5,$6,'member')",
    [orgA, USER_A, orgB, USER_B, orgA, USER_M],
  );
});

afterAll(async () => {
  await db?.end();
});

describe("tenant data isolation (row-level security)", () => {
  it("a member sees only their own organization", async () => {
    const rows = await actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
      c.query("select id from organizations").then((r) => r.rows),
    );
    expect(rows.map((r) => r.id)).toEqual([orgA]);
  });

  it("a member cannot read another organization by its id", async () => {
    const rows = await actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
      c
        .query("select id from organizations where id = $1", [orgB])
        .then((r) => r.rows),
    );
    expect(rows).toEqual([]);
  });

  it("a member sees only their own organization's roster", async () => {
    const orgIds = await actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
      c
        .query("select distinct org_id from memberships")
        .then((r) => r.rows.map((x) => x.org_id)),
    );
    expect(orgIds).toEqual([orgA]);
  });

  it("a member cannot rename another organization (write blocked, 0 rows)", async () => {
    const result = await actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
      c.query("update organizations set name = 'hijacked' where id = $1", [orgB]),
    );
    expect(result.rowCount).toBe(0);
    const check = await db.query(
      "select name from organizations where id = $1",
      [orgB],
    );
    expect(check.rows[0].name).toBe("Org B");
  });

  it("a member cannot insert a membership into another organization", async () => {
    await expect(
      actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
        c.query(
          "insert into memberships (org_id, user_id, role) values ($1,$2,'member')",
          [orgB, USER_A],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("create_organization makes a new organization with the caller as its admin", async () => {
    const result = await actingAs(
      { userId: USER_A, role: "authenticated" },
      async (c) => {
        await c.query("select create_organization('Org C')");
        const orgs = (
          await c.query("select name from organizations order by name")
        ).rows;
        const roles = (
          await c.query(
            "select role from memberships m join organizations o on o.id = m.org_id where o.name = 'Org C'",
          )
        ).rows;
        return { orgs, roles };
      },
    );
    expect(result.orgs.map((r) => r.name)).toEqual(["Org A", "Org C"]);
    expect(result.roles.map((r) => r.role)).toEqual(["admin"]);
  });

  it("create_organization persists the profile facts it is given (UC29 rich flow)", async () => {
    const row = await actingAs(
      { userId: USER_A, role: "authenticated" },
      async (c) => {
        await c.query(
          "select create_organization($1,$2,$3,$4,$5)",
          ["Org P", "https://p.org", "501(c)(3)", "US", "Texas"],
        );
        return (
          await c.query(
            "select website, legal_entity, country, region from organizations where name = 'Org P'",
          )
        ).rows[0];
      },
    );
    expect(row).toEqual({
      website: "https://p.org",
      legal_entity: "501(c)(3)",
      country: "US",
      region: "Texas",
    });
  });

  it("the database rejects a country that is not a two-letter code (the backstop CHECK)", async () => {
    await expect(
      actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
        c.query("select create_organization($1,$2,$3,$4,$5)", [
          "Bad Country Org",
          null,
          null,
          "usa",
          null,
        ]),
      ),
    ).rejects.toThrow(/check constraint|violates/i);
  });

  it("a signed-out (anon) caller cannot create an organization", async () => {
    // create_organization is granted to `authenticated` only and also raises when
    // auth.uid() is null, so an anonymous caller is refused and no org is inserted.
    // This is the database gate the Supabase adapter maps to "not-authenticated".
    await expect(
      actingAs({ userId: null, role: "anon" }, (c) =>
        c.query("select create_organization('Sneaky Org')"),
      ),
    ).rejects.toThrow(/permission denied|not authenticated/i);
    const check = await db.query(
      "select count(*)::int as n from organizations where name = 'Sneaky Org'",
    );
    expect(check.rows[0].n).toBe(0);
  });

  // --- The member/admin write gate: is_org_admin, not merely is_org_member ------
  // These discriminate the role dimension: every write policy uses is_org_admin, so
  // a plain member of an organization is denied, while an admin of it is allowed.
  // Swapping is_org_admin for is_org_member in any write policy turns one of these
  // red (a real privilege-escalation regression).

  it("a plain member cannot rename their own organization (admin-only)", async () => {
    const result = await actingAs({ userId: USER_M, role: "authenticated" }, (c) =>
      c.query("update organizations set name = 'renamed' where id = $1", [orgA]),
    );
    expect(result.rowCount).toBe(0);
  });

  it("an admin can rename their own organization (the gate is role-based)", async () => {
    const result = await actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
      c.query("update organizations set name = 'Org A renamed' where id = $1", [orgA]),
    );
    expect(result.rowCount).toBe(1);
  });

  it("a plain member cannot add a member to their own organization", async () => {
    await expect(
      actingAs({ userId: USER_M, role: "authenticated" }, (c) =>
        c.query(
          "insert into memberships (org_id, user_id, role) values ($1,$2,'member')",
          [orgA, USER_B],
        ),
      ),
    ).rejects.toThrow(/row-level security/i);
  });

  it("a plain member cannot escalate their own role", async () => {
    const result = await actingAs({ userId: USER_M, role: "authenticated" }, (c) =>
      c.query(
        "update memberships set role = 'admin' where org_id = $1 and user_id = $2",
        [orgA, USER_M],
      ),
    );
    expect(result.rowCount).toBe(0);
  });

  it("a plain member cannot remove a member from their organization", async () => {
    const result = await actingAs({ userId: USER_M, role: "authenticated" }, (c) =>
      c.query("delete from memberships where org_id = $1 and user_id = $2", [
        orgA,
        USER_A,
      ]),
    );
    expect(result.rowCount).toBe(0);
  });

  it("a signed-out (anon) caller sees no organizations", async () => {
    const rows = await actingAs({ userId: null, role: "anon" }, (c) =>
      c.query("select id from organizations").then((r) => r.rows),
    );
    expect(rows).toEqual([]);
  });

  // --- The active-org membership reader (SupabaseTenancyGateway.membershipsForCurrentUser)
  // The adapter runs `select org_id, role from memberships where user_id = auth.uid()` as
  // the signed-in caller. These prove the query the route guard depends on: it returns the
  // caller's OWN membership(s) with the correct role, never a co-member's row, and nothing
  // for a user who belongs to no organization (which resolveActiveOrg turns into
  // "not-a-member", the route's 403).

  it("the reader returns only the caller's own membership, with its role (not co-members)", async () => {
    // USER_A and USER_M are both in orgA, so RLS makes the whole orgA roster visible to
    // USER_A. The user_id filter is what narrows it to the caller's own row.
    const rows = await actingAs({ userId: USER_A, role: "authenticated" }, (c) =>
      c
        .query("select org_id, role from memberships where user_id = $1", [USER_A])
        .then((r) => r.rows),
    );
    expect(rows).toEqual([{ org_id: orgA, role: "admin" }]);
  });

  it("the reader reports a plain member's role as 'member'", async () => {
    const rows = await actingAs({ userId: USER_M, role: "authenticated" }, (c) =>
      c
        .query("select org_id, role from memberships where user_id = $1", [USER_M])
        .then((r) => r.rows),
    );
    expect(rows).toEqual([{ org_id: orgA, role: "member" }]);
  });

  it("the reader returns no membership for a signed-in user who belongs to no organization", async () => {
    const stranger = randomUUID();
    const rows = await actingAs({ userId: stranger, role: "authenticated" }, (c) =>
      c
        .query("select org_id, role from memberships where user_id = $1", [stranger])
        .then((r) => r.rows),
    );
    expect(rows).toEqual([]);
  });
});
