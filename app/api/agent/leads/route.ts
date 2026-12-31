import { NextResponse } from "next/server";
import { FollowUpChannel, FollowUpStage, FollowUpStatus } from "@/generated/prisma/client";
import { listAgentLeads, refuseAgent } from "@/lib/agent-leads";
import { getPrisma } from "@/lib/prisma";

const MAX_LOOKBACK_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * For the WhatsApp agent. `?since=<ISO time>` lists applicants who reached a
 * new stage after it; `?applicationId=` gives one, checked again just before
 * messaging so nobody who has just paid is asked to pay.
 */
export async function GET(request: Request) {
  const refused = refuseAgent(request);
  if (refused) return refused;
  const params = new URL(request.url).searchParams;
  const now = new Date();
  const applicationId = params.get("applicationId");
  const since = new Date(params.get("since") ?? "");
  if (!applicationId && Number.isNaN(since.getTime()))
    return NextResponse.json({ error: "Give since or applicationId." }, { status: 400 });

  const leads = await listAgentLeads(
    applicationId
      ? { applicationId }
      : { since: new Date(Math.max(since.getTime(), now.getTime() - MAX_LOOKBACK_MS)) },
  );
  return NextResponse.json(
    { now: now.toISOString(), leads },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Records what the agent did, so it shows on the admin follow-up page.
 * Body: { applicationId, event: "MESSAGED" | "CALLED" | "STOP", stage }.
 */
export async function POST(request: Request) {
  const refused = refuseAgent(request);
  if (refused) return refused;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const applicationId = typeof body?.applicationId === "string" ? body.applicationId : "";
  const event = body?.event;
  if (!applicationId || (event !== "MESSAGED" && event !== "CALLED" && event !== "STOP"))
    return NextResponse.json({ error: "Invalid event." }, { status: 400 });

  const prisma = getPrisma();
  const application = await prisma.internshipApplication.findUnique({
    where: { id: applicationId },
    select: { followUp: { select: { status: true } } },
  });
  if (!application)
    return NextResponse.json({ error: "Applicant not found." }, { status: 404 });

  if (event === "STOP") {
    const status = FollowUpStatus.NOT_INTERESTED;
    const note = "Asked on WhatsApp not to be messaged.";
    await prisma.internshipFollowUp.upsert({
      where: { applicationId },
      create: { applicationId, status, note },
      update: { status },
    });
    return NextResponse.json({ ok: true });
  }

  const now = new Date();
  // The log only knows the follow-up page's three lists.
  const stage =
    body?.stage === "PASSED_UNPAID" || body?.stage === "FAILED" ? body.stage : FollowUpStage.NO_EXAM;
  await prisma.$transaction([
    prisma.internshipFollowUpLog.create({
      data: {
        applicationId,
        channel: event === "CALLED" ? FollowUpChannel.CALL : FollowUpChannel.WHATSAPP,
        stage,
      },
    }),
    prisma.internshipFollowUp.upsert({
      where: { applicationId },
      create: { applicationId, status: FollowUpStatus.CONTACTED, lastContactedAt: now, contactCount: 1 },
      update: {
        // A status an admin chose is kept.
        ...(application.followUp?.status === FollowUpStatus.NOT_CONTACTED
          ? { status: FollowUpStatus.CONTACTED }
          : {}),
        lastContactedAt: now,
        lastContactedById: null,
        contactCount: { increment: 1 },
      },
    }),
  ]);
  return NextResponse.json({ ok: true });
}
