import Link from "next/link";
import { Suspense } from "react";
import { GenieChat } from "@/components/genie/genie-chat";
import { Chai, Chilli, CurryLeaf, Handi, Jamun } from "@/components/food-art";
import { LandingDemo } from "@/components/landing-demo";
import { currentUser } from "@/lib/current-user";

export default function Home() {
  return (
    <Suspense fallback={<main id="main" className="page" />}>
      <HomeContent />
    </Suspense>
  );
}

async function HomeContent() {
  const user = await currentUser();
  if (user) {
    return (
      <main id="main" className="page wide">
        <GenieChat user={user} />
      </main>
    );
  }
  return (
    <main id="main" className="page">
      <section className="landing">
        <div>
          <p className="eyebrow">Food, by conversation</p>
          <h1>Tell Genie you&apos;re hungry.</h1>
          <p className="lede">
            Say what you feel like eating. Genie searches restaurants in your city, builds the cart, shows you a preview
            and orders only after you say yes.
          </p>
          <div className="actions">
            <Link href="/signup" className="button">
              Create an account
            </Link>
            <Link href="/login" className="button ghost">
              Sign in
            </Link>
          </div>
          <ul className="proof">
            <li>
              <span className="icon guard">⛨</span>
              Your diet and allergies are enforced by the app, not just the AI
            </li>
            <li>
              <span className="icon steps">●</span>
              Every search and cart change is shown as it happens
            </li>
            <li>
              <span className="icon yes">✓</span>
              Nothing is ordered without your yes
            </li>
          </ul>
        </div>
        <div className="demo-stage">
          <LandingDemo />
          <div className="floaters" aria-hidden>
            <Handi size={116} className="f-handi bob" style={{ "--i": 0 } as React.CSSProperties} />
            <Chilli size={66} className="f-chilli bob" style={{ "--i": 1 } as React.CSSProperties} />
            <Chai size={84} className="f-chai bob" style={{ "--i": 2 } as React.CSSProperties} />
            <Jamun size={92} className="f-jamun bob" style={{ "--i": 3 } as React.CSSProperties} />
            <CurryLeaf size={66} className="f-leaf bob" style={{ "--i": 4 } as React.CSSProperties} />
          </div>
        </div>
      </section>
      <p className="hint footer-note">
        Developers: the same eight tools are an MCP server at <code>/mcp</code> (Streamable HTTP, Bearer token from your
        profile).
      </p>
    </main>
  );
}
