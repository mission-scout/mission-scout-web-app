"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { buttonVariants } from "@/components/ui/button";
import { LEGAL_ENTITIES, COUNTRIES, US_STATES } from "@/lib/org-options";

// The create-org Step-1 form (UC29 rich flow; repo ADR-0022). It submits via fetch,
// because BotID only guards fetch/XHR, not native form posts (repo ADR-0035): onSubmit
// prevents the native navigation, POSTs every field to /org, and the route returns JSON
// — { ok: true } (the client goes home) or { error } (the client returns to this screen
// with ?error=<code>, which renders the friendly message). The "submitting" state (the
// Figma Submitting frame) disables the button and shows a spinner while the fetch runs;
// `invalidField` marks the matching control aria-invalid.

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
  const router = useRouter();
  const describedBy = (field: string) =>
    invalidField === field && errorId ? errorId : undefined;
  const invalid = (field: string) =>
    invalidField === field ? true : undefined;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/org", {
        method: "POST",
        body: new FormData(event.currentTarget),
        credentials: "same-origin",
        headers: { "x-requested-with": "fetch" },
      });
      const data: { ok?: boolean; error?: string } = await res
        .json()
        .catch(() => ({}) as { ok?: boolean; error?: string });
      router.push(
        data.ok
          ? "/"
          : `/org/new?error=${encodeURIComponent(data.error ?? "unknown")}`,
      );
    } catch {
      setSubmitting(false);
      router.push("/org/new?error=unknown");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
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
