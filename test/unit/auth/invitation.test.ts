import { describe, it, expect } from "vitest";
import {
  matchInvitation,
  normalizeEmail,
  type Invitation,
} from "@/domain/auth/invitation";

describe("normalizeEmail", () => {
  it("trims and lowercases for comparison", () => {
    expect(normalizeEmail("  Person@Example.ORG ")).toBe("person@example.org");
  });
});

describe("matchInvitation", () => {
  it("activates on a case-insensitive match to a pending invitation", () => {
    const invites: Invitation[] = [{ email: "person@example.org", status: "pending" }];
    const r = matchInvitation("PERSON@example.org", invites);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.status).toBe("pending");
  });

  it("refuses when no invitation names the address", () => {
    const invites: Invitation[] = [{ email: "someone@else.org", status: "pending" }];
    const r = matchInvitation("person@example.org", invites);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("no-matching-invite");
  });

  it("refuses when there are no invitations at all", () => {
    const r = matchInvitation("person@example.org", []);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("no-matching-invite");
  });

  it.each<Invitation["status"]>(["accepted", "revoked"])(
    "refuses an invitation that exists but is %s, not pending",
    (status) => {
      const invites: Invitation[] = [{ email: "person@example.org", status }];
      const r = matchInvitation("person@example.org", invites);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("invite-not-pending");
    },
  );

  it("redeems the pending invitation when several exist for the address", () => {
    const invites: Invitation[] = [
      { email: "person@example.org", status: "revoked" },
      { email: "person@example.org", status: "pending" },
    ];
    const r = matchInvitation("person@example.org", invites);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.status).toBe("pending");
  });
});
