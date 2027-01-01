// Application layer: the use-case port for organization membership data. Depends on
// the domain only (code ADR-0002 dependency rule); the Supabase adapter in
// src/infrastructure/tenancy IMPLEMENTS this interface, so the service layer is
// testable with a fake and the data store stays replaceable (docs/adr/0004 BFF).
//
// Every call is server-side: the privileged insert runs in Postgres via the
// `create_organization` RPC (repo ADR-0013), which authenticates the caller and
// makes them the organization's admin in one transaction.

import type { Result } from "@/domain/result";
import type { OrganizationProfile } from "@/domain/tenancy/organization";

/** An organization as the data store returns it after creation. */
export interface Organization {
  readonly id: string;
  readonly name: string;
  readonly website: string | null;
  readonly legalEntity: string | null;
  readonly country: string | null;
  readonly region: string | null;
}

/** Why a tenancy gateway call could not complete. */
export type TenancyGatewayError = "not-authenticated" | "create-failed";

/** The boundary to the organization/membership store (Supabase Postgres + RLS). */
export interface TenancyGateway {
  /**
   * Create an organization from a validated `profile` and make the current signed-in
   * user its admin, atomically. Fails closed: when no user is authenticated the
   * adapter maps the database's auth error to "not-authenticated"; any other failure
   * is "create-failed". Never throws — failure is returned as a value.
   */
  createOrganization(
    profile: OrganizationProfile,
  ): Promise<Result<Organization, TenancyGatewayError>>;
}
