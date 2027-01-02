import type { Metadata } from "next";
import { connection } from "next/server";
import { AppShell } from "@/components/app-shell";
import { CreateOrgForm } from "@/components/create-org-form";
import type { CreateOrganizationError } from "@/application/tenancy/service";

export const metadata: Metadata = {
  title: "Create organization",
};

// Create-organization screen, Step 1 of the rich flow (UC29; repo ADR-0016 use-case,
// ADR-0021 profile fields, ADR-0022 this screen). Cloned from the Figma Step-1 frame
// (556:337): the app shell, the two-step stepper, and the "Organization details"
// form. The form posts to POST /org, which validates and redirects back here with
// ?error=<code> on failure — mapped below to a friendly, non-leaking message and the
// field it belongs to. Continue creates the org and (today) lands home; Step 2
// (invite members) is a later slice.

type Params = Promise<{ error?: string }>;

// Every create-org error code → a friendly message and the field it belongs to.
// Typed against the service error union (plus the gateway codes) so a new code forces
// an entry here; an unknown code still falls back to a generic message.
const ERRORS: Record<CreateOrganizationError, { message: string; field?: string }> = {
  empty: { message: "Enter an organization name.", field: "name" },
  "too-long": {
    message: "That name is too long — 100 characters at most.",
    field: "name",
  },
  "website-invalid": {
    message: "Enter a full web address starting with http:// or https://.",
    field: "website",
  },
  "website-too-long": { message: "That website address is too long.", field: "website" },
  "legal-entity-too-long": {
    message: "That legal entity is too long.",
    field: "legalEntity",
  },
  "country-invalid": { message: "Choose a country from the list.", field: "country" },
  "region-too-long": { message: "That state is too long.", field: "region" },
  "not-authenticated": {
    message: "Your session has expired. Please sign in again to create an organization.",
  },
  "create-failed": {
    message: "We couldn't create your organization. Please try again.",
  },
  "read-failed": {
    message: "We couldn't reach your account just now. Please try again.",
  },
};

function resolveError(
  code: string | undefined,
): { message: string; field?: string } | null {
  if (code === undefined) return null;
  if (Object.prototype.hasOwnProperty.call(ERRORS, code)) {
    return ERRORS[code as CreateOrganizationError];
  }
  return { message: "Something went wrong. Please try again." };
}

function Stepper() {
  return (
    <ol className="flex items-center gap-3" aria-label="Progress">
      <li className="flex items-center gap-2" aria-current="step">
        <span className="flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          1
        </span>
        <span className="text-sm font-semibold text-foreground">Information</span>
      </li>
      <span aria-hidden="true" className="h-0.5 w-10 bg-border" />
      <li className="flex items-center gap-2">
        <span className="flex size-6 items-center justify-center rounded-full border border-border text-xs font-bold text-muted-foreground">
          2
        </span>
        <span className="text-sm text-muted-foreground">Invite members</span>
      </li>
    </ol>
  );
}

// instant = false: render per request so the strict nonce CSP can stamp a fresh nonce
// onto Next's scripts (repo ADR-0014; the create-org form is a client island).
export const instant = false;

export default async function CreateOrgPage({
  searchParams,
}: {
  searchParams: Params;
}) {
  await connection();
  const { error } = await searchParams;
  const resolved = resolveError(error);
  const errorId = "create-org-error";

  return (
    <AppShell>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <h1 className="text-foreground">Create organization</h1>
        <Stepper />

        <section className="rounded-lg border border-border bg-card p-6">
          <div className="mb-4 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/mission-scout-mark.svg"
              alt=""
              width={50}
              height={50}
              className="size-10 shrink-0"
            />
            <h2 className="text-foreground">Organization details</h2>
          </div>
          <p className="mb-5 text-muted-foreground">
            Tell us about your organization. You&rsquo;ll be its admin and can invite
            teammates next.
          </p>

          {resolved ? (
            <div
              id={errorId}
              role="alert"
              className="mb-5 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
            >
              {resolved.message}
            </div>
          ) : null}

          <CreateOrgForm invalidField={resolved?.field} errorId={errorId} />
        </section>
      </div>
    </AppShell>
  );
}
