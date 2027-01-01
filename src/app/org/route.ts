import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { organizationServiceForRequest } from "@/infrastructure/tenancy/service-factory";

// Create an organization (UC29). A same-origin POST (the create-org form, CSRF-
// checked in the proxy) names a new organization; the privileged insert runs in the
// create_organization RPC, which authenticates the caller and makes them the org's
// admin. On success the browser is redirected home; a validation or gateway failure
// redirects back to the create-org screen carrying the error code, never a 500.
export async function POST(request: NextRequest): Promise<Response> {
  const { origin } = new URL(request.url);
  const form = await request.formData();
  const nameField = form.get("name");
  const rawName = typeof nameField === "string" ? nameField : "";

  const service = await organizationServiceForRequest();
  const created = await service.createOrganization(rawName);
  if (isErr(created)) {
    return NextResponse.redirect(
      `${origin}/org/new?error=${encodeURIComponent(created.error)}`,
      { status: 303 },
    );
  }
  return NextResponse.redirect(`${origin}/`, { status: 303 });
}
