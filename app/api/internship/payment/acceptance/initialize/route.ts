import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/lib/route-guards";
import { getPrisma } from "@/lib/prisma";
import { getAcceptanceFee, getEntryLevel } from "@/lib/internship-levels";
import { applyPromoCode } from "@/lib/promo-codes";
import { TRIAL, canStartTrial, feeAfterTrial, trialCredit } from "@/lib/internship-trial";
import { TRIAL_PURPOSE } from "@/lib/trial-payments";
import { checkoutAffiliateSplit, type AffiliateSplitSnapshot } from "@/lib/affiliates";

function callbackUrl(request: Request) {
  return new URL(
    "/internship/payment/callback",
    process.env.NEXT_PUBLIC_APP_URL || request.url,
  ).toString();
}

/** Where Paystack sends someone who presses cancel. */
function cancelUrl(request: Request, reference: string) {
  const url = new URL("/internship/payment", process.env.NEXT_PUBLIC_APP_URL || request.url);
  url.searchParams.set("cancelled", reference);
  return url.toString();
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json(
      {
        message:
          "Paystack is not configured. Add PAYSTACK_SECRET_KEY to the server environment.",
      },
      { status: 503 },
    );
  }

  const prisma = getPrisma();
  let pendingApplicationId: string | null = null;

  try {
    const body = await request.json().catch(() => null);
    const programSlug =
      typeof body?.programSlug === "string" ? body.programSlug.trim() : null;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    let application = await prisma.internshipApplication.findFirst({
      where: { studentId: userId },
      include: { program: true, payment: true },
      orderBy: { createdAt: "desc" },
    });

    // A specific application of the user's own, e.g. a queued move up to the
    // next level, which isn't their current application until it's paid.
    const applicationId =
      typeof body?.applicationId === "string" ? body.applicationId : null;
    if (applicationId) {
      application = await prisma.internshipApplication.findFirst({
        where: { id: applicationId, studentId: userId },
        include: { program: true, payment: true },
      });
    } else if (programSlug) {
      const program = await prisma.internshipProgram.findUnique({
        where: { slug: programSlug },
        select: { id: true, status: true },
      });

      if (!program || program.status !== "PUBLISHED") {
        return NextResponse.json(
          { message: "Internship program not found." },
          { status: 404 },
        );
      }

      const key = {
        studentId: userId,
        programId: program.id,
        levelId: (await getEntryLevel()).id,
      };
      application = await prisma.internshipApplication.upsert({
        where: { studentId_programId_levelId: key },
        create: key,
        update: {},
        include: { program: true, payment: true },
      });
    }

    if (!application || !user) {
      return NextResponse.json(
        { message: "No internship application found." },
        { status: 404 },
      );
    }

    if (application.payment?.status === "PAID") {
      return NextResponse.json(
        { message: "Your acceptance fee has already been paid." },
        { status: 409 },
      );
    }

    // Each level of a track has its own fee.
    const levelFee = await getAcceptanceFee(
      application.programId,
      application.levelId,
    );
    if (levelFee === null) {
      return NextResponse.json(
        { message: "The fee for this level hasn't been set yet." },
        { status: 409 },
      );
    }

    // The 7-day trial, instead of the fee. Its own record and reference, so it
    // can never settle (or be mistaken for) the acceptance fee.
    if (body?.plan === "trial") {
      if (!(await canStartTrial(application, levelFee)))
        return NextResponse.json(
          { message: "The 7-day trial is for new interns who haven't paid before." },
          { status: 409 },
        );
      const reference = `trial_${application.id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
      const pending = { reference, amount: TRIAL.amount, currency: "NGN", status: "PENDING" as const };
      const trial = await prisma.internshipTrial.upsert({
        where: { applicationId: application.id },
        create: { applicationId: application.id, ...pending },
        update: {},
      });
      // Never resets one that a payment has just started.
      if (trial.reference !== reference)
        await prisma.internshipTrial.updateMany({
          where: { id: trial.id, status: { not: "PAID" } },
          data: pending,
        });
      const response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: user.email,
          amount: TRIAL.amount * 100,
          currency: "NGN",
          reference,
          metadata: { applicationId: application.id, purpose: TRIAL_PURPOSE, cancel_action: cancelUrl(request, reference) },
          callback_url: callbackUrl(request),
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.status)
        return NextResponse.json(
          { message: data?.message || "Paystack rejected the payment request." },
          { status: 502 },
        );
      return NextResponse.json({
        authorization_url: data.data.authorization_url,
        reference,
      });
    }

    // What they paid for a trial counts towards the fee.
    const usualFee = feeAfterTrial(levelFee, await trialCredit(userId));

    // Only the code comes from the browser; the price it gives is set here. A
    // code that doesn't work stops the payment rather than charging full price.
    const promoCode =
      typeof body?.promoCode === "string" ? body.promoCode.trim() : "";
    const promo = promoCode
      ? applyPromoCode(promoCode, application, usualFee)
      : null;
    if (promo && "error" in promo) {
      return NextResponse.json({ message: promo.error }, { status: 400 });
    }
    const acceptanceFee = promo?.acceptanceFee ?? usualFee;

    // The random part keeps two taps in the same millisecond apart. The
    // "acceptance_<applicationId>_" prefix is what settlement matches on.
    const reference = `acceptance_${application.id}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
    const amountKobo = acceptanceFee * 100;

    // Affiliate split, decided here on the server from who the buyer was
    // credited to at sign-up; nothing from the browser is used.
    let affiliate = await checkoutAffiliateSplit(userId, amountKobo).catch((error) => {
      console.error("Affiliate split lookup failed; continuing without a split:", error instanceof Error ? error.message : error);
      return null;
    });

    // Persist the pending record before sending the user to Paystack. This
    // gives verification an account-owned reference to settle and preserves
    // failed initialization attempts for operational follow-up.
    pendingApplicationId = application.id;
    await prisma.internshipPayment.upsert({
      where: { applicationId: application.id },
      create: {
        applicationId: application.id,
        reference,
        amount: acceptanceFee,
        currency: "NGN",
        status: "PENDING",
        affiliateSplit: affiliate?.snapshot ?? undefined,
      },
      update: {
        reference,
        amount: acceptanceFee,
        currency: "NGN",
        status: "PENDING",
        paidAt: null,
        affiliateSplit: affiliate?.snapshot ?? undefined,
      },
    });

    const initialize = (split: typeof affiliate) =>
      fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: user.email,
          amount: amountKobo,
          currency: "NGN",
          reference,
          metadata: {
            applicationId: application.id,
            purpose: "internship_acceptance_fee",
            cancel_action: cancelUrl(request, reference),
            ...(promo ? { promoCode: promo.code } : {}),
            ...(split?.metadata ?? {}),
          },
          callback_url: callbackUrl(request),
          ...(split?.paystack ?? {}),
        }),
      }).then(async (res) => ({ response: res, data: await res.json().catch(() => null) }));

    let { response, data } = await initialize(affiliate);
    // Paystack turned down the split (e.g. the subaccount was disabled on
    // their side): the buyer still pays, and the affiliate's commission is
    // recorded for a cash-out instead.
    if ((!response.ok || !data?.status) && affiliate?.snapshot.split && response.status < 500) {
      console.warn("[paystack] Split initialize rejected; retrying without a split.", { reference });
      const snapshot: AffiliateSplitSnapshot = {
        ...affiliate.snapshot,
        split: false,
        reason: "no_subaccount",
        subaccountCode: undefined,
        transactionChargeKobo: undefined,
        affiliateGrossKobo: undefined,
      };
      affiliate = { snapshot, paystack: {}, metadata: { ...affiliate.metadata, affiliateSplit: false } };
      await prisma.internshipPayment.update({
        where: { applicationId: application.id },
        data: { affiliateSplit: snapshot },
      });
      ({ response, data } = await initialize(affiliate));
    }
    if (!response.ok || !data?.status) {
      await prisma.internshipPayment.update({
        where: { applicationId: application.id },
        data: { status: "FAILED" },
      });
      return NextResponse.json(
        { message: data?.message || "Paystack rejected the payment request." },
        { status: 502 },
      );
    }

    return NextResponse.json({
      authorization_url: data.data.authorization_url,
      reference,
    });
  } catch (error) {
    if (pendingApplicationId) {
      try {
        await prisma.internshipPayment.update({
          where: { applicationId: pendingApplicationId },
          data: { status: "FAILED" },
        });
      } catch (recordError) {
        console.error(
          "Failed to mark payment initialization as failed:",
          recordError,
        );
      }
    }
    console.error("Failed to initialize acceptance fee payment:", error);
    return NextResponse.json(
      { message: "Unable to initialize payment." },
      { status: 500 },
    );
  }
}
