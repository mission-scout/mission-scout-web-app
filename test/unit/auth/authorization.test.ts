import { describe, it, expect } from "vitest";
import {
  authorize,
  isMembershipManagement,
  MEMBERSHIP_MANAGEMENT_CAPABILITIES,
} from "@/domain/auth/authorization";

describe("isMembershipManagement", () => {
  it.each(MEMBERSHIP_MANAGEMENT_CAPABILITIES)(
    "is true for the admin-only capability %s",
    (cap) => {
      expect(isMembershipManagement(cap)).toBe(true);
    },
  );

  it.each(["view-leads", "run-scan", "edit-rules", ""])(
    "is false for the general capability %s",
    (cap) => {
      expect(isMembershipManagement(cap)).toBe(false);
    },
  );
});

describe("authorize", () => {
  it.each(MEMBERSHIP_MANAGEMENT_CAPABILITIES)(
    "denies a member the membership-management capability %s",
    (cap) => {
      const r = authorize("member", cap);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("forbidden");
    },
  );

  it.each(MEMBERSHIP_MANAGEMENT_CAPABILITIES)(
    "allows an admin the membership-management capability %s",
    (cap) => {
      const r = authorize("admin", cap);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.value).toBe("allowed");
    },
  );

  it("allows a member every non-membership capability", () => {
    const r = authorize("member", "view-leads");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe("allowed");
  });

  it("allows an admin every non-membership capability too", () => {
    const r = authorize("admin", "run-scan");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toBe("allowed");
  });
});
