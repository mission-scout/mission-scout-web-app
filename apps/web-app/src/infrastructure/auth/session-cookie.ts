// Infrastructure: the single source of truth for how the BFF session cookie is
// written. Both the per-request server client (server-client.ts) and the proxy
// session refresh (update-session.ts) pass this one constant as @supabase/ssr's
// `cookieOptions`, so the session cookie can never be hardened on one path and left
// weaker on the other (docs/adr/0004, docs/adr/0005).
//
// This realizes ADR-0004's "opaque `__Host-` session cookie" decision:
//   - name: the `__Host-` prefix — a cookie so named is accepted by the browser ONLY
//     when it is Secure, has Path=/, and carries NO Domain attribute, and it is then
//     locked to the exact host that set it. A sibling or parent subdomain cannot set
//     or overwrite it, which is defence in depth against session fixation/injection
//     on top of HttpOnly + SameSite. @supabase/ssr uses this as the cookie's base
//     name (replacing its default `sb-<ref>-auth-token`); chunk suffixes (`.0`, `.1`)
//     append to the end, so every chunk still begins with `__Host-`.
//   - httpOnly: not reachable by page JS, so a token cannot be stolen via XSS.
//   - secure: HTTPS only (browsers treat localhost as a secure context).
//   - sameSite=lax: not sent on cross-site requests (CSRF defence in depth) while
//     still allowed on the top-level return from Google.
//   - path=/ and no Domain: both required by the `__Host-` prefix.
//
// The three `__Host-` preconditions (Secure, Path=/, no Domain) are all set here and
// nowhere overridden (there is no browser Supabase client and no Domain is set), so
// the prefix is honoured. Changing the name invalidates any cookie written under the
// old name: an existing session must sign in again once, which is expected.
export const SESSION_COOKIE_OPTIONS = {
  name: "__Host-ms-auth",
  httpOnly: true,
  secure: true,
  sameSite: "lax" as const,
  path: "/",
};
