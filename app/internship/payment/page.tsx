"use client";

import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Loader2,
  LockKeyhole,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { sendGAEvent } from "@next/third-parties/google";
import CommunityInvite from "@/components/CommunityInvite";
import InternshipIntroVideoCard from "@/components/InternshipIntroVideoCard";
import { trackMetaEvent } from "@/lib/meta-pixel";

type Result = {
  programName: string;
  scorePercent: number | null;
  assessmentTaken: boolean;
  acceptanceFee: number;
  acceptanceFeePaid: boolean;
};

export default function InternshipPaymentPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/internship/assessment/result")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(
            data.error || "Complete your onboarding before continuing.",
          );
        setResult(data);
      })
      .catch((requestError: unknown) =>
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Complete your onboarding before continuing.",
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  async function payAcceptanceFee() {
    // Reported before the Paystack redirect so the event isn't cut off.
    if (result) {
      trackMetaEvent("InitiateCheckout", {
        value: result.acceptanceFee,
        currency: "NGN",
      });
      sendGAEvent("event", "begin_checkout", {
        value: result.acceptanceFee,
        currency: "NGN",
        items: [{ item_name: `${result.programName} acceptance fee` }],
      });
    }
    setPaying(true);
    setError("");
    try {
      const response = await fetch("/api/internship/payment/initialize", {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok || !data.authorization_url)
        throw new Error(data.message || "Payment could not be initialized.");
      window.location.href = data.authorization_url;
    } catch (paymentError) {
      setError(
        paymentError instanceof Error
          ? paymentError.message
          : "Payment could not be initialized.",
      );
      setPaying(false);
    }
  }

  if (loading)
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" />
      </div>
    );
  if (error || !result)
    return (
      <div className="mx-auto my-8 max-w-xl rounded-2xl bg-white p-8 text-center sm:my-12 shadow-[0_8px_24px_rgba(28,29,82,0.09)]">
        <AlertCircle className="mx-auto h-9 w-9 text-amber-500" />
        <h1 className="mt-4 text-xl font-bold text-[#1C1D52]">
          Application details required
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-500">
          {error ||
            "Complete your onboarding before paying the acceptance fee."}
        </p>
        <Link
          href="/internship/onboarding"
          className="mt-6 inline-flex rounded-lg bg-[#5FBB46] px-5 py-3 text-xs font-bold text-[#14204f]"
        >
          Return to onboarding
        </Link>
        {/* Local testing only (never in production builds): a /dev/auth
            "new intern" can skip the fee when Paystack isn't set up. */}
        {process.env.NODE_ENV === "development" &&
          error.includes("Paystack is not configured") && (
            <form action="/api/dev/auth" method="POST" className="mt-3">
              <input type="hidden" name="action" value="pay" />
              <button
                type="submit"
                className="inline-flex rounded-lg border border-[#5FBB46] px-5 py-3 text-xs font-bold text-[#1C1D52]"
              >
                Testing: skip payment (₦0)
              </button>
            </form>
          )}
      </div>
    );
  if (result.acceptanceFeePaid)
    return (
      <div className="mx-auto my-8 max-w-xl rounded-2xl bg-white p-8 text-center sm:my-12 shadow-[0_8px_24px_rgba(28,29,82,0.09)]">
        <CheckCircle2 className="mx-auto h-10 w-10 text-[#5FBB46]" />
        <h1 className="mt-4 text-xl font-bold text-[#1C1D52]">
          Acceptance fee paid
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Your internship access is ready.
        </p>
        <Link
          href="/internship/dashboard/office"
          className="mt-6 inline-flex rounded-lg bg-[#5FBB46] px-5 py-3 text-xs font-bold text-[#14204f]"
        >
          Go to my office
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-xl space-y-5 py-8 sm:py-12">
      <div className="rounded-2xl bg-white p-6 shadow-[0_8px_24px_rgba(28,29,82,0.09)] sm:p-8">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#e8f7eb] text-[#5FBB46]">
            <CreditCard className="h-5 w-5" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#5FBB46]">
              Your next step
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[#1C1D52]">
              Pay your acceptance fee
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {result.assessmentTaken && result.scorePercent !== null
                ? `You scored ${result.scorePercent}% on your optional ${result.programName} skills assessment.`
                : `Your ${result.programName} application is ready. Complete your payment to begin.`}
            </p>
          </div>
        </div>
        <div className="mt-7 rounded-xl bg-[#1C1D52] p-5 text-white">
          <div className="flex items-end justify-between gap-4">
            <span className="text-xs text-white/70">Acceptance fee</span>
            <strong className="text-2xl">
              ₦{result.acceptanceFee.toLocaleString()}
            </strong>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-white/65">
            This one-time payment unlocks your internship workspace. The skills
            assessment is optional and does not affect your application.
          </p>
          <button
            type="button"
            onClick={payAcceptanceFee}
            disabled={paying}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5FBB46] px-4 py-3 text-xs font-bold text-[#14204f] disabled:cursor-wait disabled:opacity-60"
          >
            {paying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Connecting to Paystack…
              </>
            ) : (
              <>
                <LockKeyhole className="h-4 w-4" />
                Pay acceptance fee
              </>
            )}
          </button>
        </div>
      </div>

      <InternshipIntroVideoCard />

      <CommunityInvite
        location="payment_page"
        title="Not ready to pay yet?"
        description="Join our WhatsApp community to ask questions, learn more about the programme, and hear from current interns."
      />
    </div>
  );
}
