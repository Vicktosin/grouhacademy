"use client";

import { Clock3 } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { clearCachedJson } from "@/lib/client-cache";
import { WORK_SUBMITTED } from "@/lib/trial-events";

export type TrialInfo = { status: "active" | "ended"; endsAt: string; balance: number | null };

/** "3 days left", "5 hours left"… */
function timeLeft(endsAt: string) {
  const hours = Math.max(0, (new Date(endsAt).getTime() - Date.now()) / 3_600_000);
  if (hours < 1) return "Less than an hour left";
  if (hours < 24) return `${Math.ceil(hours)} hour${Math.ceil(hours) === 1 ? "" : "s"} left`;
  const days = Math.ceil(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} left`;
}

/**
 * Shown to an intern on the 7-day trial, on every internship page: how long
 * is left, and the button to pay the rest. The server closes the trial; this
 * takes them to the payment page the moment it does (their time is up, or
 * they've just finished the last trial task), not on their next click.
 */
export default function TrialBanner({ trial }: { trial: TrialInfo }) {
  useEffect(() => {
    let stopped = false;
    const check = async () => {
      const response = await fetch("/api/internship/access-status", { cache: "no-store" }).catch(() => null);
      const status = response?.ok ? await response.json().catch(() => null) : null;
      if (stopped || status?.trial?.status !== "ended") return;
      clearCachedJson();
      window.location.assign("/internship/payment");
    };
    // A moment after the end, so the server agrees that it's over.
    const timer = window.setTimeout(check, Math.max(0, new Date(trial.endsAt).getTime() - Date.now()) + 2000);
    window.addEventListener(WORK_SUBMITTED, check);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener(WORK_SUBMITTED, check);
    };
  }, [trial.endsAt]);

  return (
    <div className="mb-4 flex flex-col gap-3 rounded-2xl bg-[#1C1D52] p-4 text-white sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Clock3 className="mt-0.5 h-5 w-5 shrink-0 text-[#5FBB46]" />
        <div>
          <p className="text-sm font-bold">7-day trial · {timeLeft(trial.endsAt)}</p>
          <p className="mt-0.5 text-xs leading-5 text-white/75">
            You can do Week 1 and Week 2. The trial ends when you finish them or when your 7 days are up.
          </p>
        </div>
      </div>
      <Link
        href="/internship/payment"
        className="shrink-0 rounded-lg bg-[#5FBB46] px-4 py-2.5 text-center text-xs font-bold text-[#14204f]"
      >
        {trial.balance ? `Pay ₦${trial.balance.toLocaleString()} for full access` : "Get full access"}
      </Link>
    </div>
  );
}
