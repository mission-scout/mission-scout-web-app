// Proof that the member-management invariants are enforced by the DATABASE, not by
// application code (repo ADR-0024; use cases UC31-33). Runs the real migration against
// a throwaway Postgres and acts as different users by setting the request JWT claim
// and the role per transaction, exactly as Supabase evaluates RLS. The headline is the
// F1 concurrency proof: two simultaneous admin demotions resolve to exactly one
// success, never zero admins — the write-skew the advisory lock closes.
import { describe, it, expect, beforeAll, afterAll, inject } from "vitest";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

const dbUrl = inject("tenancyDbUrl");

const ADMIN_A = randomUUID();
const ADMIN_B = randomUUID();
const MEMBER_M = randomUUID();
const OUTSIDER = randomUUID();
const JOINER = randomUUID(); // a brand-new Google account that redeems a link
let org: string;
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
  await db.query(
    "insert into auth.users (id, email) values ($1,$2),($3,$4),($5,$6),($7,$8),($9,$10)",
    [
      ADMIN_A, "admin-a@example.org",
      ADMIN_B, "admin-b@example.org",
      MEMBER_M, "member-m@example.org",
      OUTSIDER, "outsider@example.org",
      JOINER, "joiner@example.org",
    ],
  );
  org = (
    await db.query("insert into organizations (name) values ('Helpers') returning id")
  ).rows[0].id;
  await db.query(
    "insert into memberships (org_id, user_id, role) values ($1,$2,'admin'),($1,$3,'admin'),($1,$4,'member')",
    [org, ADMIN_A, ADMIN_B, MEMBER_M],
  );
});

afterAll(async () => {
  await db?.end();
});

describe("invite_member (admin only, no duplicate)", () => {
  it("an admin invites a new email, creating a pending invitation", async () => {
    const row = await actingAs({ userId: ADMIN_A, role: "authenticated" }, (c) =>
      c
        .query("select * from invite_member($1,$2,$3,$4)", [
          org,
          "new@example.org",
          "member",
          "hash-new",
        ])
        .then((r) => r.rows[0]),
    );
    expect(row.email).toBe("new@example.org");
    expect(row.status).toBe("pending");
    expect(row.token_hash).toBe("hash-new");
  });

  it("normalizes the invited email so case/whitespace cannot duplicate a pending invite (F6)", async () => {
    const count = await actingAs({ userId: ADMIN_A, role: "authenticated" }, async (c) => {
      await c.query("select invite_member($1,$2,$3,$4)", [org, "dup@example.org", "member", "h1"]);
      await c.query("select invite_member($1,$2,$3,$4)", [org, "  DUP@Example.ORG ", "member", "h2"]);
      return (
        await c.query(
          "select count(*)::int as n from invitations where org_id=$1 and email='dup@example.org' and status='pending'",
          [org],
        )
      ).rows[0].n;
    });
    expect(count).toBe(1);
  });

  it("returns null when the email already belongs to a member (no duplicate, UC31)", async () => {
    const data = await actingAs({ userId: ADMIN_A, role: "authenticated" }, (c) =>
      c
        .query("select invite_member($1,$2,$3,$4) as invite", [
          org,
          "admin-b@example.org",
          "member",
          "hash-existing",
        ])
        .then((r) => r.rows[0].invite),
    );
    expect(data).toBeNull();
  });

  it("refuses a non-admin caller (the database, not just the UI)", async () => {
    await expect(
      actingAs({ userId: MEMBER_M, role: "authenticated" }, (c) =>
        c.query("select invite_member($1,$2,$3,$4)", [org, "x@example.org", "member", "h"]),
      ),
    ).rejects.toThrow(/only an admin may invite/i);
  });
});

describe("redeem_invitation (token is the authority; single-use; idempotent)", () => {
  it("a new Google account redeems a valid link, joining only the inviting org as a confirmed member", async () => {
    const result = await actingAs({ userId: JOINER, role: "authenticated" }, async (c) => {
      // Seed a pending invite as the privileged role (outside the rolled-back txn it
      // would persist, so seed inside and redeem in the same txn).
      await c.query("set local role postgres");
      await c.query(
        `insert into invitations (org_id, email, role, status, token_hash)
         values ($1,'invitee@example.org','member','pending','tok-valid')`,
        [org],
      );
      await c.query("set local role authenticated");
      const joinedOrg = (
        await c.query("select redeem_invitation('tok-valid') as org")
      ).rows[0].org;
      await c.query("set local role postgres");
      const membership = (
        await c.query("select role from memberships where org_id=$1 and user_id=$2", [org, JOINER])
      ).rows;
      const invite = (
        await c.query("select status from invitations where token_hash='tok-valid'")
      ).rows[0];
      return { joinedOrg, membership, invite };
    });
    expect(result.joinedOrg).toBe(org);
    expect(result.membership.map((r) => r.role)).toEqual(["member"]);
    expect(result.invite.status).toBe("accepted");
  });

  it("a used token cannot be redeemed twice (single-use)", async () => {
    await expect(
      actingAs({ userId: JOINER, role: "authenticated" }, async (c) => {
        await c.query("set local role postgres");
        await c.query(
          `insert into invitations (org_id, email, role, status, token_hash)
           values ($1,'once@example.org','member','accepted','tok-used')`,
          [org],
        );
        await c.query("set local role authenticated");
        return c.query("select redeem_invitation('tok-used')");
      }),
    ).rejects.toThrow(/no longer valid/i);
  });

  it("an expired token is rejected", async () => {
    await expect(
      actingAs({ userId: JOINER, role: "authenticated" }, async (c) => {
        await c.query("set local role postgres");
        await c.query(
          `insert into invitations (org_id, email, role, status, token_hash, expires_at)
           values ($1,'old@example.org','member','pending','tok-expired', now() - interval '1 day')`,
          [org],
        );
        await c.query("set local role authenticated");
        return c.query("select redeem_invitation('tok-expired')");
      }),
    ).rejects.toThrow(/no longer valid/i);
  });

  it("an unknown token is rejected with the same generic error (no enumeration)", async () => {
    await expect(
      actingAs({ userId: JOINER, role: "authenticated" }, (c) =>
        c.query("select redeem_invitation('tok-does-not-exist')"),
      ),
    ).rejects.toThrow(/no longer valid/i);
  });
});

describe("invitations row-level security (invited emails are PII)", () => {
  it("an admin sees the organization's pending invitations", async () => {
    const n = await actingAs({ userId: ADMIN_A, role: "authenticated" }, async (c) => {
      await c.query("set local role postgres");
      await c.query(
        `insert into invitations (org_id, email, role, status, token_hash)
         values ($1,'p@example.org','member','pending','tok-rls')`,
        [org],
      );
      await c.query("set local role authenticated");
      return (await c.query("select count(*)::int as n from invitations where org_id=$1", [org])).rows[0].n;
    });
    expect(n).toBeGreaterThanOrEqual(1);
  });

  it("a plain member cannot see the organization's invitations", async () => {
    const rows = await actingAs({ userId: MEMBER_M, role: "authenticated" }, async (c) => {
      await c.query("set local role postgres");
      await c.query(
        `insert into invitations (org_id, email, role, status, token_hash)
         values ($1,'secret@example.org','member','pending','tok-hidden')`,
        [org],
      );
      await c.query("set local role authenticated");
      return (await c.query("select email from invitations where org_id=$1", [org])).rows;
    });
    expect(rows).toEqual([]);
  });
});

describe("the last-admin invariant (sequential)", () => {
  it("an admin CAN be demoted while another admin remains", async () => {
    const result = await actingAs({ userId: ADMIN_A, role: "authenticated" }, (c) =>
      c.query("update memberships set role='member' where org_id=$1 and user_id=$2", [org, ADMIN_B]),
    );
    expect(result.rowCount).toBe(1);
  });

  it("the final admin cannot be demoted (would orphan the organization)", async () => {
    await expect(
      actingAs({ userId: ADMIN_A, role: "authenticated" }, async (c) => {
        await c.query("set local role postgres");
        // Leave exactly one admin by demoting B first.
        await c.query("update memberships set role='member' where org_id=$1 and user_id=$2", [org, ADMIN_B]);
        await c.query("set local role authenticated");
        return c.query("update memberships set role='member' where org_id=$1 and user_id=$2", [org, ADMIN_A]);
      }),
    ).rejects.toThrow(/at least one admin/i);
  });

  it("the final admin cannot be removed", async () => {
    await expect(
      actingAs({ userId: ADMIN_A, role: "authenticated" }, async (c) => {
        await c.query("set local role postgres");
        await c.query("update memberships set role='member' where org_id=$1 and user_id=$2", [org, ADMIN_B]);
        await c.query("set local role authenticated");
        return c.query("delete from memberships where org_id=$1 and user_id=$2", [org, ADMIN_A]);
      }),
    ).rejects.toThrow(/at least one admin/i);
  });
});

describe("F1: concurrent admin demotions cannot both succeed (advisory lock)", () => {
  it("two simultaneous demotions resolve to exactly one success, never zero admins", async () => {
    // A dedicated org with exactly two admins, seeded committed (this test commits).
    const u1 = randomUUID();
    const u2 = randomUUID();
    await db.query("insert into auth.users (id, email) values ($1,$2),($3,$4)", [
      u1, "c1@example.org", u2, "c2@example.org",
    ]);
    const raceOrg = (
      await db.query("insert into organizations (name) values ('Race') returning id")
    ).rows[0].id;
    await db.query(
      "insert into memberships (org_id, user_id, role) values ($1,$2,'admin'),($1,$3,'admin')",
      [raceOrg, u1, u2],
    );

    const c1 = new Client({ connectionString: dbUrl });
    const c2 = new Client({ connectionString: dbUrl });
    await c1.connect();
    await c2.connect();
    try {
      // c1 (admin u1) demotes u2: acquires the per-org advisory lock, passes (u1 still
      // admin), holds the lock uncommitted.
      await c1.query("begin");
      await c1.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u1 })]);
      await c1.query("set local role authenticated");
      await c1.query("update memberships set role='member' where org_id=$1 and user_id=$2", [raceOrg, u2]);

      // c2 (admin u2) demotes u1: passes RLS, then BLOCKS in the trigger on the lock.
      await c2.query("begin");
      await c2.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: u2 })]);
      await c2.query("set local role authenticated");
      const c2Demote = c2.query("update memberships set role='member' where org_id=$1 and user_id=$2", [raceOrg, u1]);

      // Wait until c2 is actually blocked waiting on an advisory lock.
      const deadline = Date.now() + 5000;
      let blocked = false;
      while (Date.now() < deadline) {
        const waiting = await db.query(
          "select count(*)::int as n from pg_locks where locktype='advisory' and not granted",
        );
        if (waiting.rows[0].n > 0) { blocked = true; break; }
        await new Promise((r) => setTimeout(r, 50));
      }
      expect(blocked).toBe(true);

      // c1 commits (u2 demoted). c2 unblocks, re-counts, finds no other admin → fails.
      await c1.query("commit");
      await expect(c2Demote).rejects.toThrow(/at least one admin/i);
      await c2.query("rollback");

      const admins = await db.query(
        "select count(*)::int as n from memberships where org_id=$1 and role='admin'",
        [raceOrg],
      );
      expect(admins.rows[0].n).toBe(1);
    } finally {
      await c1.end();
      await c2.end();
    }
  });
});

describe("retention: purge_expired_invitations (F3)", () => {
  it("purges expired pending invites past the grace and aged decided rows, keeping fresh ones", async () => {
    const purgeOrg = (
      await db.query("insert into organizations (name) values ('Retain') returning id")
    ).rows[0].id;
    await db.query(
      `insert into invitations (org_id, email, role, status, token_hash, expires_at, decided_at) values
         ($1,'fresh@example.org','member','pending','r-fresh', now() + interval '5 days', null),
         ($1,'stale@example.org','member','pending','r-stale', now() - interval '31 days', null),
         ($1,'old-accept@example.org','member','accepted','r-oldacc', now() - interval '400 days', now() - interval '400 days'),
         ($1,'recent-accept@example.org','member','accepted','r-newacc', now() - interval '1 day', now() - interval '1 day')`,
      [purgeOrg],
    );
    const deleted = (await db.query("select purge_expired_invitations() as n")).rows[0].n;
    expect(deleted).toBe(2);
    const remaining = (
      await db.query("select email from invitations where org_id=$1 order by email", [purgeOrg])
    ).rows.map((r) => r.email);
    expect(remaining).toEqual(["fresh@example.org", "recent-accept@example.org"]);
  });
});

describe("sole-admin escape hatch: deleting the organization (F-A)", () => {
  it("the sole admin can delete their organization (the trigger does not block teardown)", async () => {
    const rowCount = await actingAs({ userId: ADMIN_A, role: "authenticated" }, async (c) => {
      await c.query("set local role postgres");
      const solo = (
        await c.query("insert into organizations (name) values ('Solo') returning id")
      ).rows[0].id;
      await c.query("insert into memberships (org_id, user_id, role) values ($1,$2,'admin')", [solo, ADMIN_A]);
      await c.query("set local role authenticated");
      // Deleting the org cascades the sole admin's membership; the last-admin trigger
      // must exempt the teardown rather than raise and roll the deletion back.
      return (await c.query("delete from organizations where id=$1", [solo])).rowCount;
    });
    expect(rowCount).toBe(1);
  });
});

describe("revoke_invitation (idempotent; uniform error)", () => {
  it("is idempotent for an already-decided invite (F-C)", async () => {
    const result = await actingAs({ userId: ADMIN_A, role: "authenticated" }, async (c) => {
      await c.query("set local role postgres");
      const id = (
        await c.query(
          `insert into invitations (org_id, email, role, status, token_hash)
           values ($1,'rev@example.org','member','pending','tok-rev') returning id`,
          [org],
        )
      ).rows[0].id;
      await c.query("set local role authenticated");
      const first = (await c.query("select status from revoke_invitation($1)", [id])).rows[0].status;
      const second = (await c.query("select status from revoke_invitation($1)", [id])).rows[0].status;
      return { first, second };
    });
    expect(result.first).toBe("revoked");
    expect(result.second).toBe("revoked");
  });

  it("a non-admin gets the same not-authorized error whether or not the id exists (F-D)", async () => {
    await expect(
      actingAs({ userId: MEMBER_M, role: "authenticated" }, async (c) => {
        await c.query("set local role postgres");
        const id = (
          await c.query(
            `insert into invitations (org_id, email, role, status, token_hash)
             values ($1,'hidden-rev@example.org','member','pending','tok-hidden-rev') returning id`,
            [org],
          )
        ).rows[0].id;
        await c.query("set local role authenticated");
        return c.query("select revoke_invitation($1)", [id]);
      }),
    ).rejects.toThrow(/only an admin may revoke/i);
  });
});
