"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { useState } from "react";

import CompanyPicker, { type PickerCompany } from "@/components/simulation/CompanyPicker";

// My Office, before a company is chosen (Company Simulation): pick one.
// The interview there is the first thing in workday 1.

export default function ChooseCompany({ companies, current, suggested, track, onChosen, onCancel }: { companies: PickerCompany[]; current: string | null; suggested: string | null; track: string; onChosen: () => Promise<void>; onCancel?: () => void }) {
  const [selected, setSelected] = useState(current ?? suggested ?? "");
  const [accepted, setAccepted] = useState(Boolean(current));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showErrors, setShowErrors] = useState(false);

  async function confirm() {
    if (!selected || !accepted) return setShowErrors(true);
    setBusy(true);
    setError("");
    const response = await fetch("/api/internship/simulation", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "choose", slug: selected, noticeAccepted: true }) }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (!response?.ok) {
      setError(body?.error ?? "Couldn't save your choice.");
      setBusy(false);
      return;
    }
    await onChosen();
    setBusy(false);
  }

  return (
    <section className="rounded-2xl bg-white p-5 shadow-[0_8px_24px_rgba(28,29,82,0.08)]">
      <h1 className="text-2xl font-bold leading-tight text-[#1C1D52]">Which company do you want to work for?</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Your {track} internship becomes a job there. Your office, team and work will be theirs, and your interview with them is the first thing you&apos;ll do.
      </p>
      <CompanyPicker companies={companies} selected={selected} onSelect={setSelected} noticeAccepted={accepted} onNoticeAccepted={setAccepted} showErrors={showErrors} />
      <p className="mt-4 text-xs leading-5 text-slate-500">You can change company until your interview. After that it&apos;s set for this level.</p>
      {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button type="button" onClick={() => void confirm()} disabled={busy} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#5FBB46] px-4 py-3.5 text-sm font-bold text-[#14204f] disabled:opacity-60">
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} Go to my office <ArrowRight className="h-4 w-4" />
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="rounded-xl border border-slate-200 px-4 py-3.5 text-sm font-bold text-slate-600">
            Keep my company
          </button>
        )}
      </div>
    </section>
  );
}
