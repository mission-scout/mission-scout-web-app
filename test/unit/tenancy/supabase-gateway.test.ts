import { describe, it, expect } from "vitest";
import { isOk, isErr } from "@/domain/result";
import { SupabaseTenancyGateway } from "@/infrastructure/tenancy/supabase-gateway";
import type { OrganizationProfile } from "@/domain/tenancy/organization";
import type { OrganizationName } from "@/domain/tenancy/organization";
import type { SupabaseClient } from "@supabase/supabase-js";

// The adapter is thin I/O, so it is not in the coverage-included surface. These
// tests exist specifically to prove the LOGIC it does hold: the mapping from a
// Postgres error code to the gateway's error value, and the row -> Organization
// mapping of the new profile columns. The @security Gherkin scenario drives the
// service with a fake, so without this the signed-out -> "not-authenticated"
// classification would never be exercised against the real adapter (judge-arch
// finding, UC29). Here a stub Supabase client returns each shape create_organization
// can produce and we assert the mapped result.

const PROFILE: OrganizationProfile = {
  name: "Helping Hands" as OrganizationName,
  website: "https://helpinghands.org",
  legalEntity: "501(c)(3)",
  country: "US",
  region: "California",
};

/** A minimal Supabase client whose rpc() returns a fixed PostgREST-shaped result. */
function clientReturning(result: {
  data: unknown;
  error: unknown;
}): SupabaseClient {
  return { rpc: async () => result } as unknown as SupabaseClient;
}

/** A stub client that records the arguments the adapter passes to rpc(). */
function recordingClient(result: { data: unknown; error: unknown }): {
  client: SupabaseClient;
  calls: Array<{ fn: string; args: unknown }>;
} {
  const calls: Array<{ fn: string; args: unknown }> = [];
  const client = {
    rpc: async (fn: string, args: unknown) => {
      calls.push({ fn, args });
      return result;
    },
  } as unknown as SupabaseClient;
  return { client, calls };
}

describe("SupabaseTenancyGateway.createOrganization", () => {
  it("returns the full organization row on success", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({
        data: {
          id: "o1",
          name: "Helping Hands",
          website: "https://helpinghands.org",
          legal_entity: "501(c)(3)",
          country: "US",
          region: "California",
        },
        error: null,
      }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual({
        id: "o1",
        name: "Helping Hands",
        website: "https://helpinghands.org",
        legalEntity: "501(c)(3)",
        country: "US",
        region: "California",
      });
    }
  });

  it("passes the profile to the RPC as snake_case params", async () => {
    const { client, calls } = recordingClient({
      data: { id: "o1", name: "Helping Hands" },
      error: null,
    });
    await new SupabaseTenancyGateway(client).createOrganization(PROFILE);
    expect(calls).toHaveLength(1);
    expect(calls[0].fn).toBe("create_organization");
    expect(calls[0].args).toEqual({
      p_name: "Helping Hands",
      p_website: "https://helpinghands.org",
      p_legal_entity: "501(c)(3)",
      p_country: "US",
      p_region: "California",
    });
  });

  it("maps absent or null profile columns to null", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({
        data: { id: "o2", name: "X", website: null, country: 123 },
        error: null,
      }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value).toEqual({
        id: "o2",
        name: "X",
        website: null,
        legalEntity: null,
        country: null,
        region: null,
      });
    }
  });

  it("reads the row when the RPC returns it as a single-element array", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: [{ id: "o2", name: "X" }], error: null }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value.id).toBe("o2");
  });

  it("maps a signed-out caller's permission-denied (42501) to not-authenticated", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({
        data: null,
        error: { code: "42501", message: "permission denied for function create_organization" },
      }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("not-authenticated");
  });

  it("maps the in-body auth check (28000) to not-authenticated", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: { code: "28000", message: "not authenticated" } }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("not-authenticated");
  });

  it("maps any other database error to create-failed", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: { code: "23514", message: "check_violation" } }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });

  it("treats an error with no code as create-failed", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: { message: "network down" } }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });

  it("treats a missing row with no error as create-failed", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: null }),
    );
    const result = await gateway.createOrganization(PROFILE);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });
});
