// Application layer: the create-organization use-case (UC29). Orchestrates the pure
// domain rule (name validation) and the TenancyGateway port. Holds no HTTP, cookie,
// or Supabase detail (those live in the adapter and the route handler) and depends
// on the domain only, so it is unit-tested with a fake gateway to 100%. See
// docs/adr/0004 (BFF), docs/adr/0013 (tenancy), requirements ADR-0024.

import { isErr, type Result } from "@/domain/result";
import {
  validateOrganizationProfile,
  type OrganizationProfileInput,
  type OrgProfileError,
} from "@/domain/tenancy/organization";
import {
  resolveActiveOrg,
  type Membership,
  type TenancyDenial,
} from "@/domain/tenancy/membership";
import type {
  Organization,
  TenancyGateway,
  TenancyGatewayError,
} from "@/application/tenancy/gateway";

/** Creating an organization fails either at input validation or at the gateway. */
export type CreateOrganizationError = OrgProfileError | TenancyGatewayError;

/** Resolving the active organization fails at the gateway, or because the user is not a member. */
export type ActiveOrgError = TenancyGatewayError | TenancyDenial;

export class OrganizationService {
  constructor(private readonly gateway: TenancyGateway) {}

  /**
   * Validate and normalize the create-org input (required name plus the optional
   * profile facts), then create the organization. A validation failure
   * short-circuits before the gateway is touched; a gateway failure is returned as
   * a value. The creator becomes the organization's admin (enforced in the RPC).
   */
  async createOrganization(
    input: OrganizationProfileInput,
  ): Promise<Result<Organization, CreateOrganizationError>> {
    const profile = validateOrganizationProfile(input);
    if (isErr(profile)) return profile;
    return this.gateway.createOrganization(profile.value);
  }

  /**
   * Resolve the membership that lets the current signed-in user act in `orgId`, or the
   * reason they may not. Reads the caller's own memberships, then applies the pure
   * `resolveActiveOrg` guard (defense-in-depth above RLS, repo ADR-0013). "not-a-member"
   * means the org is not one the caller belongs to (or does not exist, from the caller's
   * view); "not-authenticated" means no signed-in user. Never throws.
   */
  async activeOrg(orgId: string): Promise<Result<Membership, ActiveOrgError>> {
    const memberships = await this.gateway.membershipsForCurrentUser();
    if (isErr(memberships)) return memberships;
    return resolveActiveOrg(memberships.value, orgId);
  }
}
