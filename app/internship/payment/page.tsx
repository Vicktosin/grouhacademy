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
  /** Set when they can start the trial instead of paying in full. */
  trialOffer: { amount: number; days: number; weeks: number } | null;
  /** The trial they're on, or that has ended. */
  trial: { status: "active" | "ended"; endsAt: string; finishedTasks: boolean; paid: number; weeks: number } | null;
};

type Promo = { code: string; acceptanceFee: number };

export default function InternshipPaymentPage() {
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState<"full" | "trial" | null>(null);
  const [error, setError] = useState("");
  const [promoInput, setPromoInput] = useState("");
  const [promo, setPromo] = useState<Promo | null>(null);
  const [promoError, setPromoError] = useState("");
  const [checkingPromo, setCheckingPromo] = useState(false);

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

  // Back from Paystack without paying: noted once, so we can offer help.
  useEffect(() => {
    const url = new URL(window.location.href);
    const reference = url.searchParams.get("cancelled");
    if (!reference) return;
    url.searchParams.delete("cancelled");
    window.history.replaceState(window.history.state, "", url);
    void fetch("/api/internship/payment/cancelled", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  async function applyPromo(event: React.FormEvent) {
    event.preventDefault();
    setCheckingPromo(true);
    setPromoError("");
    try {
      const response = await fetch("/api/internship/payment/promo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: promoInput }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.message || "Unable to check that code.");
      setPromo(data);
    } catch (promoCheckError) {
      setPromoError(
        promoCheckError instanceof Error
          ? promoCheckError.message
          : "Unable to check that code.",
      );
    } finally {
      setCheckingPromo(false);
    }
  }

  const fee = promo?.acceptanceFee ?? result?.acceptanceFee ?? 0;

  async function pay(plan: "full" | "trial") {
    const amount = plan === "trial" ? (result?.trialOffer?.amount ?? 0) : fee;
    // Reported before the Paystack redirect so the event isn't cut off.
    if (result) {
      trackMetaEvent("InitiateCheckout", {
        value: amount,
        currency: "NGN",
      });
      sendGAEvent("event", "begin_checkout", {
        value: amount,
        currency: "NGN",
        items: [{ item_name: `${result.programName} ${plan === "trial" ? "7-day trial" : "acceptance fee"}` }],
      });
    }
    setPaying(plan);
    setError("");
    try {
      const response = await fetch("/api/internship/payment/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          plan === "trial" ? { plan } : promo ? { promoCode: promo.code } : {},
        ),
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
      setPaying(null);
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

  const { trial, trialOffer } = result;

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
              {trial?.status === "ended"
                ? "Your trial has ended"
                : trial
                  ? "Get full access"
                  : "Pay your acceptance fee"}
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              {trial
                ? `${
                    trial.status === "active"
                      ? `Your trial runs until ${new Date(trial.endsAt).toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true })}.`
                      : trial.finishedTasks
                        ? `Well done, you've finished Week 1 and Week ${trial.weeks}!`
                        : "Your 7 days are up."
                  } Pay the balance to carry on with your ${result.programName} internship. All your work is saved.`
                : result.assessmentTaken && result.scorePercent !== null
                ? `You scored ${result.scorePercent}% on your optional ${result.programName} skills assessment.`
                : `Your ${result.programName} application is ready. Complete your payment to begin.`}
            </p>
          </div>
        </div>
        <div className="mt-7 rounded-xl bg-[#1C1D52] p-5 text-white">
          <div className="flex items-end justify-between gap-4">
            <span className="text-sm font-semibold text-white/85">
              {trial ? "Balance to pay" : trialOffer ? "One-time payment" : "Acceptance fee"}
            </span>
            <span className="text-right">
              {promo && (
                <s className="mr-2 text-sm text-white/60">
                  ₦{result.acceptanceFee.toLocaleString()}
                </s>
              )}
              <strong className="text-2xl">₦{fee.toLocaleString()}</strong>
            </span>
          </div>
          <p className="mt-3 text-[11px] leading-5 text-white/65">
            {trial
              ? `The ₦${trial.paid.toLocaleString()} you paid for the trial has been taken off your fee.`
              : "This one-time payment unlocks your full internship. The skills assessment is optional and does not affect your application."}
          </p>
          {promo ? (
            <div
              role="status"
              className="mt-5 flex items-center justify-between gap-3 rounded-lg bg-white/10 px-3 py-1 text-sm"
            >
              <span className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5FBB46]" />
                <span>{promo.code} applied</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setPromo(null);
                  setPromoInput("");
                }}
                disabled={Boolean(paying)}
                className="shrink-0 px-1 py-2 text-xs font-semibold text-white/80 underline underline-offset-4"
              >
                Remove
              </button>
            </div>
          ) : (
            <form onSubmit={applyPromo} className="mt-5">
              <label
                htmlFor="promo-code"
                className="text-base font-bold text-[#5FBB46]"
              >
                Have a promo code?
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="promo-code"
                  value={promoInput}
                  onChange={(event) => {
                    setPromoInput(event.target.value);
                    setPromoError("");
                  }}
                  placeholder="Enter code"
                  autoComplete="off"
                  maxLength={60}
                  disabled={Boolean(paying)}
                  aria-invalid={Boolean(promoError)}
                  aria-describedby={promoError ? "promo-error" : undefined}
                  className="min-w-0 flex-1 rounded-lg bg-white px-3 py-2.5 text-base text-[#1C1D52] placeholder:text-slate-500 sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={checkingPromo || Boolean(paying) || !promoInput.trim()}
                  className="shrink-0 rounded-lg border border-white/50 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-60"
                >
                  {checkingPromo ? "Checking…" : "Apply"}
                </button>
              </div>
              {promoError && (
                <p
                  id="promo-error"
                  role="alert"
                  className="mt-2 text-xs text-[#ffb4b4]"
                >
                  {promoError}
                </p>
              )}
            </form>
          )}
          <button
            type="button"
            onClick={() => pay("full")}
            disabled={Boolean(paying) || checkingPromo}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#5FBB46] px-4 py-3.5 text-sm font-bold text-[#14204f] disabled:cursor-wait disabled:opacity-60"
          >
            {paying === "full" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Connecting to Paystack…
              </>
            ) : (
              <>
                <LockKeyhole className="h-4 w-4" />
                {trial ? "Pay the balance" : "Pay acceptance fee"}
              </>
            )}
          </button>
        </div>
        {trialOffer && !promo && (
          <div className="mt-4 rounded-xl border border-[#5FBB46]/60 bg-[#e3f5de] p-5">
            <span className="inline-block rounded-full bg-[#2f7a22] px-2.5 py-1 text-[11px] font-bold text-white">
              Not sure yet? Try it first
            </span>
            <div className="mt-3 flex items-end justify-between gap-4">
              <h2 className="text-lg font-bold text-[#1C1D52]">
                {trialOffer.days}-day trial
              </h2>
              <strong className="text-2xl text-[#1C1D52]">
                ₦{trialOffer.amount.toLocaleString()}
              </strong>
            </div>
            <ul className="mt-3 space-y-2 text-[13px] leading-5 text-[#1C1D52]">
              {[
                `Get into your office and do Week 1 and Week ${trialOffer.weeks}`,
                `Ends after ${trialOffer.days} days, or when you finish Week ${trialOffer.weeks}`,
                `Pay the ₦${(result.acceptanceFee - trialOffer.amount).toLocaleString()} balance only if you want to continue`,
              ].map((line) => (
                <li key={line} className="flex gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2f7a22]" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => pay("trial")}
              disabled={Boolean(paying) || checkingPromo}
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1C1D52] px-4 py-3 text-sm font-bold text-white disabled:cursor-wait disabled:opacity-60"
            >
              {paying === "trial" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Connecting to Paystack…
                </>
              ) : (
                `Start ${trialOffer.days}-day trial for ₦${trialOffer.amount.toLocaleString()}`
              )}
            </button>
          </div>
        )}
        {trial?.status === "active" && (
          <Link
            href="/internship/dashboard/office"
            className="mt-4 block py-2 text-center text-sm font-semibold text-[#1C1D52] underline underline-offset-4"
          >
            Back to my office
          </Link>
        )}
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
