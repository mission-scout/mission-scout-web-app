import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect, notFound } from "next/navigation";
import { isErr } from "@/domain/result";
import { organizationServiceForRequest } from "@/infrastructure/tenancy/service-factory";
import { AppShell } from "@/components/app-shell";
import { CompanyProfileCard } from "@/components/company-profile-card";

export const metadata: Metadata = {
  title: "Company",
};

// The Company screen (UC78; repo ADR-0039), cloned from Figma frame 176:61. An org-scoped
// settings page at /org/[orgId]/company where a member builds the organization's profile
// by entering its website and/or attaching files; the "Go" action posts to the bot-checked
// build route, which runs the extraction behind its port and stores proposed facts as
// drafts. This page is layout + guard only: it resolves the signed-in member's access to
// this organization (defense-in-depth above RLS, repo ADR-0013) before rendering, and
// never touches the data store itself.

// instant = false: render per request so the strict nonce CSP can stamp a fresh nonce
// onto Next's scripts (repo ADR-0014; the card is a client island).
export const instant = false;

export default async function CompanyPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  await connection();
  const { orgId } = await params;

  // Guard: only a member of this organization may see or build its profile. A signed-out
  // caller is sent to sign in; a non-member (or an org that, from their view, does not
  // exist) gets a generic not-found, so the page never confirms an org they cannot access.
  // A read failure is a transient store error, NOT an authorization outcome: surface it as
  // an error (Next's error boundary / 500) so it shows on the error-rate signal and offers
  // a retry, rather than a misleading "not found".
  const tenancy = await organizationServiceForRequest();
  const active = await tenancy.activeOrg(orgId);
  if (isErr(active)) {
    if (active.error === "not-authenticated") redirect("/sign-in");
    if (active.error === "not-a-member") notFound();
    throw new Error("Could not load your organization membership; please try again.");
  }

  return (
    <AppShell>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
        <h1 className="text-foreground">Create Organization</h1>
        <CompanyProfileCard orgId={orgId} />
      </div>
    </AppShell>
  );
}
