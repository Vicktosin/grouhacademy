import { getPrisma } from "@/lib/prisma";
import { requireSimulationLearner } from "@/lib/simulation/api";
import { isHired, learnerTasks, syncSimulation } from "@/lib/simulation/server";

export const dynamic = "force-dynamic";

// GET ?q=: the learner's simulated inbox (newest first), with search and the
// unread count. Opening it also delivers any mail their progress calls for.

export async function GET(request: Request) {
  const auth = await requireSimulationLearner();
  if ("response" in auth) return auth.response;
  const { state, userId, preview } = auth;
  const sim = state.simulation;
  if (!sim) return Response.json({ messages: [], unread: 0, simEmail: null });
  if (isHired(sim.status)) await syncSimulation(state, await learnerTasks(userId, preview));
  const q = new URL(request.url).searchParams.get("q")?.trim().slice(0, 80) ?? "";
  const prisma = getPrisma();
  const [messages, unread] = await Promise.all([
    prisma.simMessage.findMany({
      where: {
        simulationId: sim.id,
        direction: "IN",
        ...(q ? { OR: [{ subject: { contains: q, mode: "insensitive" } }, { body: { contains: q, mode: "insensitive" } }, { fromName: { contains: q, mode: "insensitive" } }] } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, fromName: true, fromRole: true, subject: true, body: true, createdAt: true, readAt: true, replyExpected: true, threadId: true },
    }),
    prisma.simMessage.count({ where: { simulationId: sim.id, direction: "IN", readAt: null } }),
  ]);
  return Response.json({
    simEmail: sim.simEmail,
    unread,
    messages: messages.map((message) => ({ ...message, preview: message.body.replace(/\s+/g, " ").slice(0, 120), body: undefined })),
  });
}
