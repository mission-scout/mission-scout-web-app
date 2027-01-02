import { describe, it, expect } from "vitest";
import {
  validateInviteEmail,
  validateRole,
  isInviteRedeemable,
  canRemoveOrDemoteAdmin,
  INVITE_EMAIL_MAX_LENGTH,
  type RedeemableInvite,
} from "@/domain/tenancy/member-management";

describe("validateInviteEmail", () => {
  it("normalizes a valid address (trimmed, lowercased)", () => {
    const result = validateInviteEmail("  Dana@Example.ORG  ");
    expect(result).toEqual({ ok: true, value: "dana@example.org" });
  });

  it("rejects an address that is empty after normalizing", () => {
    expect(validateInviteEmail("   ")).toEqual({ ok: false, error: "empty" });
  });

  it("rejects an address below the minimum length", () => {
    expect(validateInviteEmail("a@")).toEqual({ ok: false, error: "empty" });
  });

  it("rejects an address longer than the maximum", () => {
    const local = "a".repeat(INVITE_EMAIL_MAX_LENGTH);
    const result = validateInviteEmail(`${local}@example.org`);
    expect(result).toEqual({ ok: false, error: "too-long" });
  });

  it("accepts an address exactly at the maximum length", () => {
    const local = "a".repeat(INVITE_EMAIL_MAX_LENGTH - "@b.co".length);
    const email = `${local}@b.co`;
    expect(email.length).toBe(INVITE_EMAIL_MAX_LENGTH);
    expect(validateInviteEmail(email)).toEqual({ ok: true, value: email });
  });
});

describe("validateRole", () => {
  it("accepts member", () => {
    expect(validateRole("member")).toEqual({ ok: true, value: "member" });
  });

  it("accepts admin", () => {
    expect(validateRole("admin")).toEqual({ ok: true, value: "admin" });
  });

  it("rejects any other value", () => {
    expect(validateRole("owner")).toEqual({ ok: false, error: "invalid-role" });
  });

  it("rejects an empty string", () => {
    expect(validateRole("")).toEqual({ ok: false, error: "invalid-role" });
  });
});

describe("isInviteRedeemable", () => {
  const now = new Date("2027-01-02T12:00:00Z");
  const future = new Date("2027-01-10T12:00:00Z");
  const past = new Date("2027-01-01T12:00:00Z");

  it("accepts a pending, unexpired invite", () => {
    const invite: RedeemableInvite = { status: "pending", expiresAt: future };
    expect(isInviteRedeemable(invite, now)).toEqual({ ok: true, value: undefined });
  });

  it("rejects an accepted invite as not-pending", () => {
    const invite: RedeemableInvite = { status: "accepted", expiresAt: future };
    expect(isInviteRedeemable(invite, now)).toEqual({
      ok: false,
      error: "not-pending",
    });
  });

  it("rejects a revoked invite as not-pending", () => {
    const invite: RedeemableInvite = { status: "revoked", expiresAt: future };
    expect(isInviteRedeemable(invite, now)).toEqual({
      ok: false,
      error: "not-pending",
    });
  });

  it("rejects a pending invite whose expiry has passed", () => {
    const invite: RedeemableInvite = { status: "pending", expiresAt: past };
    expect(isInviteRedeemable(invite, now)).toEqual({ ok: false, error: "expired" });
  });

  it("treats an invite expiring exactly now as expired (boundary)", () => {
    const invite: RedeemableInvite = { status: "pending", expiresAt: now };
    expect(isInviteRedeemable(invite, now)).toEqual({ ok: false, error: "expired" });
  });
});

describe("canRemoveOrDemoteAdmin", () => {
  it("allows the change when other admins remain", () => {
    expect(canRemoveOrDemoteAdmin(1)).toEqual({ ok: true, value: undefined });
  });

  it("refuses the change that would leave zero admins", () => {
    expect(canRemoveOrDemoteAdmin(0)).toEqual({
      ok: false,
      error: "would-orphan-organization",
    });
  });
});
