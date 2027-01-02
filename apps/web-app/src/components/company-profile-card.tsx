"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Paperclip } from "lucide-react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import { MAX_UPLOAD_FILES } from "@/domain/organization-profile/uploaded-file";

// The Company screen's build card (UC78; repo ADR-0039), cloned from Figma frame 176:61:
// the brand mark + prompt, a website field, an "attach a file" affordance, and the "Go" /
// "I don't have a website yet" actions. It submits via fetch, because BotID only guards
// fetch/XHR, not native form posts (repo ADR-0035): "Go" POSTs the website and any files
// to the org-scoped build route, which returns JSON. On success the card shows the
// "we're building your profile" acknowledgement (the facts-review screen, UC79, is a
// later slice); on failure it renders one friendly, non-leaking message.
//
// "I don't have a website yet" reveals an inline note: manual setup is a deferred path, so
// the button does not pretend to open a screen that does not exist yet — it points the
// member to attaching files as the way to build a profile without a website today.
//
// On a successful build the card sends the member to the review screen (UC79, repo
// ADR-0040), where the proposed draft facts are shown for them to confirm.

/** The build route's JSON failure `kind`s (and transport codes) → one friendly message. */
const ERROR_MESSAGES: Record<string, string> = {
  "no-sources": "Add your website or attach at least one file to continue.",
  "source-rejected":
    "We can\u2019t read that website. Check the address, or try one that doesn\u2019t require a login.",
  "upload-rejected":
    "One of your files can\u2019t be used. Attach a PDF, Word, text, CSV, or HTML file under 25\u00a0MB.",
  "too-many-files": `Attach up to ${MAX_UPLOAD_FILES} files at a time.`,
  "extraction-failed": "We couldn\u2019t read your sources just now. Please try again.",
  "store-failed": "Something went wrong saving your profile. Please try again.",
  bot_detected: "We couldn\u2019t verify your request. Please refresh and try again.",
  "not-authenticated": "Your session has expired. Please sign in again.",
  "not-a-member": "You don\u2019t have access to this organization.",
};

/** The document types the member may attach (mirrors the domain's ALLOWED_UPLOAD_TYPES). */
const ACCEPT =
  ".pdf,.doc,.docx,.txt,.md,.html,.csv,application/pdf,text/plain,text/markdown,text/html,text/csv,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

type Status = "idle" | "submitting" | "done";

export function CompanyProfileCard({ orgId }: { orgId: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [showManualNote, setShowManualNote] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const websiteRef = useRef<HTMLInputElement>(null);
  const errorId = "company-build-error";

  async function build(websiteValue: string) {
    setStatus("submitting");
    setError(null);
    try {
      const body = new FormData();
      body.set("website", websiteValue);
      for (const file of files) body.append("files", file);

      const res = await fetch(`/org/${encodeURIComponent(orgId)}/company/build`, {
        method: "POST",
        body,
        credentials: "same-origin",
        headers: { "x-requested-with": "fetch" },
      });
      const data: { ok?: boolean; error?: string } = await res
        .json()
        .catch(() => ({}) as { ok?: boolean; error?: string });

      if (data.ok) {
        // The sources are read and draft facts are stored; take the member to review them.
        setStatus("done");
        router.push(`/org/${encodeURIComponent(orgId)}/company/review`);
        return;
      }
      setStatus("idle");
      setError(
        ERROR_MESSAGES[data.error ?? ""] ?? "Something went wrong. Please try again.",
      );
    } catch {
      setStatus("idle");
      setError("Something went wrong. Please try again.");
    }
  }

  function handleGo(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    build(websiteRef.current?.value ?? "");
  }

  function handleNoWebsite() {
    // Deferred manual-entry path: show the note and surface the file affordance instead of
    // routing to an unbuilt screen.
    setShowManualNote(true);
    setError(null);
    fileInputRef.current?.focus();
  }

  function onFilesChosen(event: React.ChangeEvent<HTMLInputElement>) {
    setFiles(event.target.files ? Array.from(event.target.files) : []);
  }

  if (status === "done") {
    return (
      <section
        aria-labelledby="company-build-done-heading"
        className="rounded-lg border border-border bg-card p-5"
      >
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/mission-scout-mark.svg"
            alt=""
            width={50}
            height={50}
            className="size-10 shrink-0"
          />
          <div className="flex flex-col gap-2">
            <h2 id="company-build-done-heading" className="text-foreground">
              We&rsquo;re building your profile
            </h2>
            <p className="text-muted-foreground">
              We&rsquo;ve received your sources and are reading them now. Your profile
              facts will appear here for you to review shortly.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-border bg-card px-5 pt-[18px] pb-5">
      <form onSubmit={handleGo} className="flex flex-col gap-9">
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/mission-scout-mark.svg"
              alt=""
              width={50}
              height={50}
              className="size-[50px] shrink-0"
            />
            <h2 className="text-foreground">
              Enter your website and we&rsquo;ll take care of it
            </h2>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="company-website" className="sr-only">
              Organization website
            </label>
            <Input
              id="company-website"
              name="website"
              type="url"
              inputMode="url"
              maxLength={2048}
              placeholder="Type here"
              ref={websiteRef}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className="h-[53px] text-base"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Paperclip aria-hidden="true" className="size-4" />
              <span>Attach a file</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              name="files"
              multiple
              accept={ACCEPT}
              onChange={onFilesChosen}
              className="sr-only"
              aria-label="Attach files to build your profile"
            />
            {files.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1 text-small text-muted-foreground">
                {files.map((file) => (
                  <li key={`${file.name}-${file.size}`}>{file.name}</li>
                ))}
              </ul>
            ) : null}
          </div>

          {error ? (
            <p id={errorId} role="alert" className="text-small text-destructive">
              {error}
            </p>
          ) : null}

          {showManualNote ? (
            <p role="status" className="text-small text-muted-foreground">
              Setting up without a website is coming soon. For now, attach your files above
              and choose Go to build your profile.
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="submit"
            disabled={status === "submitting"}
            className={cn(buttonVariants({ variant: "default", size: "lg" }), "gap-2 px-5")}
          >
            {status === "submitting" ? (
              <>
                <Loader2 aria-hidden="true" className="size-4 animate-spin" />
                <span>Working&hellip;</span>
              </>
            ) : (
              "Go"
            )}
          </button>
          <button
            type="button"
            onClick={handleNoWebsite}
            disabled={status === "submitting"}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "px-5")}
          >
            I don&rsquo;t have a website yet
          </button>
        </div>
      </form>
    </section>
  );
}
