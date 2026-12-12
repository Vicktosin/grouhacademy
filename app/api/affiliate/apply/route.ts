import { NextResponse } from "next/server";
import {
  applyAsCreator,
  confirmAffiliateBank,
  isAffiliateEligible,
  joinAffiliateProgram,
} from "@/lib/affiliates";
import { affiliateErrorResponse } from "@/lib/affiliate-api";
import { getCurrentUserId } from "@/lib/route-guards";

/**
 * A creator applies to the Affiliate Program. Body: { socialLink, bankCode,
 * accountNumber, accountName } (bank details looked up and confirmed). They
 * get their link straight away; it earns once an admin approves them.
 */
export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId)
    return NextResponse.json({ error: "Create an account or sign in first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    // Admitted interns join straight away, as they always have.
    const profile = (await isAffiliateEligible(userId))
      ? await joinAffiliateProgram(userId)
      : await applyAsCreator(userId, body?.socialLink);
    let bankError: string | null = null;
    if (body?.bankCode || body?.accountNumber) {
      await confirmAffiliateBank(
        userId,
        { bankCode: body.bankCode, accountNumber: body.accountNumber, accountName: body.accountName },
        userId,
      ).catch((error) => {
        bankError = error instanceof Error ? error.message : "Bank details weren't saved.";
      });
    }
    return NextResponse.json({ code: profile.code, status: profile.status, bankError }, { status: 201 });
  } catch (error) {
    return affiliateErrorResponse(error, "Unable to send your application.");
  }
}
