import type { Metadata } from "next";
import { Geist, Geist_Mono, Young_Serif } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { LampIcon } from "@/components/icons";
import { UserNav } from "@/components/user-nav";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The serif is only for headings, the brand and order totals.
const display = Young_Serif({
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
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${display.variable}`}>
      <body>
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
