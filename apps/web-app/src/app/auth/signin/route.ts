import { NextResponse, type NextRequest } from "next/server";
import { isErr } from "@/domain/result";
import { authServiceForRequest } from "@/infrastructure/auth/service-factory";
import { detectBot } from "@/infrastructure/security/bot-detection";
import { isBotBlocked } from "@/domain/security/bot-policy";

// Begin Google sign-in. A same-origin fetch POST (the sign-in button; CSRF-checked
// in the proxy, bot-checked here) starts the OIDC flow server-side and RETURNS the
// provider URL as JSON so the client can navigate the top window to Google — a fetch
// cannot itself follow a cross-origin redirect into a navigation. The post-sign-in
// destination is sanitized to a local path before it is round-tripped through the
// callback (open-redirect defence). BotID guards this mutation entry point before any
// work runs; no legitimate bot signs a user in, so any detected bot is refused
// (repo ADR-0035). JS is required here, which BotID mandates and OAuth sign-in
// already implies.
export async function POST(request: NextRequest): Promise<Response> {
  if (isBotBlocked(await detectBot())) {
    return NextResponse.json({ error: "bot_detected" }, { status: 403 });
  }

  const { origin } = new URL(request.url);
  const form = await request.formData();
  const requested = form.get("next");
  const nextParam = typeof requested === "string" ? requested : null;

  const service = await authServiceForRequest();
  const safeNext = service.safeDestination(nextParam);
  const callbackUrl = `${origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;

  const started = await service.beginSignIn(callbackUrl);
  if (isErr(started)) {
    return NextResponse.json({ error: started.error }, { status: 502 });
  }
  return NextResponse.json({ url: started.value.url }, { status: 200 });
}
