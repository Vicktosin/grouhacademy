import { recordAffiliateCommission } from "@/lib/affiliates";

export type PaystackWebhookEvent = {
  event?: string;
  status?: string;
  reference?: string | null;
  amount?: number | string | null;
  currency?: string | null;
  metadata?: Record<string, unknown> | null;
  data?: {
    event?: string;
    status?: string;
    reference?: string | null;
    amount?: number | string | null;
    currency?: string | null;
    metadata?: Record<string, unknown> | null;
  };
};

export type PaystackSettlementPrisma = {
  internshipPayment: {
    findUnique(args: Record<string, unknown>): Promise<{
      id: string;
      applicationId: string;
      status: string;
      amount: number;
      currency: string;
      application: {
        id: string;
        programId: string;
        levelId: string;
        cohortId: string | null;
        learningMode: "SELF_PACED" | "COHORT" | null;
      } | null;
    } | null>;
    update(args: Record<string, unknown>): Promise<unknown>;
  };
  payment: {
    findUnique(args: Record<string, unknown>): Promise<{
      id: string;
      status: string;
      amount: number;
      currency: string;
    } | null>;
    update(args: Record<string, unknown>): Promise<unknown>;
  };
  internshipApplication: {
    update(args: Record<string, unknown>): Promise<unknown>;
  };
  internshipCohort: {
    findFirst(
      args: Record<string, unknown>,
    ): Promise<{ id: string; startDate?: Date; endDate?: Date } | null>;
  };
};

function amountInSmallestUnit(value: number | string | null | undefined) {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export async function settleSuccessfulPaystackPayment(
  prisma: PaystackSettlementPrisma,
  payload: PaystackWebhookEvent,
) {
  const eventData = payload.data ?? payload;
  const reference =
    typeof eventData.reference === "string" ? eventData.reference : null;
  const status = eventData.status ?? payload.status;
  const metadata = (eventData.metadata ?? payload.metadata ?? {}) as Record<
    string,
    unknown
  >;
  const applicationId =
    typeof metadata.applicationId === "string"
      ? metadata.applicationId
      : undefined;
  const purpose =
    typeof metadata.purpose === "string" ? metadata.purpose : undefined;
  const paystackAmount = amountInSmallestUnit(
    eventData.amount ?? payload.amount,
  );
  const paystackCurrency =
    typeof eventData.currency === "string"
      ? eventData.currency
      : payload.currency;

  if (status !== "success") {
    return {
      updatedInternshipPayment: false,
      updatedGenericPayment: false,
      ignored: true,
      reason: "unsuccessful_status",
    };
  }

  if (!reference || paystackAmount === null || !paystackCurrency) {
    console.warn(
      "[paystack-webhook] Successful event missing reference, amount, or currency.",
    );
    return {
      updatedInternshipPayment: false,
      updatedGenericPayment: false,
      ignored: true,
      reason: "incomplete_payment_data",
    };
  }

  let updatedInternshipPayment = false;
  let updatedGenericPayment = false;

  if (
    purpose === "internship_acceptance_fee" ||
    reference.startsWith("acceptance_")
  ) {
    const include = { application: { include: { program: true } } };
    // Each new payment attempt replaces the reference stored on the
    // application's payment, but an earlier attempt can still complete (a
    // bank transfer made after the applicant tapped Pay again). Our references
    // embed the application id, so an earlier one is matched to that
    // application's payment; the amount check below still applies.
    const supersededFor =
      applicationId && reference.startsWith(`acceptance_${applicationId}_`)
        ? applicationId
        : null;
    const internshipPayment =
      (await prisma.internshipPayment
        .findUnique({ where: { reference }, include })
        .catch(() => null)) ??
      (supersededFor
        ? await prisma.internshipPayment
            .findUnique({ where: { applicationId: supersededFor }, include })
            .catch(() => null)
        : null);

    if (
      internshipPayment &&
      internshipPayment.amount * 100 === paystackAmount &&
      internshipPayment.currency === paystackCurrency &&
      internshipPayment.application
    ) {
      if (internshipPayment.status === "PAID") {
        // Settled by the browser's verify first; make sure the affiliate's
        // commission exists (recording it again is a no-op).
        await recordAffiliateCommission(
          internshipPayment.id,
          eventData as Parameters<typeof recordAffiliateCommission>[1],
        );
        return {
          updatedInternshipPayment: false,
          updatedGenericPayment: false,
          ignored: false,
          reason: "already_settled",
        };
      }

      // Store the reference that was actually paid.
      await prisma.internshipPayment.update({
        where: { id: internshipPayment.id },
        data: { status: "PAID", paidAt: new Date(), reference },
      });
      await recordAffiliateCommission(
        internshipPayment.id,
        eventData as Parameters<typeof recordAffiliateCommission>[1],
      );

      updatedInternshipPayment = true;
      // The caller then settles self-paced vs cohort
      // (lib/learning-mode settleLearningModeOnPayment).
    } else if (internshipPayment) {
      console.warn("[paystack-webhook] Acceptance payment validation failed.", {
        reference,
      });
      return {
        updatedInternshipPayment: false,
        updatedGenericPayment: false,
        ignored: true,
        reason: "payment_mismatch",
      };
    }
  }

  if (purpose === "internship_premium" || reference.startsWith("premium_")) {
    const genericPayment = await prisma.payment
      .findUnique({ where: { reference } })
      .catch(() => null);

    if (
      genericPayment &&
      genericPayment.amount * 100 === paystackAmount &&
      genericPayment.currency === paystackCurrency
    ) {
      if (genericPayment.status === "PAID") {
        return {
          updatedInternshipPayment,
          updatedGenericPayment: false,
          ignored: false,
          reason: "already_settled",
        };
      }

      await prisma.payment.update({
        where: { reference },
        data: { status: "PAID", paidAt: new Date() },
      });
      updatedGenericPayment = true;
    } else if (genericPayment) {
      console.warn("[paystack-webhook] Premium payment validation failed.", {
        reference,
      });
      return {
        updatedInternshipPayment: false,
        updatedGenericPayment: false,
        ignored: true,
        reason: "payment_mismatch",
      };
    }
  }

  if (!updatedInternshipPayment && !updatedGenericPayment) {
    console.warn(
      "[paystack-webhook] Successful event did not match a stored payment.",
      { reference, applicationId, purpose },
    );
  }

  return {
    updatedInternshipPayment,
    updatedGenericPayment,
    ignored: false,
    reason:
      updatedInternshipPayment || updatedGenericPayment
        ? "settled"
        : "unmatched",
  };
}

// ── Webhook events ─────────────────────────────────────────────────────────────

/** A stable key for one webhook event, so a redelivery is recognised. */
export function paystackEventKey(payload: { event?: string; data?: Record<string, unknown> }) {
  const data = payload.data ?? {};
  const transaction = (data.transaction ?? {}) as Record<string, unknown>;
  const id =
    data.id ??
    data.refund_reference ??
    data.reference ??
    data.transaction_reference ??
    transaction.reference;
  if (id === undefined || id === null || id === "") return null;
  // A dispute changes state under one id; each state is its own event.
  const state = payload.event?.startsWith("charge.dispute") ? `:${String(data.status ?? "")}` : "";
  return `${payload.event ?? "unknown"}:${String(id)}${state}`;
}

/** The transaction reference a refund or dispute event is about. */
export function reversalReference(payload: { event?: string; data?: Record<string, unknown> }) {
  const data = payload.data ?? {};
  const transaction = (data.transaction ?? {}) as Record<string, unknown>;
  const reference = data.transaction_reference ?? transaction.reference ?? data.reference;
  return typeof reference === "string" && reference ? reference : null;
}

export type WebhookDeps = {
  /** Claims the event: false when it was already fully handled. */
  claim(key: string, event: string, reference: string | null): Promise<boolean>;
  markProcessed(key: string): Promise<void>;
  verify(reference: string): Promise<{
    status?: string;
    reference?: string;
    amount?: number;
    currency?: string;
    metadata?: Record<string, unknown> | string | null;
    [key: string]: unknown;
  }>;
  settle(payload: PaystackWebhookEvent): Promise<{ updatedInternshipPayment: boolean; reason: string }>;
  afterInternshipPaid(reference: string): Promise<void>;
  reverse(reference: string, reason: string): Promise<unknown>;
};

/**
 * Handles one signed webhook event. A charge is only settled from Paystack's
 * own verify response (never the webhook body alone), and an event already
 * handled changes nothing. Throws when it should be retried: the event is
 * then left unprocessed and Paystack redelivers it.
 */
export async function handlePaystackWebhookEvent(
  payload: { event?: string; data?: Record<string, unknown> },
  deps: WebhookDeps,
) {
  const event = payload.event ?? "";
  const handled =
    event === "charge.success" || event === "refund.processed" || event === "charge.dispute.resolve";
  if (!handled) return { status: "ignored" as const };
  const key = paystackEventKey(payload);
  if (!key) return { status: "ignored" as const };
  const reference =
    event === "charge.success"
      ? typeof payload.data?.reference === "string"
        ? payload.data.reference
        : null
      : reversalReference(payload);
  if (!reference) return { status: "ignored" as const };
  if (!(await deps.claim(key, event, reference))) return { status: "duplicate" as const };

  if (event === "charge.success") {
    if (payload.data?.status !== "success") {
      await deps.markProcessed(key);
      return { status: "ignored" as const };
    }
    const verified = await deps.verify(reference);
    if (verified.status !== "success" || verified.reference !== reference) {
      await deps.markProcessed(key);
      return { status: "not_successful" as const };
    }
    // Paystack's verified record, not the webhook body, settles it: amount,
    // currency and the split shares all come from here.
    const settlement = await deps.settle({ event, data: verified as PaystackWebhookEvent["data"] });
    if (settlement.updatedInternshipPayment || settlement.reason === "already_settled")
      await deps.afterInternshipPaid(reference);
    await deps.markProcessed(key);
    return { status: "settled" as const, settlement };
  }

  if (event === "refund.processed") {
    const status = String(payload.data?.status ?? "processed");
    if (status === "processed") await deps.reverse(reference, "Refunded");
    await deps.markProcessed(key);
    return { status: "reversed" as const };
  }

  // charge.dispute.resolve: the customer got their money back unless we won.
  const data = payload.data ?? {};
  const resolution = String(data.resolution ?? "");
  const refunded = Number(data.refund_amount ?? 0) > 0;
  if (resolution === "merchant-accepted" || (refunded && resolution !== "declined"))
    await deps.reverse(reference, "Chargeback");
  await deps.markProcessed(key);
  return { status: "dispute_resolved" as const };
}
