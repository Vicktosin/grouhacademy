import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { startTrialLearning } from "@/lib/learning-mode";
import { trialEnd } from "@/lib/internship-trial";

export const TRIAL_PURPOSE = "internship_trial";

type Transaction = {
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  metadata?: unknown;
};

function metadataOf(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  try {
    const parsed: unknown = typeof value === "string" ? JSON.parse(value) : null;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const isTrialTransaction = (transaction: Transaction) =>
  metadataOf(transaction.metadata).purpose === TRIAL_PURPOSE;

/**
 * Starts a trial from Paystack's own record of its payment (never the
 * browser's word). The callback page and the webhook both call this;
 * whichever is first starts the days, and repeating it changes nothing.
 */
export async function settleTrialPayment(
  transaction: Transaction,
  db: PrismaClient = getPrisma(),
): Promise<{ ok: true; amount: number; programName: string } | { ok: false; message: string }> {
  const { reference } = transaction;
  const applicationId = metadataOf(transaction.metadata).applicationId;
  if (transaction.status !== "success" || !reference || typeof applicationId !== "string" || !isTrialTransaction(transaction))
    return { ok: false, message: "This isn't a successful trial payment." };
  const trial = await db.internshipTrial.findUnique({
    where: { applicationId },
    include: { application: { select: { program: { select: { name: true } } } } },
  });
  // Our references name the application, so an earlier attempt that completes
  // late (a bank transfer) still counts, but only for its own application.
  if (!trial || (trial.reference !== reference && !reference.startsWith(`trial_${applicationId}_`)))
    return { ok: false, message: "We couldn't find the trial for this payment." };
  if (transaction.amount !== trial.amount * 100 || transaction.currency !== trial.currency)
    return { ok: false, message: "The payment amount doesn't match this trial." };

  const paidAt = new Date();
  await db.internshipTrial.updateMany({
    where: { id: trial.id, status: { not: "PAID" } },
    data: { status: "PAID", paidAt, endsAt: trialEnd(paidAt), reference },
  });
  await startTrialLearning(applicationId, db);
  return { ok: true, amount: trial.amount, programName: trial.application.program.name };
}

/** A refund or lost chargeback of a trial ends it. False when it's not a trial's reference. */
export async function refundTrial(reference: string, db: PrismaClient = getPrisma()) {
  const { count } = await db.internshipTrial.updateMany({
    where: { reference, refundedAt: null },
    data: { refundedAt: new Date() },
  });
  return count > 0;
}
