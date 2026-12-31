import { settleLearningModeOnPayment } from "@/lib/learning-mode";
import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { Prisma } from "@/generated/prisma/client";
import { reverseAffiliateCommissionForReference } from "@/lib/affiliates";
import { getPrisma } from "@/lib/prisma";
import { verifyTransaction } from "@/lib/paystack";
import {
  handlePaystackWebhookEvent,
  settleSuccessfulPaystackPayment,
  type PaystackSettlementPrisma,
  type PaystackWebhookEvent,
} from "@/lib/paystack-webhook";
import { activatePromotion } from "@/lib/internship-progression";
import { isTrialTransaction, refundTrial, settleTrialPayment } from "@/lib/trial-payments";

export function isValidPaystackSignature(
  rawBody: string,
  signature: string,
  secretKey: string,
) {
  if (!signature) return false;
  const expected = createHmac("sha512", secretKey)
    .update(rawBody)
    .digest("hex");
  const receivedBuffer = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  return (
    receivedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(receivedBuffer, expectedBuffer)
  );
}

export async function POST(request: Request) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json(
      { message: "Paystack is not configured." },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";
  if (!isValidPaystackSignature(rawBody, signature, secretKey)) {
    console.warn("[paystack-webhook] Rejected request with invalid signature.");
    return NextResponse.json(
      { message: "Invalid Paystack signature." },
      { status: 401 },
    );
  }

  let payload: { event?: string; data?: Record<string, unknown> };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { message: "Malformed Paystack payload." },
      { status: 400 },
    );
  }

  const prisma = getPrisma();
  console.info("[paystack-webhook] Received event.", {
    event: payload.event,
    reference:
      typeof payload.data?.reference === "string" ? payload.data.reference : undefined,
  });

  try {
    const result = await handlePaystackWebhookEvent(payload, {
      async claim(key, event, reference) {
        try {
          await prisma.paystackWebhookEvent.create({ data: { key, event, reference } });
          return true;
        } catch (error) {
          if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002")
            throw error;
          // Seen before: handle it again only if that attempt didn't finish.
          const seen = await prisma.paystackWebhookEvent.findUnique({ where: { key } });
          return !seen?.processedAt;
        }
      },
      async markProcessed(key) {
        await prisma.paystackWebhookEvent.update({
          where: { key },
          data: { processedAt: new Date() },
        });
      },
      verify: (reference) =>
        verifyTransaction(reference) as ReturnType<
          Parameters<typeof handlePaystackWebhookEvent>[1]["verify"]
        >,
      async settle(event) {
        const transaction = event.data as Parameters<typeof settleTrialPayment>[0];
        if (isTrialTransaction(transaction)) {
          const trial = await settleTrialPayment(transaction);
          if (!trial.ok) console.warn("[paystack-webhook] Trial not started.", { reference: transaction.reference, message: trial.message });
          return { updatedInternshipPayment: false, reason: trial.ok ? "trial" : "trial_mismatch" };
        }
        return settleSuccessfulPaystackPayment(
          prisma as unknown as PaystackSettlementPrisma,
          event as PaystackWebhookEvent,
        );
      },
      async afterInternshipPaid(reference) {
        const paid = await prisma.internshipPayment.findUnique({
          where: { reference },
          select: { applicationId: true },
        });
        if (!paid) return;
        // Self-paced or cohort, when only one is allowed (else the intern chooses).
        await settleLearningModeOnPayment(paid.applicationId).catch((error) =>
          console.error("[paystack-webhook] Learning mode failed.", error),
        );
        // A paid move up to the next level becomes the intern's current level.
        await activatePromotion(paid.applicationId).catch((error) =>
          console.error("[paystack-webhook] Promotion activation failed.", error),
        );
      },
      reverse: async (reference, reason) =>
        (await refundTrial(reference)) || reverseAffiliateCommissionForReference(reference, reason),
    });
    console.info("[paystack-webhook] Handled event.", {
      event: payload.event,
      status: result.status,
    });
    return NextResponse.json({ status: "success" });
  } catch (error) {
    // Left unprocessed: Paystack redelivers and it's handled then.
    console.error(
      "[paystack-webhook] Event failed; Paystack will retry.",
      error instanceof Error ? error.message : error,
    );
    return NextResponse.json({ message: "Temporary failure." }, { status: 500 });
  }
}
