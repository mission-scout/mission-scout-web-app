import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect, notFound } from "next/navigation";
import { isErr } from "@/domain/result";
import { organizationServiceForRequest } from "@/infrastructure/tenancy/service-factory";
import { organizationProfileServiceForRequest } from "@/infrastructure/organization-profile/service-factory";
import { buildReviewView } from "@/lib/organization-profile/review-view";
import { AppShell } from "@/components/app-shell";
import { CompanyReview } from "@/components/company-review";

export const metadata: Metadata = {
  title: "Review your organization profile",
};

// The "What I found" review screen (UC79; repo ADR-0040), cloned from Figma frame 186:119.
// An org-scoped page at /org/[orgId]/company/review where a member reviews the draft facts
// the agent proposed (UC78) and confirms each one. This page is guard + read only: it
// resolves the signed-in member's access to this organization (defense-in-depth above RLS,
// repo ADR-0013), reads the current profile through the facts store (member-scoped RLS),
// derives the view-model, and renders it. It writes nothing; the confirm action posts to
// the bot-checked review route.

// instant = false: render per request so the strict nonce CSP can stamp a fresh nonce onto
// Next's scripts (repo ADR-0014; the review screen is a client island).
export const instant = false;

export default async function CompanyReviewPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  await connection();
  const { orgId } = await params;

  // Guard: only a member of this organization may review its profile. Signed-out -> sign
  // in; non-member (or an org that, from their view, does not exist) -> generic not-found;
  // a read failure is a transient error (500), not an authorization outcome, so it shows on
  // the error-rate signal and offers a retry rather than a misleading "not found".
  const tenancy = await organizationServiceForRequest();
  const active = await tenancy.activeOrg(orgId);
  if (isErr(active)) {
    if (active.error === "not-authenticated") redirect("/sign-in");
    if (active.error === "not-a-member") notFound();
    throw new Error("Could not load your organization membership; please try again.");
  }

  const profileService = await organizationProfileServiceForRequest();
  const profile = await profileService.getProfile(orgId);
  if (isErr(profile)) {
    if (profile.error === "not-authenticated") redirect("/sign-in");
    if (profile.error === "not-authorized") notFound();
    throw new Error("Could not load your organization profile; please try again.");
  }

  const view = buildReviewView(profile.value.facts);

  return (
    <AppShell>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-12">
        <h1 className="text-foreground">Organization Setup</h1>
        <CompanyReview orgId={orgId} view={view} />
      </div>
    </AppShell>
  );
}
