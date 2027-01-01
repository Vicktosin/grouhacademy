import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";

// Notices payments that failed or were cancelled, so someone can be helped at
// once (lib/agent-leads) instead of looking like they are still paying. It
// never settles anything: a payment that succeeds later still does, whatever
// its status says here (lib/paystack-webhook).

const WATCH_MS = 60 * 60 * 1000;
const MAX_CHECKS = 12;

/** Paystack's own word on a payment; null when it can't say right now. */
async function paystackStatus(reference: string, fetchImpl: typeof fetch): Promise<string | null> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) return null;
  try {
    const response = await fetchImpl(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secretKey}` }, cache: "no-store", signal: AbortSignal.timeout(4000) },
    );
    const body = (await response.json()) as { data?: { status?: string } };
    return response.ok ? (body.data?.status ?? null) : null;
  } catch {
    return null;
  }
}

/** Only the attempt asked about, and only while it is still waiting: a newer attempt or a payment that came through is left alone. */
async function close(reference: string, status: "FAILED" | "CANCELLED", db: PrismaClient) {
  const change = { where: { reference, status: "PENDING" as const }, data: { status } };
  const [fee, trial] = await Promise.all([
    db.internshipPayment.updateMany(change),
    db.internshipTrial.updateMany(change),
  ]);
  return fee.count + trial.count > 0;
}

/** Checks payments started in the last hour and marks the ones Paystack says have failed. Never throws. */
export async function markFailedPayments(
  db: PrismaClient = getPrisma(),
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  try {
    const recent = {
      where: { status: "PENDING" as const, updatedAt: { gt: new Date(Date.now() - WATCH_MS) } },
      select: { reference: true, updatedAt: true },
      orderBy: { updatedAt: "desc" as const },
      take: MAX_CHECKS,
    };
    const rows = (await Promise.all([db.internshipPayment.findMany(recent), db.internshipTrial.findMany(recent)]))
      .flat()
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, MAX_CHECKS);
    const marked = await Promise.all(
      rows.map(async ({ reference }) =>
        (await paystackStatus(reference, fetchImpl)) === "failed" ? close(reference, "FAILED", db) : false,
      ),
    );
    return marked.filter(Boolean).length;
  } catch (error) {
    console.error("Failed to check waiting payments:", error instanceof Error ? error.message : error);
    return 0;
  }
}

/**
 * The applicant pressed cancel at Paystack. Left alone when Paystack says the
 * money may still be on its way (a bank transfer), or can't say.
 */
export async function markCancelledPayment(
  reference: string,
  userId: string,
  db: PrismaClient = getPrisma(),
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const mine = { where: { reference, status: "PENDING" as const, application: { studentId: userId } }, select: { id: true } };
  const [fee, trial] = await Promise.all([
    db.internshipPayment.findFirst(mine),
    db.internshipTrial.findFirst(mine),
  ]);
  if (!fee && !trial) return false;
  const status = await paystackStatus(reference, fetchImpl);
  if (status === "failed") return close(reference, "FAILED", db);
  return status === "abandoned" ? close(reference, "CANCELLED", db) : false;
}
