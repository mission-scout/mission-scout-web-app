import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import type { CompleteSignInError } from "@/application/auth/service";

export const metadata: Metadata = {
  title: "Sign in",
};

type SignInParams = Promise<{ error?: string; next?: string }>;

// Friendly, non-leaking messages for the reasons the auth routes can redirect
// back with. Typed against the route/service error codes (plus the callback's
// "missing_code") so adding a new code forces a message here; unknown codes still
// fall back to a generic message so we never reflect a raw internal reason.
const ERROR_MESSAGES: Record<CompleteSignInError | "missing_code", string> = {
  missing_code: "Sign-in didn't complete. Please try again.",
  "exchange-failed": "We couldn't finish signing you in. Please try again.",
  "no-session": "We couldn't finish signing you in. Please try again.",
  "provider-unavailable":
    "Google sign-in is temporarily unavailable. Please try again in a moment.",
  "email-unverified":
    "Your Google account's email isn't verified. Verify it with Google, then try again.",
  "issuer-mismatch": "We couldn't verify your Google identity. Please try again.",
  malformed: "We couldn't verify your Google identity. Please try again.",
};

function errorMessage(code: string | undefined): string | null {
  if (code === undefined) return null;
  if (Object.prototype.hasOwnProperty.call(ERROR_MESSAGES, code)) {
    return ERROR_MESSAGES[code as keyof typeof ERROR_MESSAGES];
  }
  return "Something went wrong signing you in. Please try again.";
}

/** The Google "G" mark. Decorative: the button's text is the accessible name. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="size-5">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.18a11 11 0 0 0 0 9.86l3.66-2.84Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38Z"
      />
    </svg>
  );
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

async function PreservedDestination({ params }: { params: SignInParams }) {
  const { next } = await params;
  if (typeof next !== "string") return null;
  return <input type="hidden" name="next" value={next} />;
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

        <form method="post" action="/auth/signin">
          <Suspense fallback={null}>
            <PreservedDestination params={searchParams} />
          </Suspense>
          <button
            type="submit"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "h-11 w-full gap-3 text-sm",
            )}
          >
            <GoogleMark />
            Continue with Google
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Google is the only way to sign in. We never see your Google password.
        </p>
      </div>
    </main>
  );
}
