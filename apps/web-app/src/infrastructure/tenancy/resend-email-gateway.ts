import { ok, err, type Result } from "@/domain/result";
import type {
  EmailGateway,
  EmailGatewayError,
  InvitationEmail,
} from "@/application/tenancy/email-gateway";

// Infrastructure: the Resend adapter implementing the EmailGateway port (repo
// ADR-0025). The API key and From address live only in server-side environment
// variables and are never exposed to the browser. Sending is best-effort and never
// throws: a missing configuration is "not-configured" and any send failure (non-2xx,
// network error, or timeout) is "send-failed", so a delivery problem degrades to "the
// admin copies or resends the link" rather than stranding the invite. The call has a
// bounded timeout (Week 4: "decide how long to wait, and what to do when a call
// fails"). Covered by a contract test against the Resend sandbox, not unit coverage.

const RESEND_ENDPOINT = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 10_000;

interface ResendConfig {
  readonly apiKey: string;
  readonly from: string;
}

function readResendConfig(): ResendConfig | null {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM;
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

function renderText(email: InvitationEmail): string {
  return [
    `You have been invited to join ${email.orgName} on Mission Scout as ${email.role}.`,
    "",
    "Sign in with Google using this link to accept:",
    email.inviteUrl,
    "",
    "If you did not expect this invitation, you can ignore this email.",
  ].join("\n");
}

export class ResendEmailGateway implements EmailGateway {
  async sendInvitationEmail(
    email: InvitationEmail,
  ): Promise<Result<void, EmailGatewayError>> {
    const config = readResendConfig();
    if (config === null) return err("not-configured");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
    try {
      const response = await fetch(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: config.from,
          to: email.to,
          subject: `You're invited to ${email.orgName} on Mission Scout`,
          text: renderText(email),
        }),
        signal: controller.signal,
      });
      return response.ok ? ok(undefined) : err("send-failed");
    } catch {
      // Network error or timeout abort: report, do not throw (best-effort).
      return err("send-failed");
    } finally {
      clearTimeout(timer);
    }
  }
}
