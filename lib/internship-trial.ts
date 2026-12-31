import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { openWeekFor } from "@/lib/task-generation";

// The paid trial: the internship for a few days at a small price, before the
// acceptance fee. It has its own record (InternshipTrial), never an
// InternshipPayment, so everything that means "has paid the acceptance fee"
// (certificates, moving up a level, commissions) stays that way.
//
// A trial closes at the end of its days, or as soon as its weeks' tasks are
// done, whichever comes first. The intern then pays the rest of the fee; the
// trial's price counts towards it and their work is kept.

export const TRIAL = { amount: 990, days: 7, weeks: 2 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export const trialEnd = (paidAt: Date) => new Date(paidAt.getTime() + TRIAL.days * DAY_MS);

type TrialRow = {
  status: string;
  endsAt: Date | null;
  completedAt: Date | null;
  refundedAt: Date | null;
};

/** Where a trial stands: null when there's none (or it was never paid, or refunded). */
export function trialStatus(trial: TrialRow | null | undefined, now = new Date()): "active" | "ended" | null {
  if (!trial || trial.status !== "PAID" || trial.refundedAt) return null;
  return !trial.completedAt && trial.endsAt && trial.endsAt > now ? "active" : "ended";
}

/**
 * Applications that open the internship workspace: the acceptance fee is
 * paid, or a trial is running. Every page and API an intern uses goes by
 * this. Use it as an AND item beside other conditions.
 */
export function workspaceAccess(now = new Date()): Prisma.InternshipApplicationWhereInput {
  return {
    OR: [
      { payment: { is: { status: "PAID" } } },
      { trial: { is: { status: "PAID", refundedAt: null, completedAt: null, endsAt: { gt: now } } } },
    ],
  };
}

/**
 * Closes a running trial once its weeks' tasks are done. True when it's
 * closed. A track without tasks in those weeks runs until its days are up.
 */
export async function closeFinishedTrial(
  application: { id: string; studentId: string },
  db: PrismaClient = getPrisma(),
): Promise<boolean> {
  const openWeek = await openWeekFor(application.id, application.studentId, db);
  if (openWeek <= TRIAL.weeks) return false;
  const tasks = await db.internshipTask.count({
    where: { applicationId: application.id, opensWeek: { lte: TRIAL.weeks } },
  });
  if (!tasks) return false;
  await db.internshipTrial.updateMany({
    where: { applicationId: application.id, completedAt: null },
    data: { completedAt: new Date() },
  });
  return true;
}

/**
 * Whether this application can start a trial: joining (not moving up a
 * level), not the Special Class, and the person has never paid for an
 * internship or a trial before.
 */
export async function canStartTrial(
  application: {
    studentId: string;
    promotedFromId: string | null;
    program: { excludeFromSelfPacedAndPools: boolean };
  },
  fee: number,
  db: PrismaClient = getPrisma(),
): Promise<boolean> {
  if (application.promotedFromId || application.program.excludeFromSelfPacedAndPools || fee <= TRIAL.amount)
    return false;
  const paidBefore = await db.internshipApplication.count({
    where: {
      studentId: application.studentId,
      OR: [{ payment: { is: { status: "PAID" } } }, { trial: { is: { status: "PAID" } } }],
    },
  });
  return paidBefore === 0;
}

/**
 * What a trial already paid takes off the acceptance fee. It's used once:
 * after the trial's own application is paid in full it no longer counts.
 */
export async function trialCredit(studentId: string, db: PrismaClient = getPrisma()): Promise<number> {
  const trial = await db.internshipTrial.findFirst({
    where: {
      status: "PAID",
      refundedAt: null,
      application: {
        studentId,
        OR: [{ payment: { is: null } }, { payment: { is: { status: { not: "PAID" } } } }],
      },
    },
    select: { amount: true },
  });
  return trial?.amount ?? 0;
}

/** The fee still to pay, after a trial. Paystack can't charge nothing, so never below 1. */
export const feeAfterTrial = (fee: number, credit: number) => (credit ? Math.max(1, fee - credit) : fee);

/** The person's running trial, if any. */
export function runningTrial(studentId: string, db: PrismaClient = getPrisma()) {
  return db.internshipTrial.findFirst({
    where: {
      status: "PAID",
      refundedAt: null,
      completedAt: null,
      endsAt: { gt: new Date() },
      application: {
        studentId,
        OR: [{ payment: { is: null } }, { payment: { is: { status: { not: "PAID" } } } }],
      },
    },
    select: { applicationId: true, application: { select: { programId: true, levelId: true } } },
  });
}
