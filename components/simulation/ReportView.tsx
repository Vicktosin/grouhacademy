"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Award, Loader2, Star } from "lucide-react";

// The competency readiness report and portfolio: honest words ("ready to
// apply", "close, needs X", "still building") against the real job's bar.

type Row = { key: string; name: string; bar: string; weight: number; average: number | null; evidenceCount: number; level: "READY" | "CLOSE" | "BUILDING"; label: string; tasks: { id: string; title: string }[] };
type Report = {
  hired: boolean;
  company?: { name: string; accentColor: string };
  role?: { title: string; readinessBar: string };
  interviewScore?: number | null;
  report?: { rows: Row[]; overall: number | null; ready: number; summary: string } | null;
  portfolio?: { id: string; title: string; scoreLabel: string; weekLabel: string; framing: string }[];
  certificateNumber?: string | null;
};

const TONE = { READY: "bg-[#5FBB46]/15 text-[#2f7d52]", CLOSE: "bg-amber-50 text-amber-700", BUILDING: "bg-slate-100 text-slate-600" } as const;
const BAR = { READY: "bg-[#5FBB46]", CLOSE: "bg-amber-400", BUILDING: "bg-slate-300" } as const;

export default function ReportView() {
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/internship/simulation/readiness", { cache: "no-store" })
      .then((response) => response.json())
      .then(setData)
      .catch(() => setError("Couldn't load your report."));
  }, []);

  if (!data) return error ? <p role="alert" className="text-sm font-semibold text-red-600">{error}</p> : <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" /></div>;
  if (!data.hired || !data.report) return <p className="rounded-2xl bg-white p-5 text-sm text-slate-600">Your readiness report starts when you&apos;re hired.</p>;
  const { report } = data;
  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-white p-5 shadow-[0_8px_24px_rgba(28,29,82,0.08)]">
        <p className="text-xs font-semibold text-slate-500">Readiness for {data.role?.title}</p>
        <div className="mt-2 flex items-end gap-3">
          <span className="text-4xl font-bold text-[#1C1D52]">{report.overall ?? "–"}</span>
          <span className="pb-1 text-sm text-slate-500">/ 100 weighted</span>
        </div>
        <p className="mt-2 text-sm font-semibold text-[#1C1D52]">{report.summary}</p>
        <p className="mt-2 text-xs leading-5 text-slate-500">{data.role?.readinessBar}</p>
      </div>

      <ul className="space-y-3">
        {report.rows.map((row) => (
          <li key={row.key} className="rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(28,29,82,0.07)]">
            <div className="flex items-start justify-between gap-2">
              <p className="flex items-center gap-1 text-sm font-bold text-[#1C1D52]">{row.weight > 1 && <Star className="h-3.5 w-3.5 text-[#2f7d52]" aria-label="Weighted higher" />}{row.name}</p>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${TONE[row.level]}`}>{row.average ?? "–"}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
              <div className={`h-full rounded-full ${BAR[row.level]}`} style={{ width: `${row.average ?? 0}%` }} />
            </div>
            <p className="mt-2 text-xs font-semibold text-slate-700">{row.label}</p>
            <p className="mt-1 text-[11px] leading-4 text-slate-500">{row.bar}</p>
            {row.tasks.length > 0 && (
              <p className="mt-2 text-[11px] text-slate-500">
                Evidence: {row.tasks.map((task, index) => <span key={task.id}>{index > 0 && ", "}<Link href={`/internship/dashboard/tasks#task-${task.id}`} className="font-semibold text-[#2f7d52] underline-offset-2 hover:underline">{task.title}</Link></span>)}
              </p>
            )}
          </li>
        ))}
      </ul>

      <div className="rounded-2xl bg-white p-5 shadow-[0_8px_24px_rgba(28,29,82,0.08)]">
        <h2 className="flex items-center gap-2 text-base font-bold text-[#1C1D52]"><Award className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> Portfolio</h2>
        <p className="mt-1 text-xs text-slate-500">Approved work, shown as Sabirole simulation work modelled on {data.company?.name}.</p>
        {data.portfolio?.length ? (
          <ul className="mt-3 divide-y divide-slate-100">
            {data.portfolio.map((item) => (
              <li key={item.id} className="py-2.5">
                <p className="text-sm font-semibold text-[#1C1D52]">{item.title}</p>
                <p className="text-[11px] text-slate-500">{item.weekLabel}{item.scoreLabel ? ` · ${item.scoreLabel}` : ""} · {item.framing}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Approved tasks appear here.</p>
        )}
        {data.certificateNumber && <Link href="/internship/dashboard/certificate" className="mt-3 inline-flex text-sm font-bold text-[#2f7d52]">View your certificate →</Link>}
      </div>
    </section>
  );
}
