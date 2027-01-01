import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { agentStage, type AgentStage } from "@/lib/agent-lead-stage";
import { toWhatsAppNumber } from "@/lib/follow-up-templates";
import { firstAnswer, phoneQuestionIds } from "@/lib/internship-follow-ups";
import { markFailedPayments } from "@/lib/payment-trouble";
import { getPrisma } from "@/lib/prisma";
import { REAL_USER } from "@/lib/real-user";

// Leads for the WhatsApp agent, a phone app that messages applicants from the
// company's WhatsApp Business number. The phone asks every few seconds for
// whoever moved since it last asked, so nothing in the sign-up, assessment or
// payment code has to know about it.

/**
 * Guards every /api/agent endpoint: `Authorization: Bearer <WHATSAPP_AGENT_KEY>`
 * (32+ characters, in the deployment's environment). Null when allowed.
 */
export function refuseAgent(request: Request): NextResponse | null {
  const key = process.env.WHATSAPP_AGENT_KEY?.trim();
  if (!key || key.length < 32)
    return NextResponse.json({ error: "The WhatsApp agent is switched off." }, { status: 503 });
  const given = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]?.trim() ?? "";
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(key))
    ? null
    : NextResponse.json({ error: "Unauthorized." }, { status: 401 });
}

export type AgentLead = {
  applicationId: string;
  stage: AgentStage;
  stageAt: string;
  firstName: string;
  name: string;
  /** International digits, or null when they never gave a usable number. */
  phone: string | null;
  track: string;
  level: string;
  score: number | null;
  /** They asked not to be contacted, or an admin marked them not interested. */
  doNotContact: boolean;
  /** An admin reached out in the last day, so the agent shouldn't start. */
  handledByTeam: boolean;
};

const MAX_LEADS = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Whoever reached a new stage after `since`, or one application. Oldest change first. */
export async function listAgentLeads(
  filter: { since: Date } | { applicationId: string },
): Promise<AgentLead[]> {
  // First, so a payment that has just failed is in this answer.
  if ("since" in filter) await markFailedPayments();
  const now = new Date();
  const since = "since" in filter ? filter.since : null;
  const prisma = getPrisma();
  const [questions, applications] = await Promise.all([
    phoneQuestionIds(),
    prisma.internshipApplication.findMany({
      where: {
        student: { ...REAL_USER, status: "ACTIVE" },
        status: "ACTIVE",
        promotedFromId: null, // moving up a level isn't a new lead
        ...("applicationId" in filter
          ? { id: filter.applicationId }
          : {
              OR: [
                { createdAt: { gt: filter.since } },
                { attempts: { some: { updatedAt: { gt: filter.since } } } },
                { payment: { is: { updatedAt: { gt: filter.since } } } },
                { trial: { is: { updatedAt: { gt: filter.since } } } },
                { trial: { is: { endsAt: { gt: filter.since, lte: now } } } },
              ],
            }),
      },
      orderBy: { updatedAt: "desc" },
      take: MAX_LEADS,
      include: {
        program: { select: { name: true } },
        level: { select: { name: true } },
        payment: true,
        trial: true,
        followUp: true,
        attempts: {
          orderBy: { createdAt: "desc" },
          include: { assessment: { select: { levelId: true } } },
        },
        student: {
          select: {
            name: true,
            profile: { select: { firstName: true, lastName: true, phone: true } },
            internshipApplications: {
              select: { id: true, createdAt: true, payment: { select: { status: true } } },
            },
          },
        },
      },
    }),
  ]);

  const leads: AgentLead[] = [];
  for (const app of applications) {
    const reached = agentStage(app, now);
    if (!reached || (since && reached.since <= since)) continue;
    // Someone with a newer application, or already admitted on another one,
    // isn't chased about this one.
    const others = app.student.internshipApplications.filter((other) => other.id !== app.id);
    if (
      reached.stage !== "PAID" &&
      others.some((other) => other.createdAt > app.createdAt || other.payment?.status === "PAID")
    )
      continue;

    const { profile } = app.student;
    const answers = (app.onboardingAnswers ?? {}) as Record<string, unknown>;
    const name =
      [profile?.firstName, profile?.lastName].filter(Boolean).join(" ").trim() ||
      app.student.name?.trim() ||
      "";
    const { followUp } = app;
    leads.push({
      applicationId: app.id,
      stage: reached.stage,
      stageAt: reached.since.toISOString(),
      firstName: profile?.firstName?.trim() || name.split(/\s+/)[0] || "there",
      name,
      phone:
        toWhatsAppNumber(firstAnswer(answers, questions.whatsapp)) ??
        toWhatsAppNumber(firstAnswer(answers, questions.phone) ?? profile?.phone),
      track: app.program.name,
      level: app.level.name,
      score: app.attempts.find((a) => a.assessment?.levelId === app.levelId && a.scorePercent !== null)?.scorePercent ?? null,
      doNotContact: followUp?.status === "NOT_INTERESTED",
      handledByTeam: Boolean(
        followUp?.lastContactedById &&
          followUp.lastContactedAt &&
          now.getTime() - followUp.lastContactedAt.getTime() < DAY_MS,
      ),
    });
  }
  return leads.sort((a, b) => a.stageAt.localeCompare(b.stageAt));
}
