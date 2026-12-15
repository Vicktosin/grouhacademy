import { getPrisma } from "@/lib/prisma";
import { requireSimulationLearner } from "@/lib/simulation/api";
import { isHired, learnerTasks, readinessFor, syncCompetencyScores } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";

// GET: the competency readiness report and the learner's portfolio of
// finished work, framed as Sabirole simulation work.

export async function GET() {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { state, userId, preview } = auth;
  const sim = state.simulation;
  if (!sim || !state.company || !state.role || !isHired(sim.status)) return Response.json({ hired: false });
  const tasks = await learnerTasks(userId, preview);
  await syncCompetencyScores(state, tasks);
  const report = await readinessFor(state);
  const titles = new Map(tasks.map((task) => [task.id, task.title]));
  const certificate = await getPrisma().internshipCertificate.findFirst({ where: { applicationId: state.application!.id, revokedAt: null }, select: { certificateNumber: true } });
  return Response.json({
    hired: true,
    company: { name: state.company.name, accentColor: state.company.accentColor },
    role: { title: state.role.title, readinessBar: state.role.readinessBar },
    interviewScore: sim.interviewScore,
    report: report && { ...report, rows: report.rows.map((row) => ({ ...row, tasks: row.taskIds.map((id) => ({ id, title: titles.get(id) ?? "Earlier task" })) })) },
    portfolio: tasks
      .filter((task) => task.status === "Passed")
      .map((task) => ({ id: task.id, title: task.title, scoreLabel: task.scoreLabel, weekLabel: task.weekLabel, framing: `Sabirole simulation work, modelled on ${state.company!.name}` })),
    certificateNumber: certificate?.certificateNumber ?? null,
  });
}
