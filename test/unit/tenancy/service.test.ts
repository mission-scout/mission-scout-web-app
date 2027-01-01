import { describe, it, expect } from "vitest";
import { isOk, isErr, ok, err, type Result } from "@/domain/result";
import { OrganizationService } from "@/application/tenancy/service";
import type {
  Organization,
  TenancyGateway,
  TenancyGatewayError,
} from "@/application/tenancy/gateway";
import type { OrganizationName } from "@/domain/tenancy/organization";

class FakeTenancyGateway implements TenancyGateway {
  public lastName: string | null = null;
  public calls = 0;
  constructor(private readonly result: Result<Organization, TenancyGatewayError>) {}
  async createOrganization(
    name: OrganizationName,
  ): Promise<Result<Organization, TenancyGatewayError>> {
    this.calls += 1;
    this.lastName = name;
    return this.result;
  }
}

const anOrg: Organization = { id: "org-1", name: "Helping Hands" };

describe("OrganizationService.createOrganization", () => {
  it("validates, then creates via the gateway, returning the organization", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    const result = await new OrganizationService(gateway).createOrganization(
      "Helping Hands",
    );
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toEqual(anOrg);
    expect(gateway.calls).toBe(1);
  });

  it("passes the trimmed name to the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    await new OrganizationService(gateway).createOrganization("  Helping Hands  ");
    expect(gateway.lastName).toBe("Helping Hands");
  });

  it("refuses an empty name without calling the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    const result = await new OrganizationService(gateway).createOrganization("   ");
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("empty");
    expect(gateway.calls).toBe(0);
  });

  it("refuses an over-long name without calling the gateway", async () => {
    const gateway = new FakeTenancyGateway(ok(anOrg));
    const result = await new OrganizationService(gateway).createOrganization(
      "a".repeat(101),
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("too-long");
    expect(gateway.calls).toBe(0);
  });

  it("propagates a gateway failure as a value", async () => {
    const gateway = new FakeTenancyGateway(err("create-failed"));
    const result = await new OrganizationService(gateway).createOrganization(
      "Helping Hands",
    );
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });
});
