import { getPrisma } from "@/lib/prisma";
import { recordSimEvent } from "@/lib/simulation/events";
import { blockerReply } from "@/lib/simulation/mail";
import { readJson, requireSimulationLearner, str } from "@/lib/simulation/api";
import { displayNameFor, isHired, lagosDay, parsePersonas } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// POST { yesterday, today, blockers }: today's standup (one per day). A
// blocker gets a reply from the manager, on the board and in the mailbox.

export async function POST(request: Request) {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { state, userId } = auth;
  const sim = state.simulation;
  if (!sim || !state.company || !isHired(sim.status)) return Response.json({ error: "Get hired first." }, { status: 400 });
  const body = await readJson(request);
  const yesterday = str(body.yesterday, 1000);
  const today = str(body.today, 1000);
  const blockers = str(body.blockers, 1000);
  if (!today) return Response.json({ error: "Say what you're working on today." }, { status: 400 });
  const day = lagosDay();
  const prisma = getPrisma();
  const existing = await prisma.simStandup.findUnique({ where: { simulationId_day: { simulationId: sim.id, day } }, select: { id: true } });
  if (existing) return Response.json({ error: "You've posted today's standup. Post again tomorrow." }, { status: 409 });
  const personas = parsePersonas(sim.personas);
  const you = (await displayNameFor(userId)).first;
  const managerReply = blockers && personas ? await blockerReply(state.company, personas.manager, you, { today, blockers }) : null;
  try {
    await prisma.simStandup.create({ data: { simulationId: sim.id, day, yesterday: yesterday || "-", today, blockers: blockers || null, managerReply } });
  } catch {
    return Response.json({ error: "You've posted today's standup. Post again tomorrow." }, { status: 409 });
  }
  if (managerReply && personas && sim.simEmail) {
    await prisma.simMessage.createMany({
      data: [{ simulationId: sim.id, templateKey: `standup:${day}:blocker`, fromName: personas.manager.name, fromRole: personas.manager.role, fromEmail: personas.manager.email, toEmail: sim.simEmail, subject: `Re: your blocker (${day})`, body: managerReply }],
      skipDuplicates: true,
    });
  }
  await recordSimEvent("standup_posted", { userId, companyId: state.company.id, props: { blocker: Boolean(blockers) } });
  return Response.json({ ok: true, managerReply });
}
