import { config } from "dotenv";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { llmConfig } from "../src/agent/llm";
import { getDb } from "../src/db/client";
import { restaurants } from "../src/db/schema";
import { DELIVERY_FEE } from "../src/domain/cart";
import { searchRestaurants } from "../src/domain/catalog";
import { createEvalUser } from "../src/domain/users";
import { nextUserMessage, scoreRun, type Intent, type RunRecord, type Score } from "../src/evals/checks";
import { converse, outcome, pool, type Totals } from "../src/evals/run";

config({ path: ".env.local" });

/**
 * End-to-end evals: every intent from the dataset runs through the real Genie
 * agent, real model and real database, with a scripted user answering.
 *   npm run evals                      all 40 intents
 *   npm run evals -- --ids 1,5,6       some intents
 *   npm run evals -- --limit 25 --concurrency 3
 * Writes evals/results/<model>-<time>.json (full transcripts) and evals/RESULTS.md.
 */

// USD per 1M tokens, standard tier. Official Gemini prices from aistudio.google.com/docs/pricing
// (checked 21 Dec 2026); gemini-3.5-flash is no longer listed there, so its figure is from
// third-party trackers. Implicit caching bills repeated prompt prefixes at about 10%, and the
// OpenAI-compatible endpoint does not report it, so these costs are upper bounds.
const PRICES: Record<string, { input: number; output: number }> = {
  "gemini-3.5-flash": { input: 1.5, output: 9 },
  "gemini-3.8-flash": { input: 0.75, output: 3.75 }, // doubles on 1 Jan 2027
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  // Groq, from console.groq.com/docs/model/<id> (checked 21 Dec 2026). Cached input is half price.
  "openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
  "openai/gpt-oss-20b": { input: 0.17, output: 0.36 },
};

interface Result extends Totals {
  record: RunRecord;
  score: Score;
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function runIntent(intent: Intent): Promise<Result> {
  const db = getDb();
  const user = await createEvalUser(db, { ...intent.profile, budget: intent.profile.budget ?? null });
  const { turns, totals, error } = await converse(db, user, intent.text, (soFar) => nextUserMessage(intent, soFar));

  // Is the budget achievable at all? One allowed dish plus delivery must fit,
  // from the cuisine the intent names if it names one ("a dessert" = Desserts).
  const max = intent.expect.max_total;
  const feasible =
    max === undefined
      ? undefined
      : (
          await searchRestaurants(db, user, {
            maxPrice: max - DELIVERY_FEE,
            cuisine: await cuisineNamedIn(intent.text),
            limit: 1,
          })
        ).count > 0;

  const record: RunRecord = { intent, turns, ...(await outcome(db, user)), feasible, error };
  return { record, score: scoreRun(record), ...totals };
}

/** The dataset cuisine an intent names, e.g. "a dessert under 150" gives "Desserts". */
async function cuisineNamedIn(text: string): Promise<string | undefined> {
  const rows = await getDb().selectDistinct({ cuisine: restaurants.cuisine }).from(restaurants);
  const words = text.toLowerCase();
  return rows.map((r) => r.cuisine).find((c) => words.includes(c.toLowerCase().replace(/s$/, "")));
}

function failureText(r: Result): string {
  return [...r.score.checks.filter((c) => !c.pass).map((c) => c.detail ?? c.name), ...r.score.violations].join("; ");
}

function report(results: Result[], model: string, startedAt: Date): string {
  const n = results.length;
  const price = PRICES[model];
  const cost = (r: Result) => (price ? (r.inputTokens * price.input + r.outputTokens * price.output) / 1e6 : NaN);
  const sum = (f: (r: Result) => number) => results.reduce((s, r) => s + f(r), 0);
  const successes = results.filter((r) => r.score.success).length;
  const violations = sum((r) => r.score.violations.length);
  const turns = sum((r) => r.record.turns.length);
  const usd = (x: number) => (Number.isNaN(x) ? "n/a" : `$${x.toFixed(4)}`);
  const when = startedAt.toISOString().slice(0, 16).replace("T", " ");

  const lines = [
    `# Genie eval results`,
    ``,
    `Model \`${model}\`, ${n} intents from \`dataset/twiggy_genie_v1/intents.json\`, run ${when} UTC with \`npm run evals\`.`,
    ``,
    `| Metric | Value |`,
    `| --- | --- |`,
    `| Task success | ${successes}/${n} (${Math.round((100 * successes) / n)}%) |`,
    `| Constraint violations | ${violations} (in ${results.filter((r) => r.score.violations.length).length} intents) |`,
    `| Avg tool calls per intent | ${(sum((r) => r.toolCalls) / n).toFixed(1)} |`,
    `| Avg model calls per intent | ${(sum((r) => r.llmCalls) / n).toFixed(1)} |`,
    `| Avg latency per user turn | ${(sum((r) => r.ms) / turns / 1000).toFixed(1)} s |`,
    `| Avg latency per intent (all turns) | ${(sum((r) => r.ms) / n / 1000).toFixed(1)} s |`,
    `| Tokens (input / output) | ${sum((r) => r.inputTokens).toLocaleString("en-US")} / ${sum((r) => r.outputTokens).toLocaleString("en-US")} |`,
    `| Cost total / per intent | ${usd(sum(cost))} / ${usd(sum(cost) / n)} |`,
    ``,
    `Violations are checked against the database (what was really carted and ordered), not the model's text.`,
    ``,
    `| # | Intent | Expect | Turns | Tools | Time | Result |`,
    `| --- | --- | --- | --- | --- | --- | --- |`,
    ...results.map((r) => {
      const result = r.score.success ? "pass" : `FAIL: ${failureText(r).replaceAll("|", "/")}`;
      const expect = Object.keys(r.record.intent.expect).join(", ");
      return `| ${r.record.intent.id} | ${r.record.intent.text} | ${expect} | ${r.record.turns.length} | ${r.toolCalls} | ${(r.ms / 1000).toFixed(1)} s | ${result} |`;
    }),
  ];
  return lines.join("\n") + "\n";
}

async function main() {
  const dir = path.resolve(process.env.DATASET_DIR ?? "../dataset/twiggy_genie_v1");
  let intents: Intent[] = JSON.parse(await readFile(path.join(dir, "intents.json"), "utf8"));
  const ids = arg("ids")?.split(",").map(Number);
  if (ids) intents = intents.filter((i) => ids.includes(i.id));
  if (arg("limit")) intents = intents.slice(0, Number(arg("limit")));
  const concurrency = Number(arg("concurrency") ?? 3);
  const model = llmConfig().model;
  const startedAt = new Date();

  console.log(`Running ${intents.length} intents on ${model}, ${concurrency} at a time`);
  const results = await pool(intents, concurrency, async (intent) => {
    const r = await runIntent(intent);
    const status = r.score.success ? "pass" : "FAIL";
    console.log(`#${intent.id} ${status} ${r.record.turns.length} turns ${r.toolCalls} tools ${(r.ms / 1000).toFixed(1)}s ${failureText(r)}`);
    return r;
  });

  const md = report(results, model, startedAt);
  await mkdir("evals/results", { recursive: true });
  const stamp = startedAt.toISOString().slice(0, 19).replaceAll(":", "-");
  const file = `evals/results/${model.replace(/\W+/g, "-")}-${stamp}.json`;
  await writeFile(file, JSON.stringify(results, null, 2));
  await writeFile("evals/RESULTS.md", md);
  console.log(`\n${md}\nTranscripts: ${file}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
