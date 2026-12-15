// Seeds the ten Company Simulation companies.
//
//   npx tsx scripts/seed-simulation.ts            # add missing companies only
//   npx tsx scripts/seed-simulation.ts --overwrite # also reset seeded ones to the file
//
// Uses DIRECT_URL (or DATABASE_URL), like prisma.config.ts. Safe to re-run.

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { seedSimulationCompanies } from "../lib/simulation/seed";

async function main() {
  const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Set DIRECT_URL or DATABASE_URL.");
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const host = new URL(url).host;
    console.log(`Seeding simulation companies on ${host}...`);
    console.log(await seedSimulationCompanies(db, { overwrite: process.argv.includes("--overwrite") }));
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
