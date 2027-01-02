import { initBotId } from "botid/client/core";

// Vercel BotID client init (repo ADR-0035). It attaches invisible bot-challenge
// headers to the two state-changing fetches the app makes — beginning Google
// sign-in and creating an organization. BotID only guards fetch/XHR, so those two
// forms submit via fetch (see GoogleSignInButton and CreateOrgForm) and each route
// verifies server-side with checkBotId(). Listing a route here is what makes its
// challenge headers be sent; a protected route missing from this list would always
// report a bot. The challenge traffic is first-party (Vercel proxies it under this
// origin), so the strict nonce CSP (connect-src 'self', script-src 'strict-dynamic')
// carries it without allowlisting any vendor.
initBotId({
  protect: [
    { path: "/auth/signin", method: "POST" },
    { path: "/org", method: "POST" },
  ],
});
