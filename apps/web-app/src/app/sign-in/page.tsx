import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { GoogleSignInButton } from "@/components/google-sign-in-button";
import type { CompleteSignInError } from "@/application/auth/service";

export const metadata: Metadata = {
  title: "Sign in",
};

type SignInParams = Promise<{ error?: string; next?: string }>;

// Friendly, non-leaking messages for the reasons the auth routes can redirect
// back with. Typed against the route/service error codes (plus the callback's
// "missing_code" and the BotID refusal "bot_detected") so adding a new code forces
// a message here; unknown codes still fall back to a generic message so we never
// reflect a raw internal reason.
const ERROR_MESSAGES: Record<
  CompleteSignInError | "missing_code" | "bot_detected",
  string
> = {
  missing_code: "Sign-in didn't complete. Please try again.",
  "exchange-failed": "We couldn't finish signing you in. Please try again.",
  "no-session": "We couldn't finish signing you in. Please try again.",
  "provider-unavailable":
    "Google sign-in is temporarily unavailable. Please try again in a moment.",
  "email-unverified":
    "Your Google account's email isn't verified. Verify it with Google, then try again.",
  "issuer-mismatch": "We couldn't verify your Google identity. Please try again.",
  malformed: "We couldn't verify your Google identity. Please try again.",
  bot_detected:
    "We couldn't verify your request came from a real browser. Make sure JavaScript is enabled, then try again.",
};

function errorMessage(code: string | undefined): string | null {
  if (code === undefined) return null;
  if (Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)) {
    return ERROR_MESSAGES[code as keyof typeof ERROR_MESSAGES];
  }
  return "Something went wrong signing you in. Please try again.";
}

// The page renders per request (await connection, below) so the strict nonce-based
// CSP can stamp a fresh nonce onto Next's scripts (requirements ADR-0044; see
// docs/adr/0014). These async islands still isolate the per-request searchParams
// reads behind Suspense, so the error and the preserved destination fill in cleanly.

async function SignInError({ params }: { params: SignInParams }) {
  const { error } = await params;
  const message = errorMessage(error);
  if (message === null) return null;
  return (
    <div
      role="alert"
      className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      {message}
    </div>
  );
}

// Reads the preserved post-sign-in destination per request and hands it to the
// client button, which carries it on the fetch to /auth/signin (the route sanitizes
// it to a local path before use). Isolated behind Suspense like the error island.
async function SignInAction({ params }: { params: SignInParams }) {
  const { next } = await params;
  return (
    <GoogleSignInButton next={typeof next === "string" ? next : undefined} />
  );
}

// instant = false: a blocking route (Cache Components). The whole page renders per
// request so the strict nonce CSP can stamp the nonce onto Next's own scripts.
export const instant = false;

export default async function SignInPage({
  searchParams,
}: {
  searchParams: SignInParams;
}) {
  await connection();
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="text-sm font-semibold tracking-wide text-muted-foreground uppercase">
            Mission Scout
          </p>
          <h1 className="mt-3 text-2xl font-semibold text-foreground">
            Sign in to Mission Scout
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Use your Google account to continue.
          </p>
        </div>

        <Suspense fallback={null}>
          <SignInError params={searchParams} />
        </Suspense>

        <Suspense fallback={<GoogleSignInButton />}>
          <SignInAction params={searchParams} />
        </Suspense>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Google is the only way to sign in. We never see your Google password.
        </p>
      </div>
    </main>
  );
}
