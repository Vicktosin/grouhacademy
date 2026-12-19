import { z } from "zod";

import { trackFamily, type TrackFamily } from "@/lib/simulation/tracks";

// The editable detail of a simulation company (SimulationCompany.profile).
// Written in Sabirole's own words from public job descriptions and product
// pages; never long copies of a job description.

export const SCENARIO_GROUPS = ["tech", "growth", "automation", "assistant", "security"] as const;
export type ScenarioGroup = (typeof SCENARIO_GROUPS)[number];

export function scenarioGroup(family: TrackFamily): ScenarioGroup {
  if (family === "frontend" || family === "backend" || family === "wordpress") return "tech";
  if (family === "marketing" || family === "content") return "growth";
  if (family === "automation") return "automation";
  if (family === "security") return "security";
  return "assistant";
}

export const groupForTrack = (trackName: string) => scenarioGroup(trackFamily(trackName));

/** Grading-emphasis tags; tracks.ts tags each competency with these. */
export const EMPHASIS_TAGS = ["communication", "customer", "quality", "engineering", "reliability", "correctness", "security", "compliance", "data", "growth", "commercial", "speed", "scale", "developer", "inclusion", "ownership"] as const;

const text = (max: number) => z.string().trim().min(1).max(max);
const list = (max: number, each = 300) => z.array(text(each)).max(max);
const byGroup = <T extends z.ZodTypeAny>(item: T) => z.object(Object.fromEntries(SCENARIO_GROUPS.map((group) => [group, item.optional()])) as Record<ScenarioGroup, z.ZodOptional<T>>);

export const incidentSchema = z.object({ title: text(160), body: text(1200), group: z.enum(SCENARIO_GROUPS).optional() });

export const companyProfileSchema = z.object({
  description: text(600),
  products: list(12),
  customers: list(10),
  teams: list(12),
  tools: byGroup(list(12, 80)),
  values: list(10),
  workStyle: text(600),
  interviewStyle: text(600),
  interviewProbes: list(10),
  emphasis: z.array(z.enum(EMPHASIS_TAGS)).max(8),
  vocabulary: list(20, 60),
  metrics: list(12, 120),
  /** Business problems behind tasks, per kind of track. */
  scenarios: byGroup(list(8, 400)),
  /** The practical or case question in the hiring interview. */
  caseQuestions: byGroup(text(500)),
  incidents: z.array(incidentSchema).max(12),
  /** Hand-written briefs for flagship tasks, by curriculum key. */
  taskOverrides: z
    .record(z.string().max(120), z.object({ businessProblem: text(800).optional(), customer: text(200).optional(), deliverable: text(800).optional() }))
    .optional(),
});

export type CompanyProfile = z.infer<typeof companyProfileSchema>;
export type Incident = z.infer<typeof incidentSchema>;

export type CompanySeed = {
  slug: string;
  name: string;
  region: "Nigeria" | "Global";
  sector: string;
  tagline: string;
  accentColor: string;
  sourceUrls: string[];
  profile: CompanyProfile;
};

export function parseCompanyProfile(value: unknown): CompanyProfile | null {
  const parsed = companyProfileSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export const DEFAULT_NOTICE =
  "This is a SabiRole training simulation based on public information about {company}'s products and services. People, teams, assignments and events in the simulation are fictional, not descriptions of the company's internal operations. This is not employment with {company}, and {company} has not endorsed it.";

export function noticeFor(company: { name: string; noticeText?: string | null }) {
  return (company.noticeText?.trim() || DEFAULT_NOTICE).replaceAll("{company}", company.name);
}

/** The simulated work-email domain: always on Sabirole's own domain. */
export const SIM_EMAIL_ROOT = "sim.sabirole.com";
export const simDomain = (slug: string) => `${slug}.${SIM_EMAIL_ROOT}`;
export const isSimAddress = (address: string) => /^[a-z0-9._-]+@[a-z0-9-]+\.sim\.sabirole\.com$/i.test(address.trim());
