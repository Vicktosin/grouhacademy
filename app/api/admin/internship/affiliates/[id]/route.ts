import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/api-guards";
import {
  ensureAffiliateSubaccount,
  setAffiliatePercentOverride,
  setAffiliateStatus,
} from "@/lib/affiliates";
import { affiliateErrorResponse } from "@/lib/affiliate-api";

type Params = { params: Promise<{ id: string }> };

/**
 * One affiliate, admins only. Body, one of:
 *   { action: "status", status: "APPROVED" | "REJECTED" | "DEACTIVATED", note? }
 *   { action: "percent", percent: number | null }   (null: use the global one)
 *   { action: "subaccount" }   (retry automatic-payout setup)
 * Percentage changes apply to payments started afterwards and are
 * audit-logged; earnings already recorded never change.
 */
export async function PATCH(request: Request, { params }: Params) {
  const adminId = await requireAdminApi();
  if (adminId instanceof NextResponse) return adminId;
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    if (body?.action === "status") {
      const result = await setAffiliateStatus(id, body.status, adminId, body.note);
      return NextResponse.json(result);
    }
    if (body?.action === "percent") {
      await setAffiliatePercentOverride(id, body.percent ?? null, adminId);
      return NextResponse.json({ ok: true });
    }
    if (body?.action === "subaccount") {
      const code = await ensureAffiliateSubaccount(id, adminId);
      if (!code)
        return NextResponse.json(
          { error: "Automatic payouts need an approved affiliate with bank details confirmed through Paystack." },
          { status: 409 },
        );
      return NextResponse.json({ automaticPayouts: true });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    return affiliateErrorResponse(error, "Unable to update the affiliate.");
  }
}
