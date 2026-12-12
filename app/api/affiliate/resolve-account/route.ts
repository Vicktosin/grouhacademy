import { NextResponse } from "next/server";
import { resolveBankAccountFor } from "@/lib/affiliates";
import { affiliateErrorResponse } from "@/lib/affiliate-api";
import { getCurrentUserId } from "@/lib/route-guards";

/**
 * Body: { bankCode, accountNumber }. Returns the name on the account, for
 * the person to confirm it's theirs. Signed-in only, 10 lookups an hour.
 */
export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId)
    return NextResponse.json({ error: "Sign in to the Affiliate Program." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    const account = await resolveBankAccountFor(userId, body?.bankCode, body?.accountNumber);
    return NextResponse.json({ bankName: account.bankName, accountName: account.accountName });
  } catch (error) {
    return affiliateErrorResponse(error, "Unable to look up that account.");
  }
}
