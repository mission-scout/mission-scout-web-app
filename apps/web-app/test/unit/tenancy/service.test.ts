import { describe, it, expect } from "vitest";
import { isOk, isErr, ok, err, type Result } from "@/domain/result";
import { OrganizationService } from "@/application/tenancy/service";
import type {
  Organization,
  TenancyGateway,
  TenancyGatewayError,
} from "@/application/tenancy/gateway";
import type { OrganizationProfile } from "@/domain/tenancy/organization";
import type { Membership } from "@/domain/tenancy/membership";

class FakeTenancyGateway implements TenancyGateway {
  public lastProfile: OrganizationProfile | null = null;
  public calls = 0;
  constructor(
    private readonly result: Result<Organization, TenancyGatewayError>,
    private readonly memberships: Result<
      readonly Membership[],
      TenancyGatewayError
    > = ok([]),
  ) {}
  async createOrganization(
    profile: OrganizationProfile,
  ): Promise<Result<Organization, TenancyGatewayError>> {
    this.calls += 1;
    this.lastProfile = profile;
    return this.result;
  }
  async membershipsForCurrentUser(): Promise<
    Result<readonly Membership[], TenancyGatewayError>
  > {
    return this.memberships;
  }
}

const anOrg: Organization = {
  id: "org-1",
  name: "Helping Hands",
  website: null,
  legalEntity: null,
  country: null,
  region: null,
};

describe("OrganizationService.createOrganization", () => {
  it("validates, then creates via the gateway, returning the organization", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    const result = await new OrganizationService(gateway).createOrganization({
      name: "Helping Hands",
    });
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toEqual(anOrg);
    expect(gateway.calls).toBe(1);
  });

  it("passes the trimmed, normalized name to the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    await new OrganizationService(gateway).createOrganization({
      name: "  Helping Hands  ",
    });
    expect(gateway.lastProfile?.name).toBe("Helping Hands");
  });

  it("passes the validated, normalized profile facts to the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    await new OrganizationService(gateway).createOrganization({
      name: "Helping Hands",
      website: "  https://helpinghands.org  ",
      legalEntity: "  501(c)(3)  ",
      country: "  us  ",
      region: "  California  ",
    });
    expect(gateway.lastProfile).toEqual({
      name: "Helping Hands",
      website: "https://helpinghands.org",
      legalEntity: "501(c)(3)",
      country: "US",
      region: "California",
    });
  });

  it("normalizes blank profile facts to null before the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    await new OrganizationService(gateway).createOrganization({
      name: "Helping Hands",
      website: "   ",
      legalEntity: "",
      country: "  ",
      region: "",
    });
    expect(gateway.lastProfile).toEqual({
      name: "Helping Hands",
      website: null,
      legalEntity: null,
      country: null,
      region: null,
    });
  });

  it("refuses an empty name without calling the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    const result = await new OrganizationService(gateway).createOrganization({
      name: "   ",
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("empty");
    expect(gateway.calls).toBe(0);
  });

  it("refuses an over-long name without calling the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    const result = await new OrganizationService(gateway).createOrganization({
      name: "a".repeat(101),
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("too-long");
    expect(gateway.calls).toBe(0);
  });

  it("refuses a malformed profile field without calling the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    const result = await new OrganizationService(gateway).createOrganization({
      name: "Helping Hands",
      website: "javascript:alert(1)",
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("website-invalid");
    expect(gateway.calls).toBe(0);
  });

  it("propagates a gateway failure as a value", async () => {
    const gateway = new FakeTenancyGateway(err("create-failed"));
    const result = await new OrganizationService(gateway).createOrganization({
      name: "Helping Hands",
    });
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });
});

describe("OrganizationService.activeOrg", () => {
  it("returns the caller's membership for an org they belong to", async () => {
    const gateway = new FakeTenancyGateway(
      ok(anOrg),
      ok([
        { orgId: "org-1", role: "admin" },
        { orgId: "org-2", role: "member" },
      ]),
    );
    const result = await new OrganizationService(gateway).activeOrg("org-2");
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toEqual({ orgId: "org-2", role: "member" });
  });

  it("refuses an org the caller is not a member of", async () => {
    const gateway = new FakeTenancyGateway(
      ok(anOrg),
      ok([{ orgId: "org-1", role: "admin" }]),
    );
    const result = await new OrganizationService(gateway).activeOrg("org-unknown");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("not-a-member");
  });

  it("refuses when no user is signed in", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg), err("not-authenticated"));
    const result = await new OrganizationService(gateway).activeOrg("org-1");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("not-authenticated");
  });

  it("propagates a read failure as a value", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg), err("read-failed"));
    const result = await new OrganizationService(gateway).activeOrg("org-1");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("read-failed");
  });
});
