import { NextResponse } from "next/server";
import { listBanks } from "@/lib/paystack";
import { getCurrentUserId } from "@/lib/route-guards";

/** Banks for the bank-details dropdown (Paystack's list, cached). */
export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId)
    return NextResponse.json({ error: "Sign in to the Affiliate Program." }, { status: 401 });
  try {
    return NextResponse.json({ banks: await listBanks() });
  } catch (error) {
    console.error("Failed to load banks:", error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: "We couldn't load the list of banks. Please try again shortly." },
      { status: 502 },
    );
  }
}
