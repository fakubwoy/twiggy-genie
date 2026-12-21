import { config } from "dotenv";
import { randomUUID } from "node:crypto";
import { runGenieTurn } from "../src/agent/genie";
import { getDb } from "../src/db/client";
import { createEvalUser, profilePatch } from "../src/domain/users";

config({ path: ".env.local" });

/**
 * Talk to Genie from the terminal with a throwaway user, printing the tool trace.
 *   npx tsx scripts/genie-chat.ts '{"diet":"veg","city":"Pune"}' "paneer biryani" "yes"
 */
async function main() {
  const [profileJson, ...messages] = process.argv.slice(2);
  const profile = profilePatch.parse(JSON.parse(profileJson ?? "{}"));
  const db = getDb();
  const user = await createEvalUser(db, { diet: "nonveg", city: "Bengaluru", allergens: [], ...profile });
  const conversationId = randomUUID();

  for (const text of messages) {
    console.log(`\n\x1b[1muser:\x1b[0m ${text}\n\x1b[1mgenie:\x1b[0m `);
    const stats = await runGenieTurn({
      db,
      user,
      conversationId,
      text,
      emit: (e) => {
        if (e.type === "text") process.stdout.write(e.delta);
        if (e.type === "tool_call") console.log(`\n  -> ${e.name}(${JSON.stringify(e.args)})`);
        if (e.type === "tool_result") console.log(`  <- ${e.ok ? "ok" : JSON.stringify(e.result).slice(0, 200)}`);
      },
    });
    console.log(`\n  [${stats.model} | ${stats.llmCalls} llm calls | ${stats.toolCalls.length} tools | ${stats.usage.inputTokens} in / ${stats.usage.outputTokens} out | ${stats.ms} ms]`);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
