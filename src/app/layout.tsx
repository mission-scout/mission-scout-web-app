import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Hanken_Grotesk, Lexend } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

// Headings: Hanken Grotesk (used at weight 700). Body: Lexend (weight 400).
// Both are variable fonts loaded through next/font (self-hosted, preconnected,
// no layout shift), exposed as CSS variables the theme maps to Tailwind's
// font-heading / font-sans. A system fallback keeps text readable if a font
// fails to load (graceful degradation). See ADR-0012.
const hankenGrotesk = Hanken_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

const lexend = Lexend({
  variable: "--font-body",
  subsets: ["latin"],
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
});

export const metadata: Metadata = {
  title: "Mission Scout",
  description:
    "Find the right partners, funders, sponsors, and customers for your nonprofit.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${hankenGrotesk.variable} ${lexend.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        {/* Vercel Web Analytics (repo ADR-0027). Rendered ONLY on Vercel production:
            the /_vercel/insights script exists only on a Vercel deployment, so off
            Vercel (local dev and the CI e2e run, which serve the prod build over plain
            HTTP) it 404s as text/plain and the browser logs a CSP/MIME violation. On
            Vercel production it loads same-origin via next/script, which Next stamps
            with the per-request CSP nonce, so the strict-dynamic policy allows it with
            no change to script-src or connect-src (both stay 'self'). VERCEL_ENV is a
            runtime server var, read here per request. */}
        {process.env.VERCEL_ENV === "production" && <Analytics />}
      </body>
    </html>
  );
}
