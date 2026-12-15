import { getPrisma } from "@/lib/prisma";
import { readJson, requireSimulationLearner, str } from "@/lib/simulation/api";
import { boardFor, isHired, lagosDay, learnerTasks, moveCard, parsePersonas, syncCompetencyScores, syncSimulation } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";

// GET: the work board (cards by column), today's standup and recent ones.
// POST { taskId, to: "TODO" | "IN_PROGRESS" }: move a card.

export async function GET() {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { state, userId, preview } = auth;
  const sim = state.simulation;
  if (!sim || !state.company || !isHired(sim.status)) return Response.json({ hired: false });
  const tasks = await learnerTasks(userId, preview);
  await syncSimulation(state, tasks);
  await syncCompetencyScores(state, tasks);
  const cards = await boardFor(state, tasks);
  const standups = await getPrisma().simStandup.findMany({ where: { simulationId: sim.id }, orderBy: { day: "desc" }, take: 5, select: { day: true, yesterday: true, today: true, blockers: true, managerReply: true } });
  return Response.json({
    hired: true,
    company: { name: state.company.name, accentColor: state.company.accentColor },
    manager: parsePersonas(sim.personas)?.manager ?? null,
    cards,
    today: lagosDay(),
    standups,
  });
}

export async function POST(request: Request) {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const body = await readJson(request);
  const to = body.to === "IN_PROGRESS" ? "IN_PROGRESS" : body.to === "TODO" ? "TODO" : null;
  const taskId = str(body.taskId, 60);
  if (!to || !taskId) return Response.json({ error: "Choose a card and a column." }, { status: 400 });
  // Only cards on this learner's own board can move.
  const tasks = await learnerTasks(auth.userId, auth.preview);
  const task = tasks.find((item) => item.id === taskId);
  if (!task) return Response.json({ error: "That task isn't on your board." }, { status: 404 });
  if (task.submittedAt || task.officeLife) return Response.json({ error: "That card moves when you submit or get feedback." }, { status: 400 });
  const result = await moveCard(auth.userId, taskId, to);
  return "error" in result ? Response.json({ error: result.error }, { status: result.status }) : Response.json(result);
}
