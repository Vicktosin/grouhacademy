import { getPrisma } from "@/lib/prisma";
import { recordSimEvent } from "@/lib/simulation/events";
import { GRADED_REPLIES_PER_THREAD, gradeReply, REPLY_LIMIT } from "@/lib/simulation/mail";
import { readJson, requireSimulationLearner, str } from "@/lib/simulation/api";
import { displayNameFor } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// GET: one message and its thread (marks it read).
// POST { body }: reply. The reply always goes back to the colleague who
// wrote the thread: there is no address field, so mail can't leave Sabirole.

async function ownMessage(simulationId: string, id: string) {
  return getPrisma().simMessage.findFirst({ where: { id, simulationId } });
}

async function thread(simulationId: string, rootId: string) {
  return getPrisma().simMessage.findMany({
    where: { simulationId, OR: [{ id: rootId }, { threadId: rootId }] },
    orderBy: { createdAt: "asc" },
    select: { id: true, direction: true, fromName: true, fromRole: true, fromEmail: true, toEmail: true, subject: true, body: true, createdAt: true, grade: true, replyExpected: true },
  });
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const sim = auth.state.simulation;
  const { id } = await params;
  const message = sim ? await ownMessage(sim.id, id) : null;
  if (!sim || !message) return Response.json({ error: "Message not found." }, { status: 404 });
  const rootId = message.threadId ?? message.id;
  await getPrisma().simMessage.updateMany({ where: { simulationId: sim.id, OR: [{ id: rootId }, { threadId: rootId }], direction: "IN", readAt: null }, data: { readAt: new Date() } });
  return Response.json({ rootId, simEmail: sim.simEmail, messages: await thread(sim.id, rootId) });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { state, userId } = auth;
  const sim = state.simulation;
  const { id } = await params;
  const message = sim ? await ownMessage(sim.id, id) : null;
  if (!sim || !state.company || !message || !sim.simEmail) return Response.json({ error: "Message not found." }, { status: 404 });
  const body = str((await readJson(request)).body, REPLY_LIMIT);
  if (body.split(/\s+/).filter(Boolean).length < 3) return Response.json({ error: "Write a reply first." }, { status: 400 });
  const rootId = message.threadId ?? message.id;
  const messages = await thread(sim.id, rootId);
  const root = messages[0];
  // The colleague who started the thread is the only possible recipient.
  const colleague = { name: root.fromName, role: root.fromRole, email: root.fromEmail };
  const prisma = getPrisma();
  const repliesSoFar = messages.filter((item) => item.direction === "OUT").length;
  const graded = root.replyExpected && repliesSoFar < GRADED_REPLIES_PER_THREAD;
  const you = (await displayNameFor(userId)).first;
  const grade = graded ? await gradeReply(state.company, colleague, { subject: root.subject, body: root.body }, body, you) : null;
  const subject = root.subject.startsWith("Re:") ? root.subject : `Re: ${root.subject}`;
  await prisma.simMessage.create({
    data: {
      simulationId: sim.id,
      direction: "OUT",
      threadId: rootId,
      fromName: you,
      fromRole: "You",
      fromEmail: sim.simEmail,
      toEmail: colleague.email,
      subject,
      body,
      grade: grade ? { score: grade.score, strengths: grade.strengths, improvements: grade.improvements, source: grade.source } : undefined,
    },
  });
  // Their answer (acknowledgement only once the graded replies are used up).
  await prisma.simMessage.create({
    data: {
      simulationId: sim.id,
      direction: "IN",
      threadId: rootId,
      fromName: colleague.name,
      fromRole: colleague.role,
      fromEmail: colleague.email,
      toEmail: sim.simEmail,
      subject,
      body: grade?.reply ?? `Thanks ${you}, got it.\n\n${colleague.name}`,
      readAt: new Date(),
    },
  });
  if (grade) {
    // Workplace communication evidence for the readiness report.
    await prisma.competencyScore.upsert({
      where: { simulationId_competencyKey_source: { simulationId: sim.id, competencyKey: "communication", source: `mail:${rootId}` } },
      create: { simulationId: sim.id, competencyKey: "communication", source: `mail:${rootId}`, score: grade.score },
      update: { score: Math.max(grade.score, 0) },
    });
  }
  await recordSimEvent("mail_replied", { userId, companyId: state.company.id, props: { graded: Boolean(grade), score: grade?.score ?? null } });
  return Response.json({ ok: true, grade, messages: await thread(sim.id, rootId) });
}
