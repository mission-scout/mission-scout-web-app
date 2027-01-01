import { describe, it, expect } from "vitest";
import { isOk, isErr } from "@/domain/result";
import { SupabaseTenancyGateway } from "@/infrastructure/tenancy/supabase-gateway";
import type { OrganizationName } from "@/domain/tenancy/organization";
import type { SupabaseClient } from "@supabase/supabase-js";

// The adapter is thin I/O, so it is not in the coverage-included surface. These
// tests exist specifically to prove the one piece of LOGIC it does hold: the
// mapping from a Postgres error code to the gateway's error value. The @security
// Gherkin scenario drives the service with a fake, so without this the
// signed-out -> "not-authenticated" classification would never be exercised against
// the real adapter (judge-arch finding, UC29). Here a stub Supabase client returns
// each shape create_organization can produce and we assert the mapped result.

const NAME = "Helping Hands" as OrganizationName;

/** A minimal Supabase client whose rpc() returns a fixed PostgREST-shaped result. */
function clientReturning(result: {
  data: unknown;
  error: unknown;
}): SupabaseClient {
  return { rpc: async () => result } as unknown as SupabaseClient;
}

describe("SupabaseTenancyGateway.createOrganization", () => {
  it("returns the organization row on success", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: { id: "o1", name: "Helping Hands" }, error: null }),
    );
    const result = await gateway.createOrganization(NAME);
    expect(isOk(result)).toBe(true);
    if (isOk(result)) expect(result.value).toEqual({ id: "o1", name: "Helping Hands" });
  });

  it("reads the row when the RPC returns it as a single-element array", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: [{ id: "o2", name: "X" }], error: null }),
    );
    const result = await gateway.createOrganization(NAME);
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
    const result = await gateway.createOrganization(NAME);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("not-authenticated");
  });

  it("maps the in-body auth check (28000) to not-authenticated", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: { code: "28000", message: "not authenticated" } }),
    );
    const result = await gateway.createOrganization(NAME);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("not-authenticated");
  });

  it("maps any other database error to create-failed", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: { code: "23505", message: "unique_violation" } }),
    );
    const result = await gateway.createOrganization(NAME);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });

  it("treats an error with no code as create-failed", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: { message: "network down" } }),
    );
    const result = await gateway.createOrganization(NAME);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });

  it("treats a missing row with no error as create-failed", async () => {
    const gateway = new SupabaseTenancyGateway(
      clientReturning({ data: null, error: null }),
    );
    const result = await gateway.createOrganization(NAME);
    expect(isErr(result)).toBe(true);
    if (isErr(result)) expect(result.error).toBe("create-failed");
  });
});
