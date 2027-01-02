import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { organizationServiceForRequest } from "@/infrastructure/tenancy/service-factory";

// Create an organization (UC29, rich flow). A same-origin POST (the create-org form,
// CSRF-checked in the proxy) carries the required name and the optional profile facts
// (website, legal entity, country, region); the privileged insert runs in the
// create_organization RPC, which authenticates the caller and makes them the org's
// admin. On success the browser is redirected home; a validation or gateway failure
// redirects back to the create-org screen carrying the error code, never a 500.

/** Read one form field as a trimmed-later string; a missing or non-text field is "". */
function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

export async function POST(request: NextRequest): Promise<Response> {
  const { origin } = new URL(request.url);
  const form = await request.formData();

  const service = await organizationServiceForRequest();
  const created = await service.createOrganization({
    name: field(form, "name"),
    website: field(form, "website"),
    legalEntity: field(form, "legal_entity"),
    country: field(form, "country"),
    region: field(form, "region"),
  });
  if (isErr(created)) {
    return NextResponse.redirect(
      `${origin}/org/new?error=${encodeURIComponent(created.error)}`,
      { status: 303 },
    );
  }
  return NextResponse.redirect(`${origin}/`, { status: 303 });
}
