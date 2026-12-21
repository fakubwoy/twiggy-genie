import Link from "next/link";
import { Suspense } from "react";
import { GenieChat } from "@/components/genie/genie-chat";
import { CravingBox } from "@/components/craving-box";
import { Chai, Chilli, CurryLeaf, Handi, Samosa, Scooter } from "@/components/food-art";
import { LandingDemo } from "@/components/landing-demo";
import { currentUser } from "@/lib/current-user";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<main id="main" className="page" />}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}

async function HomeContent({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const user = await currentUser();
  if (user) {
    const { craving } = await searchParams;
    return (
      <main id="main" className="page wide">
        <GenieChat user={user} craving={typeof craving === "string" ? craving.slice(0, 200) : ""} />
      </main>
    );
  }
  return (
    <main id="main" className="page landing">
      <section className="hero">
        <div className="hero-table" aria-hidden>
          <Chai size={72} className="bob" style={{ "--i": 1 } as React.CSSProperties} />
          <Handi size={132} />
          <Samosa size={68} className="bob" style={{ "--i": 2 } as React.CSSProperties} />
        </div>
        <h1>
          Hungry? Just{" "}
          <span className="scribbled">
            say so.
            <svg viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden>
              <path d="M3 9c22-7 38 5 60-1s36-6 58 0 42 4 76-3" />
            </svg>
          </span>
        </h1>
        <p className="lede">
          Twiggy Genie is a food app you talk to. Tell it what you feel like eating and it finds the dish, minds your
          allergies, and never orders until you say yes.
        </p>
        <CravingBox />
        <p className="hint">
          Been here before? <Link href="/login">Sign in</Link>
        </p>
      </section>

      <section className="courses" aria-labelledby="courses-title">
        <h2 id="courses-title">How a meal happens</h2>
        <ol>
          <li className="ticket">
            <Chilli size={64} />
            <h3>You say it</h3>
            <p>
              The way you would tell a friend. <q>Something spicy under 300, and no peanuts.</q> English or Hinglish,
              both work.
            </p>
          </li>
          <li className="ticket">
            <Handi size={64} fire />
            <h3>Genie gets cooking</h3>
            <p>
              It searches restaurants in your city, leaves out anything that breaks your diet or allergies, and shows
              you every step it takes.
            </p>
          </li>
          <li className="ticket">
            <Scooter size={56} />
            <h3>You say yes</h3>
            <p>You see the whole bill first. Only your yes places the order, and then you watch it ride over.</p>
          </li>
        </ol>
      </section>

      <section className="proof-row" aria-labelledby="demo-title">
        <div>
          <h2 id="demo-title">One order, start to finish</h2>
          <LandingDemo />
        </div>
        <aside className="house-rules">
          <CurryLeaf size={44} />
          <h3>House rules</h3>
          <ol>
            <li>Your diet and allergies are checked by the app itself, not left to the AI.</li>
            <li>Every search and every cart change is shown to you as it happens.</li>
            <li>No yes, no order. Above Rs 2000, Genie asks twice.</li>
          </ol>
          <Link href="/signup" className="button">
            Get a table
          </Link>
        </aside>
      </section>

      <p className="hint footer-note">
        Developers: the same eight tools are an MCP server at <code>/mcp</code> (Streamable HTTP, Bearer token from your
        profile).
      </p>
    </main>
  );
}
