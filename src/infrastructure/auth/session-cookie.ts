// Infrastructure: the single source of truth for how the BFF session cookie is
// written. Both the per-request server client (server-client.ts) and the proxy
// session refresh (update-session.ts) use this one constant, so the session cookie
// can never be hardened on one path and left weaker on the other (docs/adr/0004,
// docs/adr/0005). HttpOnly (not reachable by page JS), Secure (HTTPS only; browsers
// treat localhost as a secure context), SameSite=Lax (not sent cross-site — CSRF
// defence in depth — while still allowed on the top-level return from Google),
// Path=/.
export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
};
