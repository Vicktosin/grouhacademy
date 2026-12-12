import {
  AffiliateStatus,
  LearnerAudience,
  NotificationType,
  Prisma,
} from "@/generated/prisma/client";
import type { NextRequest } from "next/server";
import {
  computeSplit,
  readFeesSplit,
  splitCoversFee,
  subaccountPercentageCharge,
  validateAffiliatePercent,
} from "@/lib/affiliate-split";
import {
  createSubaccount,
  findBank,
  paystackConfigured,
  PaystackError,
  resolveAccount,
  updateSubaccountBank,
  verifyTransaction,
  type PaystackTransaction,
} from "@/lib/paystack";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getPrisma } from "@/lib/prisma";
import { REAL_USER } from "@/lib/real-user";
import { getSiteUrl } from "@/lib/site-url";

// The Affiliate Program: affiliates (admitted interns, and creators an admin
// approves) invite people with their own link (/invite/<code>) and earn a
// commission, set by the admin, on every internship payment those people
// make. Separate from referrals (lib/referrals), which are achievement
// cards interns post when they do well.
//
// Attribution (unchanged since the program began): a person belongs to the
// affiliate whose link their browser opened first, if they create their
// account within 30 days of that visit, and stays theirs for good.
//
// Two ways an affiliate is paid:
// - SPLIT (automatic): once their bank account is confirmed through Paystack
//   and they're approved, they have a Paystack subaccount. Checkout splits
//   each referred payment at Paystack (lib/affiliate-split): their share,
//   less Paystack's fee, settles to their bank the next business day.
// - MANUAL (the original process): affiliates without a subaccount yet earn
//   a recorded commission, cashed out in full on request (or at month end)
//   once the balance reaches the admin's minimum, and paid by an admin.
//
// The percentage used is fixed when checkout starts (stored on the payment
// as affiliateSplit and in Paystack's metadata) and on every commission, so
// later changes never alter past payments or earnings.

export const AFFILIATE_CLICK_COOKIE = "ga_affiliate_click";
export const AFFILIATE_VISITOR_COOKIE = "ga_affiliate_visitor";
export const AFFILIATE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const db = () => getPrisma();
type Tx = Prisma.TransactionClient;

export const naira = (amount: number) => `₦${amount.toLocaleString("en-NG")}`;

export function inviteUrl(code: string) {
  return `${getSiteUrl()}/invite/${code}`;
}

/** Only admitted interns (paid, not removed) can be affiliates. */
export async function isAffiliateEligible(userId: string) {
  const admitted = await db().internshipApplication.findFirst({
    where: {
      studentId: userId,
      student: REAL_USER,
      status: { not: "REMOVED" },
      payment: { is: { status: "PAID" } },
    },
    select: { id: true },
  });
  return Boolean(admitted);
}

export async function getAffiliateSettings() {
  const settings = await getPlatformSettings();
  return {
    commissionPercent: settings.affiliateCommissionPercent,
    payoutMinimum: settings.affiliatePayoutMinimum,
  };
}

const CODE_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Short, easy to read out, and not guessable from the intern's name. */
function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
}

/** Signs an eligible intern up to the program (once; joining again is a no-op). */
export async function joinAffiliateProgram(userId: string) {
  const existing = await db().affiliateProfile.findUnique({ where: { userId } });
  if (existing) return existing;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await db().affiliateProfile.create({ data: { userId, code: newCode() } });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002")
        throw error;
      // Joined twice at once, or (very rarely) a code clash.
      const joined = await db().affiliateProfile.findUnique({ where: { userId } });
      if (joined) return joined;
    }
  }
  throw new Error("Could not create an affiliate code.");
}

/** A visit to an affiliate link; repeat visits by the same browser count once. */
export async function recordAffiliateClick(code: string, visitorKey: string) {
  if (!code || code.length > 40) return null;
  const affiliate = await db().affiliateProfile.findUnique({
    where: { code },
    select: { userId: true },
  });
  if (!affiliate) return null;
  const now = new Date();
  return db().affiliateClick.upsert({
    where: { affiliateId_visitorKey: { affiliateId: affiliate.userId, visitorKey } },
    create: { affiliateId: affiliate.userId, visitorKey, firstVisitedAt: now, lastVisitedAt: now },
    update: { lastVisitedAt: now },
    select: { id: true },
  });
}

/**
 * Credits a new account to the affiliate whose link its browser opened
 * first. Only accounts created after that visit count, never the
 * affiliate's own, and each person belongs to one affiliate for good.
 */
export async function recordAffiliateRegistration(request: NextRequest, userId: string) {
  const clickId = request.cookies.get(AFFILIATE_CLICK_COOKIE)?.value;
  if (!clickId) return;
  const prisma = db();
  const [click, user] = await Promise.all([
    prisma.affiliateClick.findUnique({
      where: { id: clickId },
      select: { id: true, affiliateId: true, firstVisitedAt: true },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
  ]);
  if (!click || !user || click.affiliateId === userId) return;
  if (click.firstVisitedAt > user.createdAt) return;
  try {
    await prisma.affiliateReferral.create({
      data: { affiliateId: click.affiliateId, referredUserId: userId, clickId: click.id },
      select: { id: true },
    });
  } catch (error) {
    // Already credited (callbacks can be replayed): the first one stands.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
    throw error;
  }
}

/** The affiliate's percentage: their own if an admin set one, else the global one. */
export function effectivePercent(override: number | null | undefined, globalPercent: number) {
  return override ?? globalPercent;
}

/**
 * The affiliate terms fixed when a checkout starts, stored on the payment
 * (InternshipPayment.affiliateSplit) and sent to Paystack as metadata.
 * earns: whether the affiliate earns from this payment at all; split:
 * whether Paystack splits it (else a MANUAL commission is recorded).
 */
export type AffiliateSplitSnapshot = {
  v: 1;
  at: string;
  affiliateId: string | null;
  code: string | null;
  percent: number | null;
  earns: boolean;
  split: boolean;
  reason?:
    | "no_referral"
    | "not_approved"
    | "self_referral"
    | "no_subaccount"
    | "fee_not_covered";
  subaccountCode?: string;
  transactionChargeKobo?: number;
  affiliateGrossKobo?: number;
};

function readSnapshot(value: unknown): AffiliateSplitSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const snapshot = value as Partial<AffiliateSplitSnapshot>;
  return snapshot.v === 1 && typeof snapshot.earns === "boolean"
    ? (snapshot as AffiliateSplitSnapshot)
    : null;
}

const sameText = (a?: string | null, b?: string | null) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

/**
 * Decides, on the server only, whether a buyer's checkout is split with an
 * affiliate. Nothing comes from the browser: the affiliate is the one the
 * buyer was credited to when they signed up (AffiliateReferral), and the
 * percentage is read now. Returns the snapshot to store and the fields to
 * add to Paystack's initialize request (none when there's no split, so
 * SabiRole keeps 100% as before).
 */
export type CheckoutAffiliateSplit = {
  snapshot: AffiliateSplitSnapshot;
  paystack: Record<string, unknown>;
  metadata: Record<string, unknown>;
};

export async function checkoutAffiliateSplit(
  buyerId: string,
  amountKobo: number,
): Promise<CheckoutAffiliateSplit> {
  const at = new Date().toISOString();
  const none = (reason: AffiliateSplitSnapshot["reason"], affiliateId: string | null = null, code: string | null = null) => ({
    snapshot: { v: 1, at, affiliateId, code, percent: null, earns: false, split: false, reason } satisfies AffiliateSplitSnapshot,
    paystack: {} as Record<string, unknown>,
    metadata: {} as Record<string, unknown>,
  });
  const prisma = db();
  const [referral, buyer] = await Promise.all([
    prisma.affiliateReferral.findUnique({
      where: { referredUserId: buyerId },
      select: {
        affiliateId: true,
        affiliate: {
          select: {
            code: true,
            status: true,
            subaccountCode: true,
            commissionPercentOverride: true,
            accountNumber: true,
            bankCode: true,
            user: { select: { email: true } },
          },
        },
      },
    }),
    prisma.user.findUnique({
      where: { id: buyerId },
      select: { email: true, affiliateProfile: { select: { accountNumber: true, bankCode: true } } },
    }),
  ]);
  if (!referral || amountKobo <= 0) return none("no_referral");
  const affiliate = referral.affiliate;
  if (affiliate.status !== AffiliateStatus.APPROVED)
    return none("not_approved", referral.affiliateId, affiliate.code);
  // Buying through your own link earns nothing: the same account, email or
  // bank account as the affiliate.
  const ownBank = buyer?.affiliateProfile;
  if (
    referral.affiliateId === buyerId ||
    sameText(buyer?.email, affiliate.user.email) ||
    (ownBank?.accountNumber &&
      ownBank.accountNumber === affiliate.accountNumber &&
      (!ownBank.bankCode || !affiliate.bankCode || ownBank.bankCode === affiliate.bankCode))
  )
    return none("self_referral", referral.affiliateId, affiliate.code);

  const { commissionPercent } = await getAffiliateSettings();
  const percent = effectivePercent(affiliate.commissionPercentOverride, commissionPercent);
  const metadata = {
    affiliateId: referral.affiliateId,
    affiliateCode: affiliate.code,
    affiliatePercent: percent,
  };
  const manual = (reason: AffiliateSplitSnapshot["reason"]) => ({
    snapshot: { v: 1, at, affiliateId: referral.affiliateId, code: affiliate.code, percent, earns: true, split: false, reason } satisfies AffiliateSplitSnapshot,
    paystack: {} as Record<string, unknown>,
    metadata: { ...metadata, affiliateSplit: false },
  });
  // Not on automatic payouts yet (bank details not confirmed): the
  // commission is recorded and cashed out as before.
  if (!affiliate.subaccountCode) return manual("no_subaccount");
  // Paystack refuses a split whose share can't bear its fee.
  if (percent < 1 || percent > 99 || !splitCoversFee(amountKobo, percent)) return manual("fee_not_covered");

  const split = computeSplit(amountKobo, percent);
  return {
    snapshot: {
      v: 1,
      at,
      affiliateId: referral.affiliateId,
      code: affiliate.code,
      percent,
      earns: true,
      split: true,
      subaccountCode: affiliate.subaccountCode,
      transactionChargeKobo: split.transactionChargeKobo,
      affiliateGrossKobo: split.affiliateGrossKobo,
    } satisfies AffiliateSplitSnapshot,
    paystack: {
      subaccount: affiliate.subaccountCode,
      // What SabiRole keeps, in kobo; overrides the subaccount's stored
      // percentage_charge, so a percentage change applies immediately.
      transaction_charge: split.transactionChargeKobo,
      // Paystack's fee comes out of the affiliate's share.
      bearer: "subaccount",
    } as Record<string, unknown>,
    metadata: { ...metadata, affiliateSplit: true },
  };
}

/**
 * Records the commission for a paid internship payment, if the person who
 * paid came through an affiliate who earns from it. Safe to call more than
 * once per payment. `verified` is Paystack's verify response for the
 * payment, when the caller has it: a split payment is recorded from the
 * shares Paystack actually applied (fees_split). Never throws: a payment
 * must not fail because of the affiliate program.
 */
export async function recordAffiliateCommission(
  internshipPaymentId: string,
  verified?: PaystackTransaction | null,
) {
  try {
    const prisma = db();
    const payment = await prisma.internshipPayment.findUnique({
      where: { id: internshipPaymentId },
      select: {
        id: true,
        amount: true,
        status: true,
        reference: true,
        refundedAt: true,
        affiliateSplit: true,
        affiliateCommission: { select: { id: true } },
        application: {
          select: {
            program: { select: { name: true } },
            student: {
              select: {
                name: true,
                affiliateReferredBy: {
                  select: {
                    id: true,
                    affiliateId: true,
                    affiliate: { select: { status: true, commissionPercentOverride: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    const referral = payment?.application.student.affiliateReferredBy;
    if (!payment || payment.status !== "PAID" || payment.refundedAt || payment.affiliateCommission || !referral)
      return;
    if (payment.amount <= 0) return;
    const snapshot = readSnapshot(payment.affiliateSplit);

    // Was it split at Paystack? Ask Paystack when the caller didn't say and
    // a split was intended: recording it as MANUAL too would pay twice.
    let transaction = verified ?? null;
    if (!transaction && snapshot?.split) {
      if (!paystackConfigured()) return;
      transaction = await verifyTransaction(payment.reference).catch(() => null);
      if (!transaction) return; // try again later (sync)
    }
    if (
      transaction &&
      (transaction.status !== "success" || transaction.reference !== payment.reference)
    )
      transaction = null;
    const subaccount = transaction?.subaccount as { subaccount_code?: unknown } | null | undefined;
    // Paystack already paid the affiliate their share: record it whatever
    // the stored snapshot says (it may be from a later checkout attempt).
    const wasSplit = typeof subaccount?.subaccount_code === "string";
    const metadata = (transaction?.metadata ?? null) as Record<string, unknown> | null;
    if (!wasSplit) {
      if (!transaction && snapshot?.split) return;
      // Decided at checkout: not approved, self-referral, or no referral
      // then. The paid attempt's own metadata wins over the stored snapshot.
      if (metadata?.affiliateSplit === false && metadata.affiliateId === referral.affiliateId) {
        // earns, without a split
      } else if (snapshot && (!snapshot.earns || snapshot.affiliateId !== referral.affiliateId)) return;
      // Payments started before automatic payouts: earn as they always did,
      // unless an admin has since stopped this affiliate.
      if (!snapshot && referral.affiliate.status !== AffiliateStatus.APPROVED) return;
    }

    const { commissionPercent } = await getAffiliateSettings();
    const metadataPercent = Number(metadata?.affiliatePercent);
    const percent =
      (Number.isInteger(metadataPercent) && metadataPercent > 0 ? metadataPercent : null) ??
      snapshot?.percent ??
      effectivePercent(referral.affiliate.commissionPercentOverride, commissionPercent);

    let data: Prisma.AffiliateCommissionUncheckedCreateInput;
    if (wasSplit && transaction) {
      const shares = readFeesSplit(transaction);
      const grossAffiliateKobo = shares
        ? shares.grossAmountKobo - shares.sabiroleShareKobo
        : (snapshot?.affiliateGrossKobo ?? Math.floor((payment.amount * 100 * percent) / 100));
      data = {
        affiliateId: referral.affiliateId,
        referralId: referral.id,
        internshipPaymentId: payment.id,
        paymentAmount: payment.amount,
        percent,
        amount: Math.round(grossAffiliateKobo / 100),
        method: "SPLIT",
        reference: payment.reference,
        grossAmountKobo: shares?.grossAmountKobo ?? payment.amount * 100,
        paystackFeeKobo: shares?.paystackFeeKobo ?? null,
        affiliateNetKobo: shares?.affiliateNetKobo ?? null,
        sabiroleShareKobo: shares?.sabiroleShareKobo ?? null,
        subaccountCode: String(subaccount!.subaccount_code),
        settlementStatus: "SPLIT_AT_PAYMENT",
      };
    } else {
      const amount = Math.round((payment.amount * percent) / 100);
      if (amount <= 0) return;
      data = {
        affiliateId: referral.affiliateId,
        referralId: referral.id,
        internshipPaymentId: payment.id,
        paymentAmount: payment.amount,
        percent,
        amount,
        method: "MANUAL",
        reference: payment.reference,
      };
    }

    let created;
    try {
      created = await prisma.affiliateCommission.create({ data });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
      throw error;
    }
    const firstName = payment.application.student.name?.trim().split(/\s+/)[0] || "Someone you invited";
    const net = created.affiliateNetKobo;
    await prisma.notification.create({
      data: {
        userId: referral.affiliateId,
        title:
          created.method === "SPLIT" && net !== null
            ? `You earned ${naira(Math.round(net / 100))} commission`
            : `You earned ${naira(created.amount)} commission`,
        message:
          created.method === "SPLIT"
            ? `${firstName} paid for the ${payment.application.program.name} internship through your affiliate link. Your ${percent}% (Paystack's fee deducted) is paid automatically and lands in your bank next business day.`
            : `${firstName} paid for the ${payment.application.program.name} internship through your affiliate link.`,
        type: NotificationType.SUCCESS,
        audience: LearnerAudience.INTERNSHIP,
      },
    });
  } catch (error) {
    console.error("Failed to record an affiliate commission:", error instanceof Error ? error.message : error);
  }
}

/**
 * Catches up commissions for payments whose success wasn't seen (e.g. made
 * before someone was credited, or a missed webhook). Payments whose
 * affiliate was decided at checkout not to earn are skipped.
 */
export async function syncAffiliateCommissions(affiliateId?: string) {
  const missing = await db().internshipPayment.findMany({
    where: {
      status: "PAID",
      refundedAt: null,
      amount: { gt: 0 },
      affiliateCommission: { is: null },
      // Legacy payments (no snapshot) and those whose affiliate earns. A
      // plain NOT would also drop the NULLs.
      OR: [
        { affiliateSplit: { equals: Prisma.DbNull } },
        { affiliateSplit: { path: ["earns"], equals: true } },
      ],
      application: {
        student: {
          affiliateReferredBy: affiliateId ? { is: { affiliateId } } : { isNot: null },
        },
      },
    },
    select: { id: true },
    take: 200,
  });
  for (const payment of missing) await recordAffiliateCommission(payment.id);
}

/** Commissions that count as earned: on payments still paid and not reversed. */
const EARNED = { reversedAt: null, internshipPayment: { status: "PAID" as const, refundedAt: null } };

/**
 * The cash-out balance (MANUAL commissions only: SPLIT shares are paid by
 * Paystack directly): earned, already paid out or requested, and what's
 * left to cash out.
 */
export async function affiliateBalance(affiliateId: string, tx: Tx = db()) {
  const [earned, reserved] = await Promise.all([
    tx.affiliateCommission.aggregate({
      where: { affiliateId, method: "MANUAL", ...EARNED },
      _sum: { amount: true },
    }),
    tx.affiliatePayout.groupBy({
      by: ["status"],
      where: { affiliateId, status: { in: ["PENDING", "PAID"] } },
      _sum: { amount: true },
    }),
  ]);
  const sum = (status: "PENDING" | "PAID") =>
    reserved.find((row) => row.status === status)?._sum.amount ?? 0;
  const totalEarned = earned._sum.amount ?? 0;
  return {
    totalEarned,
    pending: sum("PENDING"),
    paidOut: sum("PAID"),
    available: Math.max(0, totalEarned - sum("PENDING") - sum("PAID")),
  };
}

/** Earnings paid automatically through Paystack splits (kobo). */
export async function affiliateSplitTotals(affiliateId: string, tx: Tx = db()) {
  const [kept, reversed] = await Promise.all([
    tx.affiliateCommission.aggregate({
      where: { affiliateId, method: "SPLIT", ...EARNED },
      _sum: { affiliateNetKobo: true, paystackFeeKobo: true },
      _count: true,
    }),
    tx.affiliateCommission.aggregate({
      where: { affiliateId, method: "SPLIT", reversedAt: { not: null } },
      _sum: { affiliateNetKobo: true },
      _count: true,
    }),
  ]);
  return {
    sales: kept._count,
    netKobo: kept._sum.affiliateNetKobo ?? 0,
    feesKobo: kept._sum.paystackFeeKobo ?? 0,
    reversedSales: reversed._count,
    // Already settled to their bank by Paystack before the refund.
    reversedNetKobo: reversed._sum.affiliateNetKobo ?? 0,
  };
}

const ACCOUNT_NUMBER = /^\d{10}$/;

/** Validates bank details from a form; returns the cleaned values or an error. */
export function parseBankDetails(body: Record<string, unknown>) {
  const text = (value: unknown) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "");
  const bankName = text(body.bankName).slice(0, 80);
  const accountName = text(body.accountName).slice(0, 120);
  const accountNumber = text(body.accountNumber).replace(/\s/g, "");
  if (!bankName || !accountName)
    return { error: "Enter your bank name and the name on the account." } as const;
  if (!ACCOUNT_NUMBER.test(accountNumber))
    return { error: "Enter your 10-digit account number (NUBAN)." } as const;
  return { bankName, accountName, accountNumber } as const;
}


// ── Bank details, subaccounts, approval and percentages ──────────────────────

export class AffiliateActionError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "AffiliateActionError";
  }
}

async function audit(
  action: "GLOBAL_PERCENT" | "OVERRIDE_PERCENT" | "STATUS" | "BANK_CHANGE" | "SUBACCOUNT" | "RESOLVE",
  entry: { affiliateId?: string | null; actorId?: string | null; oldValue?: unknown; newValue?: unknown },
  tx: Tx = db(),
) {
  await tx.affiliateAuditLog.create({
    data: {
      action,
      affiliateId: entry.affiliateId ?? null,
      actorId: entry.actorId ?? null,
      oldValue: (entry.oldValue ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      newValue: (entry.newValue ?? Prisma.JsonNull) as Prisma.InputJsonValue,
    },
  });
}

const maskDigits = (value: string | null | undefined) =>
  value ? `${"*".repeat(Math.max(0, value.length - 4))}${value.slice(-4)}` : null;

/** Account-name comparison that ignores case, spacing and punctuation. */
const normalName = (name: string) => name.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim();

const RESOLVES_PER_HOUR = 10;

function cleanBankInput(bankCode: unknown, accountNumber: unknown) {
  const code = typeof bankCode === "string" ? bankCode.trim() : "";
  const number = typeof accountNumber === "string" ? accountNumber.replace(/\s/g, "") : "";
  if (!/^[0-9A-Za-z-]{2,12}$/.test(code)) throw new AffiliateActionError("Choose your bank from the list.");
  if (!ACCOUNT_NUMBER.test(number)) throw new AffiliateActionError("Enter your 10-digit account number (NUBAN).");
  return { bankCode: code, accountNumber: number };
}

/**
 * Looks up the name on a bank account through Paystack, so the person can
 * confirm it's theirs before saving. Limited to 10 lookups an hour each.
 */
export async function resolveBankAccountFor(userId: string, bankCodeInput: unknown, accountNumberInput: unknown) {
  const { bankCode, accountNumber } = cleanBankInput(bankCodeInput, accountNumberInput);
  const recent = await db().affiliateAuditLog.count({
    where: { action: "RESOLVE", actorId: userId, createdAt: { gte: new Date(Date.now() - 60 * 60 * 1000) } },
  });
  if (recent >= RESOLVES_PER_HOUR)
    throw new AffiliateActionError("Too many account lookups. Please try again in an hour.", 429);
  const bank = await findBank(bankCode).catch((error) => {
    throw paystackFailure(error);
  });
  if (!bank) throw new AffiliateActionError("Choose your bank from the list.");
  await audit("RESOLVE", { actorId: userId, newValue: { bankCode, accountNumber: maskDigits(accountNumber) } });
  try {
    const { accountName } = await resolveAccount(accountNumber, bankCode);
    return { bankCode, bankName: bank.name, accountNumber, accountName };
  } catch (error) {
    if (error instanceof PaystackError && error.status < 500)
      throw new AffiliateActionError("We couldn't find that account. Check the bank and account number.", 422);
    throw paystackFailure(error);
  }
}

function paystackFailure(error: unknown) {
  if (error instanceof AffiliateActionError) return error;
  console.error("[affiliates] Paystack request failed:", error instanceof Error ? error.message : "unknown");
  return new AffiliateActionError("We couldn't reach the bank lookup service. Please try again shortly.", 502);
}

/**
 * Saves bank details the affiliate confirmed: Paystack resolves the account
 * again here (never trusting the name the browser sends back) and it must
 * match what they were shown. An existing subaccount is updated at Paystack
 * first, so our record never points somewhere Paystack doesn't pay. Every
 * change is audit-logged (account numbers masked).
 */
export async function confirmAffiliateBank(
  affiliateId: string,
  input: { bankCode: unknown; accountNumber: unknown; accountName: unknown },
  actorId: string,
) {
  const resolved = await resolveBankAccountFor(actorId, input.bankCode, input.accountNumber);
  const confirmed = typeof input.accountName === "string" ? input.accountName : "";
  if (!confirmed || normalName(confirmed) !== normalName(resolved.accountName))
    throw new AffiliateActionError("The account name changed. Look it up again and confirm it's yours.", 409);
  const profile = await db().affiliateProfile.findUnique({
    where: { userId: affiliateId },
    include: { user: { select: { name: true, email: true } } },
  });
  if (!profile) throw new AffiliateActionError("Join the Affiliate Program first.", 403);

  if (profile.subaccountCode) {
    try {
      await updateSubaccountBank(profile.subaccountCode, {
        bankCode: resolved.bankCode,
        accountNumber: resolved.accountNumber,
        businessName: resolved.accountName,
      });
    } catch (error) {
      throw paystackFailure(error);
    }
  }
  await db().$transaction(async (tx) => {
    await tx.affiliateProfile.update({
      where: { userId: affiliateId },
      data: {
        bankName: resolved.bankName,
        bankCode: resolved.bankCode,
        accountNumber: resolved.accountNumber,
        accountName: resolved.accountName,
        bankVerifiedAt: new Date(),
      },
    });
    await audit(
      "BANK_CHANGE",
      {
        affiliateId,
        actorId,
        oldValue: profile.accountNumber
          ? { bankName: profile.bankName, accountNumber: maskDigits(profile.accountNumber), accountName: profile.accountName, verified: Boolean(profile.bankVerifiedAt) }
          : null,
        newValue: { bankName: resolved.bankName, accountNumber: maskDigits(resolved.accountNumber), accountName: resolved.accountName, subaccountUpdated: Boolean(profile.subaccountCode) },
      },
      tx,
    );
  });
  // Approved and not on automatic payouts yet: set them up now. A failure
  // here leaves the details saved; approving again retries.
  let automaticPayouts = Boolean(profile.subaccountCode);
  if (!profile.subaccountCode && profile.status === AffiliateStatus.APPROVED) {
    automaticPayouts = await ensureAffiliateSubaccount(affiliateId, actorId)
      .then(Boolean)
      .catch((error) => {
        console.error("[affiliates] Subaccount setup failed:", error instanceof Error ? error.message : error);
        return false;
      });
  }
  return { bankName: resolved.bankName, accountName: resolved.accountName, accountNumber: maskDigits(resolved.accountNumber), automaticPayouts };
}

/**
 * The affiliate's Paystack subaccount, created once (only when approved and
 * their bank details were confirmed through Paystack) and reused for every
 * payment after. Concurrent calls wait for each other, so one affiliate can
 * never get two. Returns the code, or null when they aren't ready.
 */
export async function ensureAffiliateSubaccount(affiliateId: string, actorId: string | null) {
  const { commissionPercent } = await getAffiliateSettings();
  return db().$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`affiliate-subaccount:${affiliateId}`}))`;
      const profile = await tx.affiliateProfile.findUnique({
        where: { userId: affiliateId },
        include: { user: { select: { name: true, email: true } } },
      });
      if (!profile) throw new AffiliateActionError("Affiliate not found.", 404);
      if (profile.subaccountCode) return profile.subaccountCode;
      if (profile.status !== AffiliateStatus.APPROVED) return null;
      if (!profile.bankVerifiedAt || !profile.bankCode || !profile.accountNumber) return null;
      const percent = effectivePercent(profile.commissionPercentOverride, commissionPercent);
      let code: string;
      try {
        code = await createSubaccount({
          businessName: profile.accountName || profile.user.name || profile.user.email,
          bankCode: profile.bankCode,
          accountNumber: profile.accountNumber,
          // OUR share, the fallback when a payment doesn't set
          // transaction_charge (every split payment here does).
          percentageCharge: subaccountPercentageCharge(percent),
          email: profile.user.email,
        });
      } catch (error) {
        throw paystackFailure(error);
      }
      await tx.affiliateProfile.update({ where: { userId: affiliateId }, data: { subaccountCode: code } });
      await audit("SUBACCOUNT", { affiliateId, actorId, newValue: { subaccountCode: code, percentageCharge: subaccountPercentageCharge(percent) } }, tx);
      return code;
    },
    { timeout: 30_000, maxWait: 30_000 },
  );
}

/** Creators (not interns) apply; an admin approves them before they earn. */
export async function applyAsCreator(userId: string, socialLinkInput: unknown) {
  const socialLink = typeof socialLinkInput === "string" ? socialLinkInput.trim().slice(0, 300) : "";
  if (socialLink.length < 3)
    throw new AffiliateActionError("Add the link to your channel or your social handle.");
  const existing = await db().affiliateProfile.findUnique({ where: { userId } });
  if (existing) return existing;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await db().affiliateProfile.create({
        data: { userId, code: newCode(), status: AffiliateStatus.PENDING, socialLink },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
      const joined = await db().affiliateProfile.findUnique({ where: { userId } });
      if (joined) return joined;
    }
  }
  throw new Error("Could not create an affiliate code.");
}

/**
 * Approve, reject, deactivate or reactivate an affiliate. Approving sets
 * up automatic payouts when their bank details are confirmed. Deactivating
 * stops future earnings and splits; buyers with their link still check out
 * normally, just without a split.
 */
export async function setAffiliateStatus(
  affiliateId: string,
  statusInput: unknown,
  actorId: string | null,
  noteInput?: unknown,
) {
  const status = typeof statusInput === "string" && statusInput in AffiliateStatus
    ? (statusInput as AffiliateStatus)
    : null;
  if (!status || status === AffiliateStatus.PENDING)
    throw new AffiliateActionError("Choose approve, reject, deactivate or reactivate.");
  const note = typeof noteInput === "string" && noteInput.trim() ? noteInput.trim().slice(0, 500) : null;
  const profile = await db().affiliateProfile.findUnique({ where: { userId: affiliateId } });
  if (!profile) throw new AffiliateActionError("Affiliate not found.", 404);
  if (profile.status !== status) {
    await db().$transaction(async (tx) => {
      await tx.affiliateProfile.update({
        where: { userId: affiliateId },
        data: { status, statusNote: note, reviewedAt: new Date(), reviewedById: actorId },
      });
      await audit("STATUS", { affiliateId, actorId, oldValue: { status: profile.status }, newValue: { status, note } }, tx);
      await tx.notification.create({
        data: {
          userId: affiliateId,
          title: {
            APPROVED: "You're approved as a SabiRole affiliate",
            REJECTED: "Your affiliate application wasn't approved",
            DEACTIVATED: "Your affiliate link has been paused",
            PENDING: "",
          }[status],
          message: {
            APPROVED: "Your link now earns commission on every internship payment it brings in.",
            REJECTED: note ? `Reason: ${note}` : "Contact support if you have questions.",
            DEACTIVATED: `Payments through your link no longer earn commission.${note ? ` Reason: ${note}` : ""}`,
            PENDING: "",
          }[status],
          type: status === "APPROVED" ? NotificationType.SUCCESS : NotificationType.WARNING,
          audience: LearnerAudience.INTERNSHIP,
        },
      });
    });
  }
  let subaccountCode = profile.subaccountCode;
  let setupError: string | null = null;
  if (status === AffiliateStatus.APPROVED && !subaccountCode) {
    subaccountCode = await ensureAffiliateSubaccount(affiliateId, actorId).catch((error) => {
      setupError = error instanceof Error ? error.message : "Subaccount setup failed.";
      return null;
    });
  }
  return { status, automaticPayouts: Boolean(subaccountCode), setupError };
}

/** Every fee checkout charges today (naira), to check a percentage against. */
export async function currentCheckoutFees() {
  const [programs, levels] = await Promise.all([
    db().internshipProgram.findMany({ where: { acceptanceFee: { gt: 0 } }, select: { acceptanceFee: true } }),
    db().internshipLevelFee.findMany({ where: { acceptanceFee: { gt: 0 } }, select: { acceptanceFee: true } }),
  ]);
  return [...new Set([...programs, ...levels].map((row) => row.acceptanceFee).filter((fee): fee is number => typeof fee === "number"))];
}

/**
 * The global affiliate percentage (admins only; the caller checks). Applies
 * to payments started from now on; past payments and earnings keep theirs.
 */
export async function setGlobalAffiliatePercent(percent: unknown, actorId: string) {
  const error = validateAffiliatePercent(percent, await currentCheckoutFees());
  if (error) throw new AffiliateActionError(error);
  const settings = await getPlatformSettings();
  if (settings.affiliateCommissionPercent === percent) return percent as number;
  await db().$transaction(async (tx) => {
    await tx.platformSettings.update({
      where: { id: "singleton" },
      data: { affiliateCommissionPercent: percent as number, updatedById: actorId },
    });
    await audit("GLOBAL_PERCENT", { actorId, oldValue: settings.affiliateCommissionPercent, newValue: percent }, tx);
  });
  return percent as number;
}

/** One affiliate's own percentage, or null to use the global one again. */
export async function setAffiliatePercentOverride(affiliateId: string, percent: unknown, actorId: string) {
  if (percent !== null) {
    const error = validateAffiliatePercent(percent, await currentCheckoutFees());
    if (error) throw new AffiliateActionError(error);
  }
  const profile = await db().affiliateProfile.findUnique({ where: { userId: affiliateId } });
  if (!profile) throw new AffiliateActionError("Affiliate not found.", 404);
  if (profile.commissionPercentOverride === percent) return;
  await db().$transaction(async (tx) => {
    await tx.affiliateProfile.update({
      where: { userId: affiliateId },
      data: { commissionPercentOverride: percent as number | null },
    });
    await audit("OVERRIDE_PERCENT", { affiliateId, actorId, oldValue: profile.commissionPercentOverride, newValue: percent }, tx);
  });
}

/**
 * A refunded or charged-back payment: the affiliate's commission on it
 * stops counting. MANUAL commissions leave the cash-out balance; a SPLIT
 * share was already settled by Paystack, so it's shown as reversed for an
 * admin to recover. Safe to repeat.
 */
export async function reverseAffiliateCommissionForReference(reference: string, reason: string) {
  const prisma = db();
  const payment = await prisma.internshipPayment.findUnique({
    where: { reference },
    select: {
      id: true,
      refundedAt: true,
      affiliateCommission: { select: { id: true, affiliateId: true, amount: true, method: true, reversedAt: true, affiliateNetKobo: true } },
    },
  });
  if (!payment) return { matched: false };
  if (!payment.refundedAt)
    await prisma.internshipPayment.update({ where: { id: payment.id }, data: { refundedAt: new Date() } });
  const commission = payment.affiliateCommission;
  if (!commission || commission.reversedAt) return { matched: true, reversed: false };
  const changed = await prisma.affiliateCommission.updateMany({
    where: { id: commission.id, reversedAt: null },
    data: { reversedAt: new Date(), reversalReason: reason.slice(0, 200) },
  });
  if (changed.count === 1) {
    const shown = commission.method === "SPLIT" && commission.affiliateNetKobo !== null
      ? Math.round(commission.affiliateNetKobo / 100)
      : commission.amount;
    await prisma.notification.create({
      data: {
        userId: commission.affiliateId,
        title: `${naira(shown)} commission reversed`,
        message: "A payment made through your link was refunded, so its commission no longer counts.",
        type: NotificationType.WARNING,
        audience: LearnerAudience.INTERNSHIP,
      },
    });
  }
  return { matched: true, reversed: changed.count === 1 };
}

export type PayoutRefusal =
  | "no_bank_details"
  | "below_minimum"
  | "already_pending";

/**
 * Cashes out the whole available balance, if it has reached the minimum,
 * bank details are saved and nothing is already waiting to be paid.
 */
export async function requestAffiliatePayout(affiliateId: string, automatic = false) {
  const { payoutMinimum } = await getAffiliateSettings();
  const result = await db().$transaction(async (tx) => {
    // One request at a time per affiliate, even if they tap twice.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`affiliate-payout:${affiliateId}`}))`;
    const profile = await tx.affiliateProfile.findUnique({ where: { userId: affiliateId } });
    if (!profile?.bankName || !profile.accountNumber || !profile.accountName)
      return { refused: "no_bank_details" as PayoutRefusal };
    const pending = await tx.affiliatePayout.findFirst({
      where: { affiliateId, status: "PENDING" },
      select: { id: true },
    });
    if (pending) return { refused: "already_pending" as PayoutRefusal };
    const { available } = await affiliateBalance(affiliateId, tx);
    if (available < payoutMinimum) return { refused: "below_minimum" as PayoutRefusal };
    const payout = await tx.affiliatePayout.create({
      data: {
        affiliateId,
        amount: available,
        automatic,
        bankName: profile.bankName,
        accountNumber: profile.accountNumber,
        accountName: profile.accountName,
      },
    });
    await tx.notification.create({
      data: {
        userId: affiliateId,
        title: automatic ? "Your month-end cash-out was requested" : "Cash-out requested",
        message: `${naira(payout.amount)} will be paid to ${profile.bankName} ${profile.accountNumber}. You'll be notified when it's sent.`,
        audience: LearnerAudience.INTERNSHIP,
      },
    });
    return { payout };
  });
  return { ...result, payoutMinimum };
}

/**
 * The end-of-month run (app/api/cron/affiliate-payouts): cashes out every
 * affiliate who chose it and whose balance has reached the minimum.
 */
export async function runMonthlyAffiliatePayouts() {
  await syncAffiliateCommissions();
  const profiles = await db().affiliateProfile.findMany({
    where: { autoMonthlyPayout: true },
    select: { userId: true },
  });
  let requested = 0;
  for (const { userId } of profiles) {
    const result = await requestAffiliatePayout(userId, true).catch((error) => {
      console.error("Month-end affiliate cash-out failed:", error);
      return null;
    });
    if (result?.payout) requested += 1;
  }
  return { checked: profiles.length, requested };
}

/** Everything an affiliate's dashboard shows. Affiliates never see Paystack. */
export async function affiliateDashboard(userId: string) {
  await syncAffiliateCommissions(userId);
  const prisma = db();
  const [profile, settings, balance, automatic, clicks, referrals, sales, payouts] = await Promise.all([
    prisma.affiliateProfile.findUniqueOrThrow({ where: { userId } }),
    getAffiliateSettings(),
    affiliateBalance(userId),
    affiliateSplitTotals(userId),
    prisma.affiliateClick.count({ where: { affiliateId: userId } }),
    prisma.affiliateReferral.findMany({
      where: { affiliateId: userId },
      orderBy: { registeredAt: "desc" },
      take: 100,
      select: {
        id: true,
        registeredAt: true,
        referredUser: { select: { name: true, profile: { select: { firstName: true, lastName: true } } } },
        commissions: {
          where: EARNED,
          select: { amount: true, createdAt: true, method: true, affiliateNetKobo: true },
        },
      },
    }),
    prisma.affiliateCommission.findMany({
      where: { affiliateId: userId },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        createdAt: true,
        method: true,
        percent: true,
        paymentAmount: true,
        amount: true,
        paystackFeeKobo: true,
        affiliateNetKobo: true,
        reversedAt: true,
        internshipPayment: { select: { status: true, refundedAt: true } },
      },
    }),
    prisma.affiliatePayout.findMany({
      where: { affiliateId: userId },
      orderBy: { requestedAt: "desc" },
      take: 24,
      select: {
        id: true,
        amount: true,
        status: true,
        automatic: true,
        requestedAt: true,
        processedAt: true,
        adminNote: true,
      },
    }),
  ]);
  const displayName = (row: (typeof referrals)[number]) => {
    const first = row.referredUser.profile?.firstName?.trim() || row.referredUser.name?.trim().split(/\s+/)[0] || "New member";
    const last = row.referredUser.profile?.lastName?.trim() || row.referredUser.name?.trim().split(/\s+/)[1] || "";
    return last ? `${first} ${last[0]}.` : first;
  };
  const kobo = (value: number | null) => (value === null ? null : Math.round(value) / 100);
  return {
    code: profile.code,
    link: inviteUrl(profile.code),
    status: profile.status,
    statusNote: profile.statusNote,
    commissionPercent: effectivePercent(profile.commissionPercentOverride, settings.commissionPercent),
    payoutMinimum: settings.payoutMinimum,
    // Bank details are confirmed through Paystack; automatic payouts are on
    // once approved with confirmed details.
    bankDetails: profile.bankName
      ? {
          bankName: profile.bankName,
          accountNumber: profile.accountNumber!,
          accountName: profile.accountName!,
          verified: Boolean(profile.bankVerifiedAt),
        }
      : null,
    automaticPayouts: Boolean(profile.subaccountCode),
    autoMonthlyPayout: profile.autoMonthlyPayout,
    joinedAt: profile.joinedAt.toISOString(),
    stats: {
      clicks,
      signUps: referrals.length,
      paid: referrals.filter((row) => row.commissions.length > 0).length,
    },
    balance,
    automatic: {
      sales: automatic.sales,
      net: automatic.netKobo / 100,
      fees: automatic.feesKobo / 100,
      reversed: automatic.reversedNetKobo / 100,
    },
    // First name and last initial only: affiliates don't need people's details.
    people: referrals.map((row) => ({
      id: row.id,
      name: displayName(row),
      joinedAt: row.registeredAt.toISOString(),
      earned: row.commissions.reduce(
        (total, commission) =>
          total +
          (commission.method === "SPLIT" && commission.affiliateNetKobo !== null
            ? commission.affiliateNetKobo / 100
            : commission.amount),
        0,
      ),
      paidAt: row.commissions[0]?.createdAt.toISOString() ?? null,
    })),
    // One row per sale: what they earned and how it reaches them.
    sales: sales.map((sale) => {
      const reversed = Boolean(sale.reversedAt || sale.internshipPayment.refundedAt || sale.internshipPayment.status !== "PAID");
      const fee = sale.method === "SPLIT" ? kobo(sale.paystackFeeKobo) : null;
      return {
        id: sale.id,
        date: sale.createdAt.toISOString(),
        payment: sale.paymentAmount,
        percent: sale.percent,
        gross: sale.amount,
        fee,
        net: sale.method === "SPLIT" ? (kobo(sale.affiliateNetKobo) ?? (fee === null ? null : sale.amount - fee)) : sale.amount,
        method: sale.method,
        settlement: reversed
          ? ("REVERSED" as const)
          : sale.method === "SPLIT"
            ? ("PAID_AUTOMATICALLY" as const)
            : ("IN_BALANCE" as const),
      };
    }),
    payouts: payouts.map((payout) => ({
      ...payout,
      requestedAt: payout.requestedAt.toISOString(),
      processedAt: payout.processedAt?.toISOString() ?? null,
    })),
  };
}
export type AffiliateDashboard = Awaited<ReturnType<typeof affiliateDashboard>>;
