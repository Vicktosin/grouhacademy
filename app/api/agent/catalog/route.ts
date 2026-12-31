import { NextResponse } from "next/server";
import { refuseAgent } from "@/lib/agent-leads";
import { getOpenLevels } from "@/lib/internship-levels";
import { TRIAL } from "@/lib/internship-trial";
import { getPrisma } from "@/lib/prisma";

/**
 * Today's tracks, fees, cohorts and trial, so the WhatsApp agent quotes the
 * real ones and never makes any up.
 */
export async function GET(request: Request) {
  const refused = refuseAgent(request);
  if (refused) return refused;
  const prisma = getPrisma();
  const programs = await prisma.internshipProgram.findMany({
    where: { status: "PUBLISHED" },
    select: { id: true, name: true, duration: true, excludeFromSelfPacedAndPools: true },
    orderBy: { createdAt: "asc" },
  });
  const [levels, cohorts] = await Promise.all([
    getOpenLevels(programs.map((program) => program.id)),
    prisma.internshipCohort.findMany({
      where: { startDate: { gt: new Date() } },
      orderBy: { startDate: "asc" },
      select: { programId: true, levelId: true, startDate: true },
    }),
  ]);
  return NextResponse.json(
    {
      trial: TRIAL,
      tracks: programs.map((program) => ({
        name: program.name,
        duration: program.duration,
        trialAvailable: !program.excludeFromSelfPacedAndPools,
        levels: (levels.get(program.id) ?? []).map((level) => ({
          name: level.name,
          fee: level.acceptanceFee,
          nextCohort:
            cohorts
              .find((cohort) => cohort.programId === program.id && cohort.levelId === level.id)
              ?.startDate.toISOString() ?? null,
        })),
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
