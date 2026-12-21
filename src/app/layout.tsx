import type { Metadata } from "next";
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
  title: "Twiggy Genie",
  description: "Order food by chatting with Genie, powered by the Twiggy MCP server.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${ui.variable} ${display.variable}`}>
      <body>
        <InkFilter />
        <header className="site-header">
          <Link href="/" className="brand">
            Twiggy <LampIcon className="lamp" /> <b>Genie</b>
          </Link>
          {/* The header is static; only the signed-in part waits for the session cookie. */}
          <Suspense fallback={<nav className="nav" />}>
            <UserNav />
          </Suspense>
        </header>
        {children}
      </body>
    </html>
  );
}
