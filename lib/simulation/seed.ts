import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { SIMULATION_COMPANIES } from "@/data/simulation-companies";
import { companyProfileSchema } from "@/lib/simulation/profile";

// Previous source lists shipped with only careers pages (or a generic home
// page). Refresh those exact built-in values on the next seed run, while
// leaving any source list an admin has edited untouched.
const LEGACY_SOURCE_URLS: Record<string, string[]> = {
  paystack: ["https://paystack.com/careers", "https://paystack.com/docs"],
  flutterwave: ["https://flutterwave.com/careers", "https://developer.flutterwave.com"],
  moniepoint: ["https://moniepoint.com/careers"],
  gtbank: ["https://www.gtbank.com"],
  jumia: ["https://group.jumia.com/careers"],
  chowdeck: ["https://chowdeck.com"],
  meta: ["https://www.metacareers.com"],
  google: ["https://www.google.com/about/careers/applications/"],
  salesforce: ["https://careers.salesforce.com"],
  microsoft: ["https://careers.microsoft.com"],
};

const LEGACY_BUILT_IN_PRODUCTS: Record<string, string[]> = {
  moniepoint: ["POS terminals", "Business accounts", "Transfers", "Agent banking", "Business credit", "Mobile app"],
  gtbank: ["Mobile banking app", "USSD banking", "Internet banking", "Cards", "Savings and loans", "Business accounts"],
  chowdeck: ["Customer app", "Vendor app and dashboard", "Rider app", "Grocery and pharmacy delivery", "Promotions"],
  meta: ["Feed", "Messaging", "Business tools", "Ads products", "Creator tools", "Integrity and safety systems"],
  google: ["Search", "Ads", "Cloud", "Analytics", "Workspace", "AI products"],
  salesforce: ["Sales CRM", "Service platform", "Marketing journeys", "Commerce", "Analytics", "Automation tools"],
  microsoft: ["Azure cloud", "AI services", "Microsoft 365", "Power BI", "Security products", "Developer tools"],
};

// Seeds missing simulation companies. Existing admin-edited data is kept;
// exact matches to the previous built-in sources/products are refreshed.
// `overwrite` replaces the full row with the current built-in definition.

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
    const existing = await db.simulationCompany.findUnique({ where: { slug: seed.slug }, select: { id: true, sourceUrls: true, profile: true } });
    if (!existing) {
      await db.simulationCompany.create({ data: { slug: seed.slug, ...data } });
      created++;
    } else if (options.overwrite) {
      await db.simulationCompany.update({ where: { slug: seed.slug }, data });
      updated++;
    } else {
      const refresh: Prisma.SimulationCompanyUpdateInput = {};
      if (JSON.stringify(existing.sourceUrls) === JSON.stringify(LEGACY_SOURCE_URLS[seed.slug]))
        refresh.sourceUrls = seed.sourceUrls;
      const storedProfile = existing.profile && typeof existing.profile === "object" && !Array.isArray(existing.profile)
        ? existing.profile as Record<string, unknown>
        : null;
      const legacyProducts = LEGACY_BUILT_IN_PRODUCTS[seed.slug];
      if (storedProfile && legacyProducts && JSON.stringify(storedProfile.products) === JSON.stringify(legacyProducts))
        refresh.profile = { ...storedProfile, products: seed.profile.products } as Prisma.InputJsonValue;
      if (Object.keys(refresh).length) {
        await db.simulationCompany.update({ where: { slug: seed.slug }, data: refresh });
        updated++;
      } else {
        kept++;
      }
    }
  }
  return { created, updated, kept };
}
