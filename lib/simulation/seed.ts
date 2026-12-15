import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { SIMULATION_COMPANIES } from "@/data/simulation-companies";
import { companyProfileSchema } from "@/lib/simulation/profile";

// Seeds the simulation companies. Safe to run any number of times: a
// company that already exists is left exactly as it is (admins may have
// edited it), unless `overwrite` is set for that run.

export async function seedSimulationCompanies(db: PrismaClient, options: { overwrite?: boolean } = {}) {
  let created = 0;
  let updated = 0;
  let kept = 0;
  for (const [index, seed] of SIMULATION_COMPANIES.entries()) {
    const profile = companyProfileSchema.parse(seed.profile) as unknown as Prisma.InputJsonValue;
    const data = {
      name: seed.name,
      region: seed.region,
      sector: seed.sector,
      tagline: seed.tagline,
      accentColor: seed.accentColor,
      profile,
      sourceUrls: seed.sourceUrls,
      sortOrder: index,
    };
    const existing = await db.simulationCompany.findUnique({ where: { slug: seed.slug }, select: { id: true } });
    if (!existing) {
      await db.simulationCompany.create({ data: { slug: seed.slug, ...data } });
      created++;
    } else if (options.overwrite) {
      await db.simulationCompany.update({ where: { slug: seed.slug }, data });
      updated++;
    } else {
      kept++;
    }
  }
  return { created, updated, kept };
}
