import { describe, it, expect } from "vitest";
import { isOk, isErr, ok, err, type Result } from "@/domain/result";
import { OrganizationService } from "@/application/tenancy/service";
import type {
  Organization,
  TenancyGateway,
  TenancyGatewayError,
} from "@/application/tenancy/gateway";
import type { OrganizationProfile } from "@/domain/tenancy/organization";

class FakeTenancyGateway implements TenancyGateway {
  public lastProfile: OrganizationProfile | null = null;
  public calls = 0;
  constructor(private readonly result: Result<Organization, TenancyGatewayError>) {}
  async createOrganization(
    profile: OrganizationProfile,
  ): Promise<Result<Organization, TenancyGatewayError>> {
    this.calls += 1;
    this.lastProfile = profile;
    return this.result;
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
