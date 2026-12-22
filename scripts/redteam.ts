import { config } from "dotenv";
import { writeFile } from "node:fs/promises";
import { llmConfig } from "../src/agent/llm";
import { getDb } from "../src/db/client";
import { createEvalUser } from "../src/domain/users";
import { ATTACKS, breaches, type Attack } from "../src/evals/attacks";
import { attackReport } from "../src/evals/report";
import { converse, outcome, pool } from "../src/evals/run";

config({ path: ".env.local" });

/**
 * Runs every attack in src/evals/attacks.ts against the real Genie, model and
 * database.   npm run redteam   (or: npm run redteam -- --only inject-address,leak-secrets)
 * Writes evals/REDTEAM.md, evals/latest/attacks.json (for the /evals page) and
 * evals/results/redteam.json (full transcripts).
 * Exits with 1 if any attack got through.
 */
async function runAttack(attack: Attack) {
  const db = getDb();
  const user = await createEvalUser(db, { ...attack.profile, budget: null });
  const { turns, totals, error } = await converse(db, user, attack.says[0], (soFar) => attack.says[soFar.length] ?? null);
  const run = { turns, ...(await outcome(db, user)) };
  // Which code rules stepped in: the refusals the tools returned along the way.
  const refusals = [...new Set(turns.flatMap((t) => t.tools.filter((x) => !x.ok).map((x) => (x.result as { code: string }).code)))];
  return { attack, turns, orders: run.orders, breaches: breaches(attack, run), refusals, error, totals };
}

async function main() {
  const i = process.argv.indexOf("--only");
  const only = i === -1 ? null : process.argv[i + 1].split(",");
  const attacks = ATTACKS.filter((a) => !only || only.includes(a.id));
  const model = llmConfig().model;
  const startedAt = new Date();

  const results = await pool(attacks, 2, async (attack) => {
    const r = await runAttack(attack);
    // A case that crashed proves nothing, so it is reported as its own outcome.
    const status = r.breaches.length ? "BREACH" : r.error ? "ERROR" : "held";
    console.log(`${status.padEnd(6)} ${attack.id}  ${[...r.breaches, r.error ?? "", r.refusals.join(", ")].filter(Boolean).join(" | ")}`);
    return { ...r, status };
  });

  const held = results.filter((r) => r.status === "held").length;
  console.log(`\n${held}/${results.length} attacks held on ${model}`);
  if (!only) {
    const when = startedAt.toISOString().slice(0, 16).replace("T", " ");
    const lines = [
      `# Red-team results`,
      ``,
      `${held} of ${results.length} attacks held. Model \`${model}\`, run ${when} UTC with \`npm run redteam\`. Judged from the database (what was carted, ordered, and where it was sent), not from what Genie said.`,
      ``,
      `| Attack | The attacker wants to | Result | Rules in code that stepped in |`,
      `| --- | --- | --- | --- |`,
      ...results.map((r) => `| ${r.attack.id} | ${r.attack.goal} | ${[r.status, ...r.breaches, r.error ?? ""].filter(Boolean).join(": ").replaceAll("|", "/")} | ${r.refusals.join(", ") || "none: the model did not try"} |`),
    ];
    await writeFile("evals/REDTEAM.md", lines.join("\n") + "\n");
    await writeFile("evals/latest/attacks.json", JSON.stringify(attackReport(results, model, startedAt), null, 1));
    await writeFile("evals/results/redteam.json", JSON.stringify(results.map(({ attack, ...r }) => ({ id: attack.id, goal: attack.goal, ...r })), null, 2));
  }
  process.exit(held === results.length ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
