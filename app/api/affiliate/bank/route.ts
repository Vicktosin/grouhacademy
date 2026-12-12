import { NextResponse } from "next/server";
import { confirmAffiliateBank } from "@/lib/affiliates";
import { affiliateErrorResponse } from "@/lib/affiliate-api";
import { getPrisma } from "@/lib/prisma";
import { getCurrentUserId } from "@/lib/route-guards";

/**
 * Body: { bankCode, accountNumber, accountName }: the details the affiliate
 * looked up and confirmed. Paystack checks them again before they're saved.
 */
export async function PUT(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId)
    return NextResponse.json({ error: "Sign in to the Affiliate Program." }, { status: 401 });
  const profile = await getPrisma().affiliateProfile.findUnique({
    where: { userId },
    select: { userId: true },
  });
  if (!profile)
    return NextResponse.json({ error: "Join the Affiliate Program first." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    const saved = await confirmAffiliateBank(
      userId,
      { bankCode: body?.bankCode, accountNumber: body?.accountNumber, accountName: body?.accountName },
      userId,
    );
    return NextResponse.json(saved);
  } catch (error) {
    return affiliateErrorResponse(error, "Unable to save your bank details.");
  }
}
