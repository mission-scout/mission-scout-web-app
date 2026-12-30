import { Given, When, Then, setWorldConstructor } from "@cucumber/cucumber";
import assert from "node:assert/strict";
import { isOk, isErr, type Result } from "@/domain/result";
import {
  evaluateSession,
  type SessionClock,
  type SessionExpiry,
} from "@/domain/auth/session";
import {
  evaluateCsrf,
  type CsrfRequest,
  type CsrfRejection,
} from "@/domain/auth/csrf";
import {
  authorize,
  type Role,
  type AuthzDenial,
} from "@/domain/auth/authorization";
import {
  validateIdentity,
  type OidcClaims,
  type ExpectedIdentity,
  type FederatedIdentity,
  type IdentityRejection,
} from "@/domain/auth/identity";
import {
  matchInvitation,
  type Invitation,
  type InvitationRejection,
} from "@/domain/auth/invitation";
import { safeRedirectPath } from "@/domain/auth/redirect";

// Fixed references so scenarios are deterministic.
const NOW = 1_700_000_000_000; // epoch ms
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const TARGET_ORIGIN = "https://app.missionscout.example";
const EXPECTED_IDENTITY: ExpectedIdentity = {
  issuer: "https://accounts.google.com",
  audience: "mission-scout-client-id",
};

function validClaims(overrides: Partial<OidcClaims> = {}): OidcClaims {
  return {
    iss: EXPECTED_IDENTITY.issuer,
    sub: "google-subject-123",
    aud: EXPECTED_IDENTITY.audience,
    exp: NOW / 1000 + HOUR / 1000,
    email: "person@example.org",
    emailVerified: true,
    ...overrides,
  };
}

// Each scenario gets a fresh World, so state never leaks between scenarios.
class AuthWorld {
  sessionClock: SessionClock | null = null;
  sessionResult: Result<SessionClock, SessionExpiry> | null = null;

  csrfRequest: CsrfRequest | null = null;
  csrfResult: Result<"same-origin", CsrfRejection> | null = null;

  role: Role | null = null;
  authzResult: Result<"allowed", AuthzDenial> | null = null;

  claims: OidcClaims | null = null;
  identityResult: Result<FederatedIdentity, IdentityRejection> | null = null;

  invitations: Invitation[] = [];
  inviteResult: Result<Invitation, InvitationRejection> | null = null;

  destination: string | null = null;
  safeDestination: string | null = null;
}
setWorldConstructor(AuthWorld);

// --- Session ---------------------------------------------------------------

Given(
  "a session issued {int} minute(s) ago and last active {int} minute(s) ago",
  function (this: AuthWorld, issuedMin: number, activeMin: number) {
    this.sessionClock = {
      issuedAt: NOW - issuedMin * MINUTE,
      lastActiveAt: NOW - activeMin * MINUTE,
    };
  },
);

Given(
  "a session issued {int} hour(s) ago and last active {int} minute(s) ago",
  function (this: AuthWorld, issuedHrs: number, activeMin: number) {
    this.sessionClock = {
      issuedAt: NOW - issuedHrs * HOUR,
      lastActiveAt: NOW - activeMin * MINUTE,
    };
  },
);

Given(
  "a session whose last activity precedes its issuance",
  function (this: AuthWorld) {
    this.sessionClock = { issuedAt: NOW - MINUTE, lastActiveAt: NOW - 2 * MINUTE };
  },
);

When("the session is evaluated", function (this: AuthWorld) {
  assert.ok(this.sessionClock, "no session clock set");
  this.sessionResult = evaluateSession(this.sessionClock, NOW);
});

Then("the session is valid", function (this: AuthWorld) {
  assert.ok(this.sessionResult && isOk(this.sessionResult), "expected a valid session");
});

Then("the session is rejected as {string}", function (this: AuthWorld, reason: string) {
  assert.ok(this.sessionResult && isErr(this.sessionResult), "expected a rejected session");
  assert.equal(this.sessionResult.error, reason);
});

// --- CSRF ------------------------------------------------------------------

Given(
  "a {string} request with Sec-Fetch-Site {string}",
  function (this: AuthWorld, method: string, site: string) {
    this.csrfRequest = {
      method,
      secFetchSite: site,
      origin: null,
      targetOrigin: TARGET_ORIGIN,
    };
  },
);

Given(
  "a {string} request with no Fetch-Metadata and a null origin",
  function (this: AuthWorld, method: string) {
    this.csrfRequest = {
      method,
      secFetchSite: null,
      origin: null,
      targetOrigin: TARGET_ORIGIN,
    };
  },
);

Given(
  "a {string} request with no Fetch-Metadata from origin {string}",
  function (this: AuthWorld, method: string, origin: string) {
    this.csrfRequest = {
      method,
      secFetchSite: null,
      origin,
      targetOrigin: TARGET_ORIGIN,
    };
  },
);

When("the request's origin is checked", function (this: AuthWorld) {
  assert.ok(this.csrfRequest, "no request set");
  this.csrfResult = evaluateCsrf(this.csrfRequest);
});

Then("the request is allowed", function (this: AuthWorld) {
  assert.ok(this.csrfResult && isOk(this.csrfResult), "expected the request to be allowed");
});

Then("the request is refused as {string}", function (this: AuthWorld, reason: string) {
  assert.ok(this.csrfResult && isErr(this.csrfResult), "expected the request to be refused");
  assert.equal(this.csrfResult.error, reason);
});

// --- Authorization ---------------------------------------------------------

Given("a signed-in {string}", function (this: AuthWorld, role: string) {
  assert.ok(role === "member" || role === "admin", `unknown role: ${role}`);
  this.role = role;
});

When("they attempt to {string}", function (this: AuthWorld, capability: string) {
  assert.ok(this.role, "no role set");
  this.authzResult = authorize(this.role, capability);
});

Then("the action is allowed", function (this: AuthWorld) {
  assert.ok(this.authzResult && isOk(this.authzResult), "expected the action to be allowed");
});

Then("the action is denied", function (this: AuthWorld) {
  assert.ok(this.authzResult && isErr(this.authzResult), "expected the action to be denied");
});

// --- Identity --------------------------------------------------------------

Given("a verified Google identity for our app", function (this: AuthWorld) {
  this.claims = validClaims();
});

Given("a Google identity whose email is unverified", function (this: AuthWorld) {
  this.claims = validClaims({ emailVerified: false });
});

Given("a Google identity from an unexpected issuer", function (this: AuthWorld) {
  this.claims = validClaims({ iss: "https://accounts.evil.example" });
});

Given("a Google identity for a different audience", function (this: AuthWorld) {
  this.claims = validClaims({ aud: "some-other-client" });
});

Given("a Google identity whose token has expired", function (this: AuthWorld) {
  this.claims = validClaims({ exp: NOW / 1000 - 60 });
});

When("the identity is validated", function (this: AuthWorld) {
  assert.ok(this.claims, "no claims set");
  this.identityResult = validateIdentity(this.claims, EXPECTED_IDENTITY, NOW);
});

Then("the identity is accepted", function (this: AuthWorld) {
  assert.ok(
    this.identityResult && isOk(this.identityResult),
    "expected the identity to be accepted",
  );
});

Then("it is linked by issuer and subject", function (this: AuthWorld) {
  assert.ok(this.identityResult && isOk(this.identityResult));
  assert.equal(
    this.identityResult.value.key,
    `${EXPECTED_IDENTITY.issuer}|google-subject-123`,
  );
});

Then("the identity is refused as {string}", function (this: AuthWorld, reason: string) {
  assert.ok(
    this.identityResult && isErr(this.identityResult),
    "expected the identity to be refused",
  );
  assert.equal(this.identityResult.error, reason);
});

// --- Invitation ------------------------------------------------------------

Given("a pending invitation for {string}", function (this: AuthWorld, email: string) {
  this.invitations = [{ email, status: "pending" }];
});

Given(
  "an {string} invitation for {string}",
  function (this: AuthWorld, status: string, email: string) {
    assert.ok(
      status === "accepted" || status === "revoked",
      `unexpected invitation status: ${status}`,
    );
    this.invitations = [{ email, status }];
  },
);

Given("no invitations", function (this: AuthWorld) {
  this.invitations = [];
});

When(
  "{string} signs in with a verified Google email",
  function (this: AuthWorld, email: string) {
    this.inviteResult = matchInvitation(email, this.invitations);
  },
);

Then("membership is activated", function (this: AuthWorld) {
  assert.ok(this.inviteResult && isOk(this.inviteResult), "expected membership to activate");
});

Then("access is refused as {string}", function (this: AuthWorld, reason: string) {
  assert.ok(this.inviteResult && isErr(this.inviteResult), "expected access to be refused");
  assert.equal(this.inviteResult.error, reason);
});

// --- Safe redirect ---------------------------------------------------------

Given("a requested destination {string}", function (this: AuthWorld, dest: string) {
  this.destination = dest;
});

When("the destination is made safe", function (this: AuthWorld) {
  this.safeDestination = safeRedirectPath(this.destination);
});

Then("the destination is {string}", function (this: AuthWorld, expected: string) {
  assert.equal(this.safeDestination, expected);
});
