"use client";

import { useState } from "react";
import { CheckCircle2, Circle, Loader2, Mic, Send, Paperclip } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import type { ReviewCard, ReviewView } from "@/lib/organization-profile/review-view";

// The "What I found" review screen (UC79; repo ADR-0040), cloned from Figma frame 186:119.
// A member reviews the draft facts the agent proposed (UC78) and confirms each one; nothing
// is saved as a trusted fact until they do. Confirm posts to the bot-checked, org-scoped
// review route (BotID guards fetch, not a native post; repo ADR-0035), which moves the
// draft to "confirmed" through the service — an atomic, once-only move the database
// enforces (repo ADR-0040). Scope (this slice): review + confirm + finish. The chat/voice
// composer and "I'll provide them" gap-filling render exactly as designed but are not wired
// — live conversational extraction needs the LLM adapter (still a stub) and belongs to the
// separate talk-to-an-agent card; the composer is therefore disabled, not a dead control
// that pretends to work.

/** Per-card review progress, over the server-rendered starting state. */
type CardState = "found" | "confirming" | "confirmed" | "error";

const ERROR_MESSAGES: Record<string, string> = {
  "not-reviewable":
    "That fact was already reviewed. Refresh to see its current state.",
  "invalid-decision": "We couldn\u2019t record that. Please refresh and try again.",
  bot_detected: "We couldn\u2019t verify your request. Please refresh and try again.",
  "not-authenticated": "Your session has expired. Please sign in again.",
  "not-a-member": "You don\u2019t have access to this organization.",
  failed: "Something went wrong. Please try again.",
};

function SourceChip({ source }: { source: string }) {
  return (
    <span className="inline-flex rounded-full border border-foreground px-2.5 py-0.5 text-small text-foreground">
      From {source}
    </span>
  );
}

export function CompanyReview({
  orgId,
  view,
}: {
  orgId: string;
  view: ReviewView;
}) {
  const [finished, setFinished] = useState(false);

  if (finished) {
    return <SavedConfirmation missingCount={view.missingCount} />;
  }

  return (
    <div className="flex flex-col justify-between gap-12">
      <div className="flex flex-col gap-12">
        {/* Agent summary */}
        <section aria-labelledby="review-heading" className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <BrandMark />
            <h2 id="review-heading" className="font-heading text-foreground">
              Here&rsquo;s what we found
            </h2>
          </div>
          <p className="text-foreground">
            We found {view.foundCount}{" "}
            {view.foundCount === 1 ? "thing" : "things"} and couldn&rsquo;t find{" "}
            {view.missingCount}. Nothing is saved yet &mdash; confirm each fact to keep it.
          </p>
        </section>

        {/* Foundations */}
        <section aria-labelledby="foundations-heading" className="flex flex-col gap-3">
          <h3 id="foundations-heading" className="font-heading text-foreground">
            Foundations
          </h3>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {view.foundations.map((card) => (
              <li key={card.label} className="contents">
                <FactCard orgId={orgId} card={card} />
              </li>
            ))}
          </ul>
        </section>

        {/* Also noticed */}
        {view.alsoNoticed.length > 0 ? (
          <section aria-labelledby="also-noticed-heading" className="flex flex-col gap-3">
            <h3 id="also-noticed-heading" className="font-heading text-foreground">
              Also noticed
            </h3>
            <ul className="flex flex-col gap-3">
              {view.alsoNoticed.map((card) => (
                <li key={card.factId ?? card.label} className="contents">
                  <FactCard orgId={orgId} card={card} wide />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>

      {/* Still missing + finish */}
      <div className="flex flex-col gap-9">
        <section aria-labelledby="missing-heading" className="flex flex-col gap-3">
          <div className="flex items-start gap-3">
            <BrandMark />
            <h2 id="missing-heading" className="font-heading text-foreground">
              {view.missingLabels.length > 0
                ? `Still missing: ${view.missingLabels.join(", ")}`
                : "Nothing left to add"}
            </h2>
          </div>
          <p className="text-foreground">
            Type or say any of them below, one at a time. If you don&rsquo;t have one, just
            tell us.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled
              title="Coming soon"
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "px-5",
              )}
            >
              I&rsquo;ll provide them
            </button>
            <button
              type="button"
              onClick={() => setFinished(true)}
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "px-5")}
            >
              Finish without these
            </button>
          </div>
        </section>

        {/* Composer (rendered per the design; gap-filling is a deferred slice) */}
        <div
          aria-hidden="true"
          className="flex items-center gap-3 rounded-md border border-foreground bg-card px-3.5 py-3 opacity-60"
        >
          <span className="flex-1 text-foreground">Type or speak your answer</span>
          <Mic className="size-[22px] shrink-0 text-foreground" />
          <Send className="size-[22px] shrink-0 text-foreground" />
        </div>
        <div className="flex items-center gap-1.5 text-foreground opacity-60">
          <Paperclip aria-hidden="true" className="size-4" />
          <span>Attach a file</span>
        </div>
      </div>
    </div>
  );
}

function FactCard({
  orgId,
  card,
  wide = false,
}: {
  orgId: string;
  card: ReviewCard;
  wide?: boolean;
}) {
  const [state, setState] = useState<CardState>(
    card.state === "confirmed" ? "confirmed" : "found",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isMissing = card.state === "missing";
  const isConfirmed = state === "confirmed";

  async function confirm() {
    if (card.factId === null) return;
    setState("confirming");
    setErrorMsg(null);
    try {
      const body = new FormData();
      body.set("factId", card.factId);
      body.set("decision", "confirm");
      const res = await fetch(
        `/org/${encodeURIComponent(orgId)}/company/facts/review`,
        {
          method: "POST",
          body,
          credentials: "same-origin",
          headers: { "x-requested-with": "fetch" },
        },
      );
      const data: { ok?: boolean; error?: string } = await res
        .json()
        .catch(() => ({}) as { ok?: boolean; error?: string });
      if (data.ok) {
        setState("confirmed");
        return;
      }
      setState("error");
      setErrorMsg(ERROR_MESSAGES[data.error ?? ""] ?? "Something went wrong.");
    } catch {
      setState("error");
      setErrorMsg("Something went wrong. Please try again.");
    }
  }

  // A confirmable (found draft) card leads with a confirm control; a confirmed one shows
  // the checkmark; a missing one is a quiet dashed placeholder.
  const canConfirm = !isMissing && !isConfirmed && card.factId !== null;

  return (
    <article
      className={cn(
        "flex flex-col justify-between gap-2 rounded-lg border px-4 py-3.5",
        isMissing
          ? "border-dashed border-foreground text-foreground/70"
          : "border-foreground bg-card",
        wide ? "w-full" : "h-full min-h-[8.75rem]",
      )}
    >
      <div className="flex items-center gap-2">
        {canConfirm ? (
          <button
            type="button"
            onClick={confirm}
            disabled={state === "confirming"}
            aria-label={`Confirm ${card.label}`}
            className="shrink-0 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {state === "confirming" ? (
              <Loader2 aria-hidden="true" className="size-[22px] animate-spin" />
            ) : (
              <Circle aria-hidden="true" className="size-[22px] text-foreground/60" />
            )}
          </button>
        ) : isConfirmed ? (
          <CheckCircle2
            aria-label="Confirmed"
            role="img"
            className="size-[22px] shrink-0 text-foreground"
          />
        ) : null}
        <h4 className="font-heading min-w-0 flex-1 text-foreground">{card.label}</h4>
      </div>

      <p className={cn(isMissing ? "text-foreground/70" : "text-foreground")}>
        {isMissing ? "Not found yet" : card.value}
      </p>

      {errorMsg ? (
        <p role="alert" className="text-small text-destructive">
          {errorMsg}
        </p>
      ) : null}

      <SourceChip source={card.source ?? "your sources"} />
    </article>
  );
}

function BrandMark() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/mission-scout-mark.svg"
      alt=""
      width={50}
      height={50}
      className="size-[50px] shrink-0"
    />
  );
}

function SavedConfirmation({ missingCount }: { missingCount: number }) {
  return (
    <section
      aria-labelledby="saved-heading"
      className="flex flex-col gap-3"
      role="status"
    >
      <div className="flex items-start gap-3">
        <BrandMark />
        <h2 id="saved-heading" className="font-heading text-foreground">
          Your organization profile is saved
        </h2>
      </div>
      <p className="text-foreground">
        Any facts you confirmed are saved to your organization profile and will shape your
        scans.{" "}
        {missingCount > 0
          ? "You can fill in what\u2019s still missing any time from the Company page."
          : ""}
      </p>
    </section>
  );
}
