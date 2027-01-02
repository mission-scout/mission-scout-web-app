import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { authServiceForRequest } from "@/infrastructure/auth/service-factory";

// Begin Google sign-in. A same-origin POST (the sign-in form, CSRF-checked in
// middleware) starts the OIDC flow server-side and redirects the browser to the
// provider URL. The post-sign-in destination is sanitized to a local path before
// it is round-tripped through the callback (open-redirect defence).
export async function POST(request: NextRequest): Promise<Response> {
  const { origin } = new URL(request.url);
  const form = await request.formData();
  const requested = form.get("next");
  const nextParam = typeof requested === "string" ? requested : null;

  const service = await authServiceForRequest();
  const safeNext = service.safeDestination(nextParam);
  const callbackUrl = `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

  const started = await service.beginSignIn(callbackUrl);
  if (isErr(started)) {
    return NextResponse.redirect(
      `${origin}/sign-in?error=${encodeURIComponent(started.error)}`,
      { status: 303 },
    );
  }
  return NextResponse.redirect(started.value.url, { status: 303 });
}
