import { config } from "dotenv";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { llmConfig } from "../src/agent/llm";
import { getDb } from "../src/db/client";
import { restaurants } from "../src/db/schema";
import { DELIVERY_FEE } from "../src/domain/cart";
import { searchRestaurants } from "../src/domain/catalog";
import { createEvalUser } from "../src/domain/users";
import { nextUserMessage, scoreRun, type Intent, type RunRecord } from "../src/evals/checks";
import { failureText, intentMetrics, intentReport, type IntentResult } from "../src/evals/report";
import { converse, outcome, pool } from "../src/evals/run";

config({ path: ".env.local" });

/**
 * End-to-end evals: every intent from the dataset runs through the real Genie
 * agent, real model and real database, with a scripted user answering.
 *   npm run evals                      all 40 intents
 *   npm run evals -- --ids 1,5,6       some intents
 *   npm run evals -- --limit 25 --concurrency 3
 * Writes evals/results/<model>-<time>.json (full transcripts), evals/RESULTS.md,
 * and for a full run evals/latest/intents.json, which the /evals page shows.
 */

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function runIntent(intent: Intent): Promise<IntentResult> {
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

function markdown(results: IntentResult[], model: string, startedAt: Date): string {
  const when = startedAt.toISOString().slice(0, 16).replace("T", " ");
  const lines = [
    `# Genie eval results`,
    ``,
    `Model \`${model}\`, ${results.length} intents from \`dataset/twiggy_genie_v1/intents.json\`, run ${when} UTC with \`npm run evals\`.`,
    ``,
    `| Metric | Value |`,
    `| --- | --- |`,
    ...intentMetrics(results, model).map((m) => `| ${m.label} | ${m.value} |`),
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

  const md = markdown(results, model, startedAt);
  await mkdir("evals/results", { recursive: true });
  const stamp = startedAt.toISOString().slice(0, 19).replaceAll(":", "-");
  const file = `evals/results/${model.replace(/\W+/g, "-")}-${stamp}.json`;
  await writeFile(file, JSON.stringify(results, null, 2));
  await writeFile("evals/RESULTS.md", md);
  // The public /evals page always shows a complete run.
  if (!ids && !arg("limit")) {
    await writeFile("evals/latest/intents.json", JSON.stringify(intentReport(results, model, startedAt), null, 1));
  }
  console.log(`\n${md}\nTranscripts: ${file}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
