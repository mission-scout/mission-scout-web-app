import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { organizationServiceForRequest } from "@/infrastructure/tenancy/service-factory";
import { organizationProfileServiceForRequest } from "@/infrastructure/organization-profile/service-factory";
import { detectBot } from "@/infrastructure/security/bot-detection";
import { isBotBlocked } from "@/domain/security/bot-policy";
import { isFactReviewDecision } from "@/domain/organization-profile/profile-fact";

// Apply a member's review to one proposed draft fact (UC79, repo ADR-0040). A same-origin
// fetch POST from the review screen (CSRF-checked in the proxy, bot-checked here) carries
// the fact id and the decision ("confirm" | "reject"). The handler runs under the signed-in
// member's RLS session: the service maps the decision to a terminal status and the store
// applies it as an atomic, once-only conditional update on a draft of the member's org, so
// nothing is confirmed without the member's review and a fact already reviewed cannot be
// flipped. The fact's content is frozen by the database (repo ADR-0040).
//
// It RETURNS JSON so the client confirms a card without a navigation: { ok: true, status }
// or { error: <kind> }. Membership is enforced twice — the RLS policies on the facts table
// and the explicit guard below — so a non-member's direct POST is refused before any write
// (defense in depth, repo ADR-0013). BotID refuses automated review before any work runs.

function field(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ orgId: string }> },
): Promise<Response> {
  if (isBotBlocked(await detectBot())) {
    return NextResponse.json({ error: "bot_detected" }, { status: 403 });
  }

  const { orgId } = await params;

  // Guard: the caller must be a member of this organization. not-authenticated -> 401,
  // not-a-member -> 403 (deny by default), a read failure -> 500 (transient, retryable,
  // visible on the error signal) rather than masking an outage as a 403.
  const tenancy = await organizationServiceForRequest();
  const active = await tenancy.activeOrg(orgId);
  if (isErr(active)) {
    const status =
      active.error === "not-authenticated"
        ? 401
        : active.error === "not-a-member"
          ? 403
          : 500;
    return NextResponse.json({ error: active.error }, { status });
  }

  const form = await request.formData();
  const factId = field(form, "factId");
  const decision = field(form, "decision");
  if (factId.length === 0 || !isFactReviewDecision(decision)) {
    return NextResponse.json({ error: "invalid-decision" }, { status: 400 });
  }

  const service = await organizationProfileServiceForRequest();
  const reviewed = await service.reviewFact(orgId, factId, decision);
  if (isErr(reviewed)) {
    // not-authenticated -> 401; not-reviewable (already reviewed / not owned / gone) ->
    // 409 conflict; any other store error -> 500.
    const status =
      reviewed.error === "not-authenticated"
        ? 401
        : reviewed.error === "not-reviewable"
          ? 409
          : reviewed.error === "not-authorized"
            ? 403
            : 500;
    return NextResponse.json({ error: reviewed.error }, { status });
  }

  return NextResponse.json({ ok: true, status: reviewed.value.status }, { status: 200 });
}
