"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { buttonVariants } from "@/components/ui/button";
import { LEGAL_ENTITIES, COUNTRIES, US_STATES } from "@/lib/org-options";

// The create-org Step-1 form (UC29 rich flow; repo ADR-0022). A standard
// `method="post"` form to /org, so it works and posts every field with no client JS;
// the only enhancement this client island adds is the "submitting" state (the Figma
// Submitting frame): onSubmit sets a pending flag that disables the button and shows
// a spinner while the native navigation runs. The route validates and redirects back
// with ?error=<code>; `invalidField` marks the matching control aria-invalid.

function Field({
  label,
  htmlFor,
  optional,
  children,
}: {
  label: string;
  htmlFor: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <Label htmlFor={htmlFor}>{label}</Label>
        {optional ? (
          <span className="text-sm text-muted-foreground">Optional</span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function CreateOrgForm({
  invalidField,
  errorId,
}: {
  invalidField?: string;
  errorId?: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  const describedBy = (field: string) =>
    invalidField === field && errorId ? errorId : undefined;
  const invalid = (field: string) =>
    invalidField === field ? true : undefined;

  return (
    <form
      method="post"
      action="/org"
      onSubmit={() => setSubmitting(true)}
      className="flex flex-col gap-5"
    >
      <Field label="Organization name" htmlFor="org-name">
        <Input
          id="org-name"
          name="name"
          required
          maxLength={100}
          autoComplete="organization"
          placeholder="e.g. Riverbend Youth Arts"
          aria-invalid={invalid("name")}
          aria-describedby={describedBy("name")}
        />
      </Field>

      <Field label="Organization website" htmlFor="org-website" optional>
        <Input
          id="org-website"
          name="website"
          type="url"
          inputMode="url"
          maxLength={2048}
          placeholder="https://"
          aria-invalid={invalid("website")}
          aria-describedby={describedBy("website")}
        />
      </Field>

      <Field label="Business legal entity" htmlFor="org-legal-entity" optional>
        <Select
          id="org-legal-entity"
          name="legal_entity"
          defaultValue=""
          aria-invalid={invalid("legalEntity")}
          aria-describedby={describedBy("legalEntity")}
        >
          <option value="">Select legal entity</option>
          {LEGAL_ENTITIES.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Country" htmlFor="org-country" optional>
          <Select
            id="org-country"
            name="country"
            defaultValue=""
            autoComplete="country"
            aria-invalid={invalid("country")}
            aria-describedby={describedBy("country")}
          >
            <option value="">Select country</option>
            {COUNTRIES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="State" htmlFor="org-region" optional>
          <Select
            id="org-region"
            name="region"
            defaultValue=""
            aria-invalid={invalid("region")}
            aria-describedby={describedBy("region")}
          >
            <option value="">Select state</option>
            {US_STATES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="mt-1 flex items-center justify-end gap-3">
        <Link
          href="/"
          className={cn(buttonVariants({ variant: "ghost", size: "lg" }), "px-5")}
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={submitting}
          className={cn(buttonVariants({ variant: "default", size: "lg" }), "gap-2 px-5")}
        >
          {submitting ? (
            <>
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              Creating…
            </>
          ) : (
            "Continue"
          )}
        </button>
      </div>
    </form>
  );
}
