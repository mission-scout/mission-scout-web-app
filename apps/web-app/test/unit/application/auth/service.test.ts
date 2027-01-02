import { describe, it, expect } from "vitest";
import { ok, err, type Result } from "@/domain/result";
import { AuthService } from "@/application/auth/service";
import { GOOGLE_ISSUER } from "@/application/auth/identity-policy";
import type {
  AuthGateway,
  OAuthRedirect,
  BrokeredIdentity,
  GatewayError,
} from "@/application/auth/gateway";

const ISSUER = GOOGLE_ISSUER;

function brokered(overrides: Partial<BrokeredIdentity> = {}): BrokeredIdentity {
  return {
    issuer: ISSUER,
    subject: "google-subject-123",
    email: "person@example.org",
    emailVerified: true,
    ...overrides,
  };
}

/** A fake gateway that records what it was called with and returns preset results. */
class RecordingGateway implements AuthGateway {
  lastCallbackUrl?: string;
  lastCode?: string;
  signedOut = false;

  constructor(
    private readonly results: {
      begin: Result<OAuthRedirect, GatewayError>;
      complete: Result<BrokeredIdentity, GatewayError>;
      signOut: Result<void, GatewayError>;
    },
  ) {}

  beginSignIn(callbackUrl: string): Promise<Result<OAuthRedirect, GatewayError>> {
    this.lastCallbackUrl = callbackUrl;
    return Promise.resolve(this.results.begin);
  }

  completeSignIn(code: string): Promise<Result<BrokeredIdentity, GatewayError>> {
    this.lastCode = code;
    return Promise.resolve(this.results.complete);
  }

  signOut(): Promise<Result<void, GatewayError>> {
    this.signedOut = true;
    return Promise.resolve(this.results.signOut);
  }
}

function gatewayWith(
  over: Partial<{
    begin: Result<OAuthRedirect, GatewayError>;
    complete: Result<BrokeredIdentity, GatewayError>;
    signOut: Result<void, GatewayError>;
  }> = {},
): RecordingGateway {
  return new RecordingGateway({
    begin: ok({ url: "https://accounts.google.com/o/oauth2/v2/auth?x=1" }),
    complete: ok(brokered()),
    signOut: ok(undefined),
    ...over,
  });
}

describe("AuthService.beginSignIn", () => {
  it("forwards the callback URL and returns the provider URL", async () => {
    const gw = gatewayWith();
    const r = await new AuthService(gw, ISSUER).beginSignIn(
      "https://app.example/auth/callback?next=/leads",
    );
    expect(gw.lastCallbackUrl).toBe(
      "https://app.example/auth/callback?next=/leads",
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.url).toContain("accounts.google.com");
  });

  it("returns a gateway failure to begin", async () => {
    const svc = new AuthService(
      gatewayWith({ begin: err("provider-unavailable") }),
      ISSUER,
    );
    const r = await svc.beginSignIn("https://app.example/auth/callback");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("provider-unavailable");
  });
});

describe("AuthService.completeSignIn", () => {
  it("exchanges the code and applies the identity policy on success", async () => {
    const gw = gatewayWith();
    const r = await new AuthService(gw, ISSUER).completeSignIn("auth-code-xyz");
    expect(gw.lastCode).toBe("auth-code-xyz");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.key).toBe(`${ISSUER}|google-subject-123`);
  });

  it("returns a gateway exchange failure unchanged", async () => {
    const svc = new AuthService(
      gatewayWith({ complete: err("exchange-failed") }),
      ISSUER,
    );
    const r = await svc.completeSignIn("bad-code");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("exchange-failed");
  });

  it("refuses an unverified email even when the exchange succeeds", async () => {
    const svc = new AuthService(
      gatewayWith({ complete: ok(brokered({ emailVerified: false })) }),
      ISSUER,
    );
    const r = await svc.completeSignIn("code");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("email-unverified");
  });

  it("refuses an identity from an unexpected issuer", async () => {
    const svc = new AuthService(
      gatewayWith({ complete: ok(brokered({ issuer: "https://evil.example" })) }),
      ISSUER,
    );
    const r = await svc.completeSignIn("code");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("issuer-mismatch");
  });
});

describe("AuthService.safeDestination", () => {
  it("keeps a local path", () => {
    expect(new AuthService(gatewayWith(), ISSUER).safeDestination("/leads")).toBe(
      "/leads",
    );
  });

  it("replaces an off-site destination with the app root", () => {
    expect(
      new AuthService(gatewayWith(), ISSUER).safeDestination(
        "https://evil.example/leads",
      ),
    ).toBe("/");
  });
});

describe("AuthService.signOut", () => {
  it("ends the session through the gateway", async () => {
    const gw = gatewayWith();
    const r = await new AuthService(gw, ISSUER).signOut();
    expect(gw.signedOut).toBe(true);
    expect(r.ok).toBe(true);
  });
});
