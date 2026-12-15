import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { REAL_USER } from "@/lib/real-user";
import { companyProfileSchema } from "@/lib/simulation/profile";
import { SIM_EVENTS } from "@/lib/simulation/events";
import { simulationMode } from "@/lib/simulation/flag";

// The admin view of the Company Simulation: the flag, companies, the funnel
// and how learners are doing at each company and track.

export const companyInputSchema = z.object({
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,40}$/, "Slug: 2-40 lowercase letters, numbers or dashes."),
  name: z.string().trim().min(2).max(80),
  region: z.string().trim().min(2).max(40),
  sector: z.string().trim().min(2).max(80),
  tagline: z.string().trim().min(10).max(240),
  accentColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Accent colour: a hex colour like #1C1D52."),
  noticeText: z.string().trim().max(800).nullable().optional(),
  sourceUrls: z.array(z.string().trim().url().max(400)).max(12),
  lastReviewedAt: z.string().datetime().nullable().optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  active: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
  profile: companyProfileSchema,
});
export type CompanyInput = z.infer<typeof companyInputSchema>;

export function companyData(input: CompanyInput) {
  return {
    name: input.name,
    region: input.region,
    sector: input.sector,
    tagline: input.tagline,
    accentColor: input.accentColor,
    noticeText: input.noticeText?.trim() || null,
    sourceUrls: input.sourceUrls,
    lastReviewedAt: input.lastReviewedAt ? new Date(input.lastReviewedAt) : null,
    active: input.active,
    ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
    profile: input.profile as unknown as Prisma.InputJsonValue,
  };
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

export async function simulationOverview() {
  const prisma = getPrisma();
  const since = new Date(Date.now() - 30 * 86400000);
  const [mode, companies, simulations, events, events30] = await Promise.all([
    simulationMode(),
    prisma.simulationCompany.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.userSimulation.findMany({
      where: { user: REAL_USER },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        userId: true,
        applicationId: true,
        companyId: true,
        status: true,
        interviewScore: true,
        interviewAttempts: true,
        createdAt: true,
        hiredAt: true,
        user: { select: { name: true, email: true } },
        application: { select: { program: { select: { name: true } }, level: { select: { name: true } } } },
        _count: { select: { messages: { where: { direction: "OUT" } }, standups: true } },
      },
    }),
    prisma.simulationEvent.groupBy({ by: ["name"], _count: { _all: true }, where: { OR: [{ userId: null }, { user: REAL_USER }] } }),
    prisma.simulationEvent.groupBy({ by: ["name"], _count: { _all: true }, where: { createdAt: { gte: since }, OR: [{ userId: null }, { user: REAL_USER }] } }),
  ]);

  // Task outcomes for learners in a simulation (accepted vs changes requested).
  const userIds = [...new Set(simulations.map((sim) => sim.userId))];
  const submissions = userIds.length
    ? await prisma.taskSubmission.groupBy({ by: ["userId", "status"], _count: { _all: true }, where: { userId: { in: userIds } } })
    : [];
  const byUser = new Map<string, { accepted: number; rejected: number; total: number }>();
  for (const row of submissions) {
    const entry = byUser.get(row.userId) ?? { accepted: 0, rejected: 0, total: 0 };
    entry.total += row._count._all;
    if (row.status === "ACCEPTED") entry.accepted += row._count._all;
    if (row.status === "REJECTED") entry.rejected += row._count._all;
    byUser.set(row.userId, entry);
  }

  const count = (list: typeof events, name: string) => list.find((row) => row.name === name)?._count._all ?? 0;
  const funnel = SIM_EVENTS.map((name) => ({ name, all: count(events, name), last30: count(events30, name) }));

  const rows = new Map<string, { company: string; track: string; learners: number; hired: number; withPlan: number; completed: number; scoreSum: number; scored: number; submissions: number; accepted: number; rejected: number; replies: number; standups: number }>();
  const nameOf = new Map(companies.map((company) => [company.id, company.name]));
  for (const sim of simulations) {
    const key = `${sim.companyId}|${sim.application.program.name}`;
    const row = rows.get(key) ?? { company: nameOf.get(sim.companyId) ?? "?", track: sim.application.program.name, learners: 0, hired: 0, withPlan: 0, completed: 0, scoreSum: 0, scored: 0, submissions: 0, accepted: 0, rejected: 0, replies: 0, standups: 0 };
    row.learners++;
    if (sim.status === "HIRED" || sim.status === "COMPLETED") row.hired++;
    if (sim.status === "HIRED_WITH_PLAN") row.withPlan++;
    if (sim.status === "COMPLETED") row.completed++;
    if (sim.interviewScore !== null) {
      row.scoreSum += sim.interviewScore;
      row.scored++;
    }
    const tasks = byUser.get(sim.userId);
    if (tasks) {
      row.submissions += tasks.total;
      row.accepted += tasks.accepted;
      row.rejected += tasks.rejected;
    }
    row.replies += sim._count.messages;
    row.standups += sim._count.standups;
    rows.set(key, row);
  }

  return {
    mode,
    funnel,
    companies: companies.map((company) => ({ ...company, learners: simulations.filter((sim) => sim.companyId === company.id).length })),
    breakdown: [...rows.values()]
      .map((row) => ({
        company: row.company,
        track: row.track,
        learners: row.learners,
        hired: row.hired,
        withPlan: row.withPlan,
        completed: row.completed,
        avgInterview: row.scored ? Math.round(row.scoreSum / row.scored) : null,
        submissions: row.submissions,
        acceptRate: pct(row.accepted, row.accepted + row.rejected),
        revisionRate: pct(row.rejected, row.submissions),
        replies: row.replies,
        standups: row.standups,
      }))
      .sort((a, b) => b.learners - a.learners),
    learners: simulations.slice(0, 200).map((sim) => ({
      id: sim.id,
      applicationId: sim.applicationId,
      name: sim.user.name ?? sim.user.email,
      email: sim.user.email,
      companyId: sim.companyId,
      company: nameOf.get(sim.companyId) ?? "?",
      track: sim.application.program.name,
      level: sim.application.level.name,
      status: sim.status,
      interviewScore: sim.interviewScore,
      createdAt: sim.createdAt,
    })),
  };
}
