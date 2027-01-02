import { checkBotId } from "botid/server";
import type { BotVerdict } from "@/domain/security/bot-policy";

// The ONLY place the `botid` vendor is imported (repo ADR-0035, dependency rule).
// It maps Vercel BotID's server result onto the pure domain `BotVerdict`, so the
// route handlers and the `isBotBlocked` policy depend on our interface, not the
// vendor's types. BotID needs the Vercel request context and an OIDC token, so it
// only evaluates real traffic on Vercel; off-Vercel (local dev, CI, any other host)
// it returns a human/bypassed verdict, which `isBotBlocked` correctly does not block.

/** Ask BotID whether the current request is automated, as a pure domain verdict. */
export async function detectBot(): Promise<BotVerdict> {
  try {
    const result = await checkBotId();
    return {
      isBot: result.isBot,
      isVerifiedBot: result.isVerifiedBot ?? false,
      verifiedBotName: result.verifiedBotName ?? null,
      bypassed: result.bypassed ?? false,
    };
  } catch (error) {
    // BotID itself failed (an outage or runtime error). Fail OPEN, not closed:
    // blocking here would take sign-in and org-creation down for EVERYONE during a
    // BotID outage — the same self-lock-out the policy is built to avoid — while the
    // edge WAF, the rate-limit, and the user-agent blocklist still protect these
    // endpoints. Surface it for ops (report), then treat the request as un-evaluated.
    console.error(
      `botid: verdict check failed (${
        error instanceof Error ? `${error.name}: ${error.message}` : "unknown"
      })`,
    );
    return {
      isBot: false,
      isVerifiedBot: false,
      verifiedBotName: null,
      bypassed: true,
    };
  }
}
