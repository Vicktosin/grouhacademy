import { NextResponse } from "next/server";
import { markCancelledPayment } from "@/lib/payment-trouble";
import { getCurrentUserId } from "@/lib/route-guards";

/** The payment page calls this when Paystack sends someone back because they cancelled. Body: { reference }. */
export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { reference?: unknown } | null;
  if (typeof body?.reference !== "string" || !body.reference || body.reference.length > 200)
    return NextResponse.json({ error: "Missing payment reference." }, { status: 400 });
  return NextResponse.json({ cancelled: await markCancelledPayment(body.reference, userId) });
}
