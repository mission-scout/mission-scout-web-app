import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { authServiceForRequest } from "@/infrastructure/auth/service-factory";

// Complete Google sign-in. The provider returns here (via Supabase) with a one-time
// code; the service exchanges it for a server-held session and applies our identity
// policy (issuer, verified email, issuer+subject linking). On any failure the user
// is sent back to the sign-in page with a reason; on success, to the sanitized
// local destination. The exchange writes the hardened session cookies onto this
// response.
export async function GET(request: NextRequest): Promise<Response> {
  const { origin, searchParams } = new URL(request.url);
  const code = searchParams.get("code");

  const service = await authServiceForRequest();
  const next = service.safeDestination(searchParams.get("next"));

  if (code === null) {
    return NextResponse.redirect(`${origin}/sign-in?error=missing_code`);
  }

  const result = await service.completeSignIn(code);
  if (isErr(result)) {
    return NextResponse.redirect(
      `${origin}/sign-in?error=${encodeURIComponent(result.error)}`,
    );
  }
  return NextResponse.redirect(`${origin}${next}`);
}
