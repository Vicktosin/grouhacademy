"use client";

import { useEffect, useState } from "react";

type Trial = {
  id: string;
  name: string;
  email: string;
  track: string;
  paidAt: string | null;
  endsAt: string | null;
  status: string;
};

const tone: Record<string, string> = {
  "On trial": "bg-[#edf3ff] text-[#2c59c7]",
  "Paid in full": "bg-[#e8faf7] text-teal-700",
  Refunded: "bg-slate-200 text-slate-600",
};

const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Lagos" })
    : "–";

/** The 7-day trials, on the internship payments page. Hidden until there is one. */
export default function TrialsPanel() {
  const [trials, setTrials] = useState<Trial[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/admin/internship/trials", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error())))
      .then((data: { trials: Trial[] }) => setTrials(data.trials))
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-sm text-red-600">The 7-day trials couldn&apos;t be loaded.</p>;
  if (!trials.length) return null;
  const count = (status: string) => trials.filter((trial) => trial.status === status).length;

  return (
    <section className="rounded-2xl bg-white p-5 shadow-[0_8px_24px_rgba(28,29,82,0.09)]">
      <h2 className="text-base font-bold text-[#1C1D52]">7-day trials</h2>
      <p className="mt-1 text-sm text-slate-500">
        {trials.length} started · {count("On trial")} on trial now · {count("Paid in full")} paid in full
      </p>
      <div className="mt-4 max-h-96 overflow-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              {["Intern", "Track", "Started", "Ends", "Status"].map((title) => (
                <th key={title} className="pb-2 pr-4 font-semibold">{title}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {trials.map((trial) => (
              <tr key={trial.id} className="border-t border-slate-100 align-top">
                <td className="py-2.5 pr-4">
                  <span className="block font-semibold text-[#1C1D52]">{trial.name}</span>
                  <span className="text-xs text-slate-500">{trial.email}</span>
                </td>
                <td className="py-2.5 pr-4 text-slate-600">{trial.track}</td>
                <td className="py-2.5 pr-4 text-slate-600">{day(trial.paidAt)}</td>
                <td className="py-2.5 pr-4 text-slate-600">{day(trial.endsAt)}</td>
                <td className="py-2.5">
                  <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${tone[trial.status] ?? "bg-[#fff0d8] text-orange-700"}`}>
                    {trial.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
