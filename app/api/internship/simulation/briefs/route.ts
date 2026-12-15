import { requireSimulationLearner } from "@/lib/simulation/api";
import { briefsFor, isHired, learnerTasks } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";

// GET ?taskId=: the company briefs for the learner's tasks (or one task),
// shown above each task's instructions and in the Practice Lab.

export async function GET(request: Request) {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { state, userId, preview } = auth;
  if (!state.simulation || !state.company || !isHired(state.simulation.status)) return Response.json({ briefs: null });
  const taskId = new URL(request.url).searchParams.get("taskId");
  const tasks = (await learnerTasks(userId, preview)).filter((task) => !taskId || task.id === taskId);
  const briefs = await briefsFor(state, tasks);
  return Response.json({ company: { name: state.company.name, accentColor: state.company.accentColor }, briefs: Object.fromEntries(briefs) });
}
