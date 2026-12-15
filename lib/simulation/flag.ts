import { getPrisma } from "@/lib/prisma";

// The Company Simulation feature flag (PlatformSettings.companySimulationMode):
//   OFF      today's experience; every simulation screen is hidden
//   PREVIEW  only admins' "Experience as intern" accounts see it, to verify
//            the whole journey on production before anyone else does
//   ON       every learner
// Turning it back to OFF is the rollback: nothing is deleted.

export const SIMULATION_MODES = ["OFF", "PREVIEW", "ON"] as const;
export type SimulationMode = (typeof SIMULATION_MODES)[number];

export const isSimulationMode = (value: unknown): value is SimulationMode => SIMULATION_MODES.includes(value as SimulationMode);

export async function simulationMode(): Promise<SimulationMode> {
  const settings = await getPrisma().platformSettings.findUnique({ where: { id: "singleton" }, select: { companySimulationMode: true } });
  return isSimulationMode(settings?.companySimulationMode) ? settings.companySimulationMode : "OFF";
}

/** Whether this learner sees the simulation (null userId: a signed-out visitor). */
export async function simulationEnabledFor(userId: string | null) {
  const mode = await simulationMode();
  if (mode === "ON") return true;
  if (mode === "OFF" || !userId) return false;
  const user = await getPrisma().user.findUnique({ where: { id: userId }, select: { isPreview: true } });
  return Boolean(user?.isPreview);
}

/** The public page: only when every learner can choose a company. */
export async function simulationPublic() {
  return (await simulationMode()) === "ON";
}
