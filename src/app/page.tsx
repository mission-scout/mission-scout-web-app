import { connection } from "next/server";

// Placeholder landing page. The real marketing/app shell is built with the first
// UI feature (cloned from the approved Figma frames), not invented here.
//
// Rendered per request (await connection) so the strict nonce-based CSP can stamp
// a fresh nonce onto Next's scripts; a prerendered static shell could not carry
// one (requirements ADR-0044; see docs/adr/0014). instant = false exempts this
// blocking route from Cache Components' instant-navigation validation.
export const instant = false;

export default async function Home() {
  await connection();
  return (
    <main className="flex min-h-full flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Mission Scout</h1>
      <p className="max-w-md text-muted-foreground">
        Find the right partners, funders, sponsors, and customers for your nonprofit.
      </p>
      <p className="text-sm text-muted-foreground">The application is being set up.</p>
    </main>
  );
}
