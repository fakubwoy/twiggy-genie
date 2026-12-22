import type { Metadata, Viewport } from "next";
import { Anek_Latin, Rozha_One } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { InkFilter } from "@/components/food-art";
import { LampIcon } from "@/components/icons";
import { UserNav } from "@/components/user-nav";
import "./globals.css";

// Both faces come from Indian type designers. Anek Latin (Ek Type) is the UI
// text; Rozha One, a high-contrast display face with Devanagari roots, is only
// for headings, the brand and order totals.
const ui = Anek_Latin({
  variable: "--font-ui",
  subsets: ["latin"],
});

const display = Rozha_One({
  variable: "--font-display",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Railway sets RAILWAY_PUBLIC_DOMAIN; social cards need absolute URLs.
  metadataBase: new URL(
    process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : "http://localhost:3000",
  ),
  title: { default: "Twiggy Genie: order food by chatting", template: "%s | Twiggy Genie" },
  description:
    "Tell Genie what you feel like eating. It searches restaurants, builds your cart and orders only after you say yes. Your diet and allergies are enforced by the app.",
  applicationName: "Twiggy Genie",
  openGraph: { type: "website", siteName: "Twiggy Genie", locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

// Browser chrome matches the page in both colour schemes; the composer sits above the iOS home bar.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f3ea" },
    { media: "(prefers-color-scheme: dark)", color: "#111a15" },
  ],
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${ui.variable} ${display.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <InkFilter />
        <header className="site-header">
          <Link href="/" className="brand">
            <span className="brand-badge">
              <LampIcon size={18} />
            </span>
            Twiggy <b>Genie</b>
          </Link>
          {/* The header is static; only the signed-in part waits for the session cookie. */}
          <Suspense fallback={<nav className="nav" />}>
            <UserNav />
          </Suspense>
        </header>
        {children}
        <footer className="site-footer">
          <p>
            A demo for AccioJob India AI Open. Restaurants and orders are simulated: nothing is charged or
            delivered.
          </p>
          <nav aria-label="About this project">
            <Link href="/evals">How Genie is tested</Link>
            <a href="https://github.com/fakubwoy/twiggy-genie">Source on GitHub</a>
          </nav>
        </footer>
      </body>
    </html>
  );
}
