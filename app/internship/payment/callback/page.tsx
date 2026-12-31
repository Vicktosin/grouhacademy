"use client";

import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { sendGAEvent } from "@next/third-parties/google";
import { trackMetaEvent } from "@/lib/meta-pixel";
import { clearCachedJson } from "@/lib/client-cache";

type VerifiedPayment = {
  amount?: number;
  currency?: string;
  programName?: string;
  plan?: string;
};

// Reports a confirmed acceptance fee as a purchase. Both platforms also drop
// repeats of the same reference, but skip refreshes here so they never resend.
function trackAcceptancePurchase(reference: string, payment: VerifiedPayment) {
  if (typeof payment.amount !== "number") return;
  const key = `tracked-purchase-${reference}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // Storage unavailable (private mode); the reference still dedupes.
  }
  const currency = payment.currency ?? "NGN";
  trackMetaEvent(
    "Purchase",
    { value: payment.amount, currency },
    { eventID: reference },
  );
  sendGAEvent("event", "purchase", {
    transaction_id: reference,
    value: payment.amount,
    currency,
    items: [
      {
        item_name: `${payment.programName ?? "Internship"} ${payment.plan === "trial" ? "7-day trial" : "acceptance fee"}`,
        price: payment.amount,
        quantity: 1,
      },
    ],
  });
}

export default function PaymentCallbackPage() {
  const params = useMemo(
    () =>
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : null,
    [],
  );
  const reference =
    params?.get("reference") ??
    params?.get("trxref") ??
    params?.get("trxtref") ??
    null;
  const isPremium = params?.get("type") === "premium";

  const [status, setStatus] = useState<"loading" | "success" | "error">(() =>
    reference ? "loading" : "error",
  );
  const [trialStarted, setTrialStarted] = useState(false);
  const [message, setMessage] = useState(() => {
    if (!reference) {
      return "The payment reference is missing. You can safely retry payment from your dashboard.";
    }

    return "Verifying your payment securely...";
  });

  useEffect(() => {
    if (!reference) return;

    const type = isPremium ? "premium" : "acceptance";

    const verifyUrl =
      type === "premium"
        ? `/api/internship/premium/verify?reference=${encodeURIComponent(reference)}`
        : `/api/internship/payment/verify?reference=${encodeURIComponent(reference)}`;

    // Phones lose connection and bank transfers take a moment to clear, so
    // "not successful yet" and network errors are retried a few times. The
    // server only ever grants access after checking with Paystack, and
    // Paystack's webhook confirms the payment even if this page is closed.
    let cancelled = false;
    const delays = [0, 3000, 6000, 10000, 15000];
    const attempt = async (index: number): Promise<void> => {
      if (cancelled) return;
      if (delays[index]) await new Promise((resolve) => setTimeout(resolve, delays[index]));
      let response: Response | null = null;
      try {
        response = await fetch(verifyUrl, { cache: "no-store" });
      } catch {
        response = null;
      }
      const data = (await response?.json().catch(() => null)) as
        | { message?: string; [key: string]: unknown }
        | null;
      if (cancelled) return;
      if (response?.ok && data) {
        // Premium upgrades aren't intern conversions, so only the
        // acceptance fee is reported.
        if (type === "acceptance") trackAcceptancePurchase(reference, data as VerifiedPayment);
        setTrialStarted(data.plan === "trial");
        // The access check loaded with this page still says "not paid".
        clearCachedJson();
        setStatus("success");
        return;
      }
      const retryable = !response || response.status === 402 || response.status >= 500;
      if (retryable && index < delays.length - 1) {
        setMessage("Still confirming your payment with the bank. Please keep this page open...");
        return attempt(index + 1);
      }
      setStatus("error");
      setMessage(
        retryable
          ? "We couldn't confirm your payment yet. If you were charged, it will be confirmed automatically within a few minutes; check your dashboard shortly. Please don't pay again."
          : data?.message || "Payment verification failed.",
      );
    };
    void attempt(0);
    return () => {
      cancelled = true;
    };
  }, [isPremium, reference]);

  return (
    <div className="mx-auto max-w-[620px] rounded-2xl bg-white p-8 text-center shadow-[0_8px_24px_rgba(28,29,82,0.09)]">
      {status === "loading" && (
        <Loader2 className="mx-auto h-9 w-9 animate-spin text-[#5FBB46]" />
      )}
      {status === "success" && (
        <CheckCircle2 className="mx-auto h-12 w-12 text-[#5FBB46]" />
      )}
      {status === "error" && (
        <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
      )}
      <h1 className="mt-5 text-2xl font-bold text-[#1C1D52]">
        {status === "success"
          ? "Payment confirmed"
          : status === "loading"
            ? "Confirming payment"
            : "Payment confirmation failed"}
      </h1>
      <p className="mt-3 text-sm leading-6 text-slate-500">
        {status === "success"
          ? isPremium
            ? "Your premium upgrade is active. A mentor is being assigned to you now."
            : trialStarted
              ? "Your 7-day trial has started. Your office is open, with Week 1 and Week 2 ready for you."
              : "Your acceptance fee has been verified. You now have full access to your internship dashboard."
          : message}
      </p>
      {status === "success" ? (
        <Link
          href={isPremium ? "/internship/premium" : "/internship/dashboard/office"}
          className="mt-6 inline-flex rounded-lg bg-[#5FBB46] px-5 py-3 text-xs font-bold text-[#14204f]"
        >
          {isPremium ? "View premium status" : "Go to my office"}
        </Link>
      ) : status === "error" ? (
        <Link
          href="/internship/dashboard"
          className="mt-6 inline-flex rounded-lg bg-[#5FBB46] px-4 py-3 text-xs font-bold text-[#14204f]"
        >
          Back to dashboard
        </Link>
      ) : null}
    </div>
  );
}
