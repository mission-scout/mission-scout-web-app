import { ok, err, type Result } from "@/domain/result";
import type {
  Organization,
  TenancyGateway,
  TenancyGatewayError,
} from "@/application/tenancy/gateway";
import type { OrganizationProfile } from "@/domain/tenancy/organization";
import type { Membership } from "@/domain/tenancy/membership";
import type { Role } from "@/domain/auth/authorization";
import type { SupabaseClient } from "@supabase/supabase-js";

// Infrastructure: the Supabase adapter implementing the application's TenancyGateway
// port. Thin I/O — it calls the privileged `create_organization` RPC (repo
// ADR-0013), which authenticates the caller via auth.uid() and makes them the new
// organization's admin in one transaction, then translates the result into the
// port's Result type. The request's session cookies bind the call, so the RPC runs
// as that signed-in user and row-level security applies. Covered by integration
// tests against a real Postgres, not unit coverage (docs/adr/0003, 0004).

// Postgres SQLSTATEs that both mean "the caller is not an authenticated user", so
// create_organization refuses them. 28000 is raised inside the function body when
// auth.uid() is null. 42501 (insufficient_privilege / "permission denied for
// function") is what an ordinary signed-out caller actually hits FIRST: EXECUTE on
// the function is revoked from public and granted to `authenticated` only
// (supabase/migrations/20261231000001_tenancy.sql), so an `anon` caller is refused
// before the body runs. The function is SECURITY DEFINER, so 42501 at this boundary
// can only be the missing EXECUTE grant, never an internal permission failure. Both
// map to "not-authenticated"; every other error is "create-failed".
const NOT_AUTHENTICATED_CODES: ReadonlySet<string> = new Set(["28000", "42501"]);

interface OrganizationRow {
  readonly id: string;
  readonly name: string;
  readonly website: string | null;
  readonly legal_entity: string | null;
  readonly country: string | null;
  readonly region: string | null;
}

/** A nullable text column is either a string or null; anything else is treated as null. */
function nullableText(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

interface MembershipRow {
  readonly org_id: unknown;
  readonly role: unknown;
}

const KNOWN_ROLES: ReadonlySet<string> = new Set<Role>(["admin", "member"]);

/** Accept only a role the domain knows; anything else is dropped (fail closed). */
function toRole(value: unknown): Role | null {
  return typeof value === "string" && KNOWN_ROLES.has(value) ? (value as Role) : null;
}

function toOrganization(value: unknown): Organization | null {
  const row = (Array.isArray(value) ? value[0] : value) as
    | Partial<OrganizationRow>
    | null
    | undefined;
  if (!row || typeof row.id !== "string" || typeof row.name !== "string") {
    return null;
  }
  return {
    id: row.id,
    name: row.name,
    website: nullableText(row.website),
    legalEntity: nullableText(row.legal_entity),
    country: nullableText(row.country),
    region: nullableText(row.region),
  };
}

export class SupabaseTenancyGateway implements TenancyGateway {
  constructor(private readonly client: SupabaseClient) {}

  async createOrganization(
    profile: OrganizationProfile,
  ): Promise<Result<Organization, TenancyGatewayError>> {
    const { data, error } = await this.client.rpc("create_organization", {
      p_name: profile.name,
      p_website: profile.website,
      p_legal_entity: profile.legalEntity,
      p_country: profile.country,
      p_region: profile.region,
    });
    if (error) {
      return err(
        error.code && NOT_AUTHENTICATED_CODES.has(error.code)
          ? "not-authenticated"
          : "create-failed",
      );
    }
    const organization = toOrganization(data);
    if (organization === null) return err("create-failed");
    return ok(organization);
  }

  async membershipsForCurrentUser(): Promise<
    Result<readonly Membership[], TenancyGatewayError>
  > {
    // The caller's identity comes from the verified session (getUser revalidates the
    // token), never from a request parameter, so a caller can only ever read their own
    // memberships. RLS (memberships_select_member) independently scopes the rows.
    const { data: auth, error: authError } = await this.client.auth.getUser();
    if (authError || !auth?.user) return err("not-authenticated");

    const { data, error } = await this.client
      .from("memberships")
      .select("org_id, role")
      .eq("user_id", auth.user.id);
    if (error) return err("read-failed");

    const memberships: Membership[] = [];
    for (const row of (data ?? []) as MembershipRow[]) {
      const role = toRole(row.role);
      if (typeof row.org_id === "string" && role !== null) {
        memberships.push({ orgId: row.org_id, role });
      }
    }
    return ok(memberships);
  }
}
