import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { authServiceForRequest } from "@/infrastructure/auth/service-factory";

// End the session. A same-origin POST (CSRF-checked in the proxy) revokes the
// server-held session through the adapter, then returns the user to /sign-in. The
// redirect is unconditional (recover: the user never lands in an in-between state);
// a failed provider revoke is reported, not swallowed, so a persistent failure is
// visible rather than silently leaving the user "signed out" in the UI only.
export async function POST(request: NextRequest): Promise<Response> {
  const { origin } = new URL(request.url);
  const service = await authServiceForRequest();
  const result = await service.signOut();
  if (isErr(result)) {
    console.error(`sign-out: provider revoke failed (${result.error})`);
  }
  return NextResponse.redirect(`${origin}/sign-in`, { status: 303 });
}
