// Application layer: the port for sending transactional email (repo ADR-0025). The
// Resend adapter in src/infrastructure IMPLEMENTS this; the service depends only on
// this interface, so email can be faked in tests and the provider swapped by a new
// adapter. The provider's API key stays server-side in the adapter, never here
// (Week 4: "keep secret keys on the server"). Sending is best-effort — a failure is
// returned as a value, not thrown — because the invite link is also shown to the
// admin to copy or resend (ADR-0025); the invite itself is already committed.

import type { Result } from "@/domain/result";
import type { Role } from "@/domain/auth/authorization";

/** The details a provider needs to render and send an invitation email. */
export interface InvitationEmail {
  /** The normalized recipient address the invite was issued to. */
  readonly to: string;
  /** The inviting organization's name, for the subject and body. */
  readonly orgName: string;
  /** The role the invitee will hold once they accept. */
  readonly role: Role;
  /** The absolute accept-link URL (carries the raw capability token). */
  readonly inviteUrl: string;
}

/** Why an email could not be sent (the adapter maps the provider's errors here). */
export type EmailGatewayError = "not-configured" | "send-failed";

export interface EmailGateway {
  /** Send the invitation email. Never throws; a failure is a returned value. */
  sendInvitationEmail(
    email: InvitationEmail,
  ): Promise<Result<void, EmailGatewayError>>;
}
