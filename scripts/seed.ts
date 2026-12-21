import { config } from "dotenv";
import path from "node:path";
import { readDataset, seedDataset } from "../src/db/dataset";
import { getDb } from "../src/db/client";

config({ path: ".env.local" });

async function main() {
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
