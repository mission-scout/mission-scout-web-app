import { describe, it, expect } from "vitest";
import { ok, err, type Result } from "@/domain/result";
import { MemberManagementService } from "@/application/tenancy/member-management-service";
import type {
  Invitation,
  MemberManagementGateway,
  MemberGatewayError,
} from "@/application/tenancy/member-management-gateway";
import type {
  EmailGateway,
  EmailGatewayError,
  InvitationEmail,
} from "@/application/tenancy/email-gateway";
import type { InviteTokenCodec } from "@/application/tenancy/invite-token";

const INVITE: Invitation = {
  id: "inv-1",
  orgId: "org-1",
  email: "dana@example.org",
  role: "member",
  status: "pending",
  expiresAt: "2027-01-16T00:00:00Z",
};

// Deterministic codec: a fixed raw token, and hash(t) = `h:${t}` so generate() and
// hash() agree (generate's hash is h of its own token).
const codec: InviteTokenCodec = {
  generate: () => ({ token: "raw-token", tokenHash: "h:raw-token" }),
  hash: (token) => `h:${token}`,
};

const buildLink = (token: string) => `https://app.test/invite/${token}`;

function fakeGateway(
  overrides: Partial<MemberManagementGateway> = {},
): MemberManagementGateway {
  return {
    inviteMember: async () => ok(INVITE),
    redeemInvitation: async () => ok("org-1"),
    revokeInvitation: async () => ok({ ...INVITE, status: "revoked" }),
    listPendingInvitations: async () => ok([INVITE]),
    ...overrides,
  };
}

function fakeEmail(
  result: Result<void, EmailGatewayError> = ok(undefined),
): { gateway: EmailGateway; sent: InvitationEmail[] } {
  const sent: InvitationEmail[] = [];
  return {
    sent,
    gateway: {
      sendInvitationEmail: async (email) => {
        sent.push(email);
        return result;
      },
    },
  };
}

function makeService(
  gateway: MemberManagementGateway,
  email: EmailGateway = fakeEmail().gateway,
): MemberManagementService {
  return new MemberManagementService(gateway, email, codec, buildLink);
}

describe("MemberManagementService.invite", () => {
  it("rejects an invalid email before touching the gateway", async () => {
    let called = false;
    const gateway = fakeGateway({
      inviteMember: async () => {
        called = true;
        return ok(INVITE);
      },
    });
    const result = await makeService(gateway).invite({
      orgId: "org-1",
      orgName: "Helpers",
      email: "   ",
      role: "member",
    });
    expect(result).toEqual({ ok: false, error: "empty" });
    expect(called).toBe(false);
  });

  it("rejects an invalid role before touching the gateway", async () => {
    const result = await makeService(fakeGateway()).invite({
      orgId: "org-1",
      orgName: "Helpers",
      email: "dana@example.org",
      role: "owner",
    });
    expect(result).toEqual({ ok: false, error: "invalid-role" });
  });

  it("returns a gateway error as a value", async () => {
    const gateway = fakeGateway({
      inviteMember: async () => err<MemberGatewayError>("not-authorized"),
    });
    const result = await makeService(gateway).invite({
      orgId: "org-1",
      orgName: "Helpers",
      email: "dana@example.org",
      role: "member",
    });
    expect(result).toEqual({ ok: false, error: "not-authorized" });
  });

  it("short-circuits to already-member when the address is already in the org", async () => {
    const gateway = fakeGateway({ inviteMember: async () => ok(null) });
    const email = fakeEmail();
    const result = await makeService(gateway, email.gateway).invite({
      orgId: "org-1",
      orgName: "Helpers",
      email: "dana@example.org",
      role: "member",
    });
    expect(result).toEqual({ ok: true, value: { status: "already-member" } });
    expect(email.sent).toHaveLength(0);
  });

  it("invites, emails the normalized address, and reports the email sent", async () => {
    const email = fakeEmail(ok(undefined));
    const result = await makeService(fakeGateway(), email.gateway).invite({
      orgId: "org-1",
      orgName: "Helpers",
      email: "  Dana@Example.ORG ",
      role: "member",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        status: "invited",
        invitation: INVITE,
        inviteUrl: "https://app.test/invite/raw-token",
        emailSent: true,
      },
    });
    expect(email.sent).toEqual([
      {
        to: "dana@example.org",
        orgName: "Helpers",
        role: "member",
        inviteUrl: "https://app.test/invite/raw-token",
      },
    ]);
  });

  it("still succeeds when the email send fails (best-effort), reporting emailSent false", async () => {
    const email = fakeEmail(err("send-failed"));
    const result = await makeService(fakeGateway(), email.gateway).invite({
      orgId: "org-1",
      orgName: "Helpers",
      email: "dana@example.org",
      role: "admin",
    });
    expect(result.ok).toBe(true);
    if (result.ok && result.value.status === "invited") {
      expect(result.value.emailSent).toBe(false);
      expect(result.value.inviteUrl).toBe("https://app.test/invite/raw-token");
    } else {
      throw new Error("expected an invited outcome");
    }
  });
});

describe("MemberManagementService.redeem", () => {
  it("hashes the raw token and returns the joined org id", async () => {
    let seenHash = "";
    const gateway = fakeGateway({
      redeemInvitation: async (hash) => {
        seenHash = hash;
        return ok("org-1");
      },
    });
    const result = await makeService(gateway).redeem("raw-token");
    expect(seenHash).toBe("h:raw-token");
    expect(result).toEqual({ ok: true, value: "org-1" });
  });

  it("returns invalid-invite for a stale token", async () => {
    const gateway = fakeGateway({
      redeemInvitation: async () => err<MemberGatewayError>("invalid-invite"),
    });
    const result = await makeService(gateway).redeem("stale");
    expect(result).toEqual({ ok: false, error: "invalid-invite" });
  });
});

describe("MemberManagementService.revoke / listPending", () => {
  it("revokes through the gateway", async () => {
    const result = await makeService(fakeGateway()).revoke("inv-1");
    expect(result).toEqual({ ok: true, value: { ...INVITE, status: "revoked" } });
  });

  it("lists pending invitations through the gateway", async () => {
    const result = await makeService(fakeGateway()).listPending("org-1");
    expect(result).toEqual({ ok: true, value: [INVITE] });
  });
});
