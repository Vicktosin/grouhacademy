import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-guards";
import {
  affiliateBalance,
  affiliateSplitTotals,
  effectivePercent,
  getAffiliateSettings,
  setGlobalAffiliatePercent,
  syncAffiliateCommissions,
} from "@/lib/affiliates";
import { affiliateErrorResponse } from "@/lib/affiliate-api";
import { getPlatformSettings } from "@/lib/platform-settings";
import { getPrisma } from "@/lib/prisma";

/** The Affiliates admin page: settings, cash-out requests and every affiliate. */
export async function GET() {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;

  await syncAffiliateCommissions();
  const prisma = getPrisma();
  const [settings, profiles, payouts, changes] = await Promise.all([
    getAffiliateSettings(),
    prisma.affiliateProfile.findMany({
      orderBy: { joinedAt: "desc" },
      include: {
        user: { select: { name: true, email: true } },
        _count: { select: { clicks: true, referrals: true } },
        referrals: {
          where: { commissions: { some: { internshipPayment: { status: "PAID" } } } },
          select: { id: true },
        },
      },
    }),
    prisma.affiliatePayout.findMany({
      orderBy: [{ status: "asc" }, { requestedAt: "desc" }],
      take: 300,
      include: { affiliate: { select: { user: { select: { name: true, email: true } } } } },
    }),
    prisma.affiliateAuditLog.findMany({
      where: { action: { in: ["GLOBAL_PERCENT", "OVERRIDE_PERCENT", "STATUS", "BANK_CHANGE", "SUBACCOUNT"] } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  const actorIds = [...new Set(changes.map((row) => row.actorId).filter((id): id is string => Boolean(id)))];
  const actors = new Map(
    (await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true, email: true } }))
      .map((user) => [user.id, user.name?.trim() || user.email]),
  );
  const names = new Map(profiles.map((profile) => [profile.userId, profile.user.name?.trim() || profile.user.email]));

  const affiliates = await Promise.all(
    profiles.map(async (profile) => ({
      id: profile.userId,
      name: profile.user.name?.trim() || profile.user.email,
      email: profile.user.email,
      code: profile.code,
      joinedAt: profile.joinedAt.toISOString(),
      clicks: profile._count.clicks,
      signUps: profile._count.referrals,
      paid: profile.referrals.length,
      status: profile.status,
      statusNote: profile.statusNote,
      socialLink: profile.socialLink,
      percentOverride: profile.commissionPercentOverride,
      effectivePercent: effectivePercent(profile.commissionPercentOverride, settings.commissionPercent),
      automaticPayouts: Boolean(profile.subaccountCode),
      autoMonthlyPayout: profile.autoMonthlyPayout,
      bankDetails: profile.bankName
        ? {
            bankName: profile.bankName,
            accountNumber: profile.accountNumber,
            accountName: profile.accountName,
            verified: Boolean(profile.bankVerifiedAt),
          }
        : null,
      ...(await affiliateBalance(profile.userId)),
      automatic: await affiliateSplitTotals(profile.userId).then((totals) => ({
        sales: totals.sales,
        net: totals.netKobo / 100,
        fees: totals.feesKobo / 100,
        reversed: totals.reversedNetKobo / 100,
      })),
    })),
  );

  return NextResponse.json({
    settings,
    affiliates,
    payouts: payouts.map((payout) => ({
      id: payout.id,
      name: payout.affiliate.user.name?.trim() || payout.affiliate.user.email,
      email: payout.affiliate.user.email,
      amount: payout.amount,
      status: payout.status,
      automatic: payout.automatic,
      bankName: payout.bankName,
      accountNumber: payout.accountNumber,
      accountName: payout.accountName,
      requestedAt: payout.requestedAt.toISOString(),
      processedAt: payout.processedAt?.toISOString() ?? null,
      adminNote: payout.adminNote,
    })),
    changes: changes.map((row) => ({
      id: row.id,
      action: row.action,
      affiliate: row.affiliateId ? (names.get(row.affiliateId) ?? row.affiliateId) : null,
      by: row.actorId ? (actors.get(row.actorId) ?? "Unknown") : "System",
      oldValue: row.oldValue,
      newValue: row.newValue,
      at: row.createdAt.toISOString(),
    })),
  });
}

/**
 * Body: { commissionPercent, payoutMinimum }. A new percentage applies to
 * payments started from now on; commissions already earned keep theirs.
 * It must leave the affiliate's share able to cover Paystack's fee, and
 * every change is audit-logged.
 */
export async function PATCH(request: Request) {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const percent = body?.commissionPercent;
  const minimum = body?.payoutMinimum;
  if (typeof minimum !== "number" || !Number.isInteger(minimum) || minimum < 1 || minimum > 10_000_000)
    return NextResponse.json(
      { error: "The minimum cash-out must be a whole naira amount above zero." },
      { status: 400 },
    );
  try {
    await setGlobalAffiliatePercent(percent, adminId);
  } catch (error) {
    return affiliateErrorResponse(error, "Unable to save the commission.");
  }
  const current = await getPlatformSettings();
  if (current.affiliatePayoutMinimum !== minimum)
    await getPrisma().platformSettings.update({
      where: { id: "singleton" },
      data: { affiliatePayoutMinimum: minimum, updatedById: adminId },
    });
  return NextResponse.json({ settings: await getAffiliateSettings() });
}
