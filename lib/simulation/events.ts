import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

// Funnel analytics for the Company Simulation (SimulationEvent). Recording
// never breaks the learner's action: failures are logged and ignored.

export const SIM_EVENTS = [
  "onboarding_company_step",
  "company_previewed",
  "company_chosen",
  "company_switched",
  "interview_completed",
  "hired",
  "first_task_submitted",
  "standup_posted",
  "mail_replied",
  "level_completed",
] as const;
export type SimEventName = (typeof SIM_EVENTS)[number];

export async function recordSimEvent(name: SimEventName, data: { userId?: string | null; companyId?: string | null; props?: Record<string, unknown> } = {}) {
  try {
    await getPrisma().simulationEvent.create({
      data: { name, userId: data.userId ?? null, companyId: data.companyId ?? null, props: (data.props ?? undefined) as Prisma.InputJsonValue | undefined },
    });
  } catch (error) {
    console.error("simulation event not recorded", name, error);
  }
}
