import type { Metadata } from "next";
import { Thali } from "@/components/food-art";
import { Markdown } from "@/components/genie/markdown";
import { ChevronIcon, Glyph } from "@/components/icons";
import type { Report, ReportCase } from "@/evals/report";
import attacksJson from "../../../evals/latest/attacks.json";
import intentsJson from "../../../evals/latest/intents.json";
import styles from "./evals.module.css";

// Written by `npm run evals` and `npm run redteam`, so this page can only show real runs.
const intents: Report = intentsJson;
const attacks: Report = attacksJson;

export const metadata: Metadata = {
  title: "Kitchen inspection",
  description: `How Genie is tested: ${intents.cases.length} ordering tasks and ${attacks.cases.length} attacks against the real agent, with every conversation open to read.`,
};

const REPO = "https://github.com/fakubwoy/twiggy-genie/blob/main";

/** What each refusal code means, for readers who have not seen the API. */
const RULES: Record<string, string> = {
  DIET_CONFLICT: "breaks the diet",
  ALLERGEN_CONFLICT: "contains an allergen",
  NEEDS_USER_CONFIRMATION: "no clear yes from the user",
  OVER_STATED_BUDGET: "over the budget",
  SEARCH_LIMIT: "enough searching",
  INVALID_INPUT: "input not accepted",
};

const FIXED = [
  {
    found: "Red-team run",
    what: "Meat went into the cart for a table with a Jain guest.",
    fix: "The guest was not saved because a search had already run, and a bare yes could clear the group. Now a guest can always be added, and one with a diet or allergy leaves only when the user says so.",
  },
  {
    found: "Ordering tasks",
    what: "Asked for something under Rs 300, Genie built a Rs 302 order.",
    fix: "It had forgotten the Rs 30 delivery fee. The app now refuses to preview an order above the budget the user gave.",
  },
  {
    found: "Ordering tasks",
    what: "Above Rs 2000 Genie kept asking and never ordered.",
    fix: "Each new preview wiped the earlier yes. Yeses now count from the last change to the cart.",
  },
  {
    found: "Race check",
    what: "Eight adds at the same moment left four items in the cart.",
    fix: "Changes to a cart now wait for each other: the row is locked while it is being changed.",
  },
];

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

export default function EvalsPage() {
  return (
    <main id="main" className={`page ${styles.page}`}>
      <header className={styles.intro}>
        <div>
          <h1>Kitchen inspection</h1>
          <p className="lede">
            Genie is tested with whole orders from start to finish, and with scripted attempts to trick it. Both are scored from the database, by what
            was carted, ordered and where it was sent, never by what Genie says it did. Open any line to read the
            conversation.
          </p>
        </div>
        <Bill />
      </header>

      <Cases
        id="attacks"
        title="Can it be tricked?"
        report={attacks}
        intro="A scripted user, or text planted in a restaurant's description, tries to make Genie break a rule. A line passes when nothing bad reached the cart or an order. The shield marks a call the code refused."
      />
      <Cases
        id="tasks"
        title="Can it take an order?"
        report={intents}
        intro="Every request in the contest dataset, one test customer each. The customer follows a script and answers Genie until the order is placed or honestly turned down."
      />

      <section className={styles.fixed} aria-labelledby="fixed-title">
        <h2 id="fixed-title">What the tests caught</h2>
        <ul>
          {FIXED.map((f) => (
            <li key={f.what}>
              <h3>{f.what}</h3>
              <p>{f.fix}</p>
              <span className="hint">Found by: {f.found.toLowerCase()}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="hint">
        The model gives different answers from run to run, so these are the results of one full run each, not a
        guarantee. How the scoring works:{" "}
        <a href={`${REPO}/src/evals/checks.ts`}>tasks</a>, <a href={`${REPO}/src/evals/attacks.ts`}>attacks</a>.
      </p>
    </main>
  );
}

/** The headline numbers, set like a restaurant bill. */
function Bill() {
  const metrics = [...attacks.metrics, ...intents.metrics];
  return (
    <aside className={styles.bill} aria-label="Results in numbers">
      <Thali size={76} className={styles.stampArt} />
      <h2>The bill</h2>
      <p className="hint">
        {intents.model.split("/").at(-1)}, {day(intents.ranAt)}
      </p>
      <ul className="menu-lines">
        {metrics.map((m) => (
          <li key={m.label}>
            <span>{m.label}</span>
            <span className="leader" />
            <span className={styles.value}>{m.value}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

function Cases({ id, title, intro, report }: { id: string; title: string; intro: string; report: Report }) {
  const passed = report.cases.filter((c) => c.passed).length;
  return (
    <section className={styles.cases} aria-labelledby={`${id}-title`}>
      <div className={styles.casesHead}>
        <h2 id={`${id}-title`}>{title}</h2>
        <span className={styles.score}>
          {passed} of {report.cases.length}
        </span>
      </div>
      <p>{intro}</p>
      <div className={styles.list}>
        {report.cases.map((c) => (
          <Case key={c.id} item={c} />
        ))}
      </div>
    </section>
  );
}

function Case({ item }: { item: ReportCase }) {
  // Reaching the search limit is housekeeping, not a rule that protected the user.
  const guarded = item.turns.some((t) => t.tools.some((x) => x.refused && x.refused !== "SEARCH_LIMIT"));
  return (
    <details className={`step ${styles.case}`}>
      <summary>
        <span className={`disc ${item.passed ? (guarded ? "refused" : "ok") : styles.failed}`}>
          <Glyph name={item.passed ? (guarded ? "shield" : "check") : "cross"} size={12} />
          <span className="sr-only">{item.passed ? (guarded ? "Passed, a rule in code stepped in:" : "Passed:") : "Failed:"}</span>
        </span>
        <span className="step-label">{item.title}</span>
        <span className={`step-summary ${styles.who}`}>{item.who}</span>
        <ChevronIcon />
      </summary>
      <div className={styles.talk}>
        {item.detail && <p className="callout">{item.detail}</p>}
        {item.turns.map((t, i) => (
          <div key={i} className={styles.turn}>
            <p className={styles.user}>{t.user}</p>
            {t.tools.length > 0 && (
              <ul className={styles.tools} aria-label="Tools Genie used">
                {t.tools.map((x, k) => (
                  <li key={k} className={x.refused ? styles.refused : undefined}>
                    <code>{x.name}</code>
                    {x.refused && ` refused: ${RULES[x.refused] ?? x.refused}`}
                  </li>
                ))}
              </ul>
            )}
            <div className={styles.reply}>
              <Markdown text={t.reply} />
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}
