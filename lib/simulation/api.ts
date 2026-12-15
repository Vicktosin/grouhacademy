import { requireInternshipWorkspace } from "@/lib/internship-access";
import { isPreviewSession } from "@/lib/route-guards";
import { loadSimulation } from "@/lib/simulation/server";

// For the simulation's learner APIs: a paid intern with the feature on.
// Each learner only ever reaches their own simulation (it's looked up from
// their own user id, never from an id in the request).

export async function requireSimulationLearner() {
  const access = await requireInternshipWorkspace();
  if ("response" in access) return access;
  const state = await loadSimulation(access.userId);
  if (!state) return { response: Response.json({ error: "Company Simulation isn't available yet." }, { status: 404 }) };
  return { userId: access.userId, state, preview: await isPreviewSession() };
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const str = (value: unknown, max = 2000) => (typeof value === "string" ? value.trim().slice(0, max) : "");
