import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { organizationServiceForRequest } from "@/infrastructure/tenancy/service-factory";
import { detectBot } from "@/infrastructure/security/bot-detection";
import { isBotBlocked } from "@/domain/security/bot-policy";

// Create an organization (UC29, rich flow). A same-origin fetch POST (the create-org
// form; CSRF-checked in the proxy, bot-checked here) carries the required name and the
// optional profile facts (website, legal entity, country, region); the privileged
// insert runs in the create_organization RPC, which authenticates the caller and makes
// them the org's admin. It RETURNS JSON so the client can navigate: { ok: true } on
// success (client goes home), or { error } with the validation/gateway code (client
// returns to the create-org screen, which renders the friendly message, never a 500).
// BotID refuses automated org creation — the documented spam vector — before any work
// runs (repo ADR-0032).

/** Read one form field as a trimmed-later string; a missing or non-text field is "". */
function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

export async function POST(request: NextRequest): Promise<Response> {
  if (isBotBlocked(await detectBot())) {
    return NextResponse.json({ error: "bot_detected" }, { status: 403 });
  }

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
    return NextResponse.json({ error: created.error }, { status: 422 });
  }
  return NextResponse.json({ ok: true }, { status: 200 });
}
