import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/route-guards";
import { getPrisma } from "@/lib/prisma";
import { getAcceptanceFee } from "@/lib/internship-levels";
import { applyPromoCode } from "@/lib/promo-codes";
import { feeAfterTrial, trialCredit } from "@/lib/internship-trial";

// Shows the applicant their fee with a promo code. Nothing is saved: the code
// is sent again, and checked again, when they pay.
export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId)
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 },
    );

  const body = await request.json().catch(() => null);
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!code)
    return NextResponse.json(
      { message: "Enter your promo code." },
      { status: 400 },
    );

  try {
    const application = await getPrisma().internshipApplication.findFirst({
      where: { studentId: userId },
      include: { program: true },
      orderBy: { createdAt: "desc" },
    });
    const usualFee =
      application &&
      (await getAcceptanceFee(application.programId, application.levelId));
    if (!application || usualFee === null)
      return NextResponse.json(
        { message: "No internship application found." },
        { status: 404 },
      );

    const promo = applyPromoCode(
      code,
      application,
      feeAfterTrial(usualFee, await trialCredit(userId)),
    );
    if ("error" in promo)
      return NextResponse.json({ message: promo.error }, { status: 400 });
    return NextResponse.json(promo);
  } catch (error) {
    console.error("Failed to check promo code:", error);
    return NextResponse.json(
      { message: "Unable to check that code. Please try again." },
      { status: 500 },
    );
  }
}
