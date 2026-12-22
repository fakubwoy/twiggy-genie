import { config } from "dotenv";
import path from "node:path";
import { readDataset, seedDataset } from "../src/db/dataset";
import { getDb } from "../src/db/client";
import * as fixtures from "../tests/helpers/fixtures";

config({ path: ".env.local" });

// npm run db:seed                  the contest dataset from DATASET_DIR
// npm run db:seed -- --fixtures    the tiny catalogue the tests use (CI, or no dataset at hand)
async function main() {
  if (process.argv.includes("--fixtures")) {
    await seedDataset(getDb(), fixtures);
    console.log(`Seeded the test catalogue: ${fixtures.restaurants.length} restaurants, ${fixtures.dishes.length} dishes`);
    process.exit(0);
  }
  const dir = path.resolve(process.env.DATASET_DIR ?? "../dataset/twiggy_genie_v1");
  const data = await readDataset(dir);
  await seedDataset(getDb(), data);
  console.log(`Seeded ${data.restaurants.length} restaurants and ${data.dishes.length} dishes from ${dir}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
