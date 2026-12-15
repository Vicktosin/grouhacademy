"use client";

import { useEffect, useState } from "react";
import { Building2, Star } from "lucide-react";

import { loadShell } from "@/lib/client-cache";
import type { TaskBrief } from "@/lib/simulation/role";

// The company brief above a task's instructions (tasks page and Practice
// Lab): who it's from, the business problem, the customer, constraints,
// what done looks like and what's graded. The task itself is unchanged.

type Briefs = { company: { name: string; accentColor: string }; briefs: Record<string, TaskBrief> } | null;

let cache: Promise<Briefs> | null = null;
let cachedAt = 0;

function loadBriefs(taskId?: string): Promise<Briefs> {
  if (taskId) {
    return fetch(`/api/internship/simulation/briefs?taskId=${encodeURIComponent(taskId)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => (data?.briefs ? data : null))
      .catch(() => null);
  }
  if (cache && Date.now() - cachedAt < 120_000) return cache;
  cachedAt = Date.now();
  cache = loadShell()
    .then((shell) => (shell?.simulation?.enabled ? fetch("/api/internship/simulation/briefs", { cache: "no-store" }) : null))
    .then((response) => (response?.ok ? response.json() : null))
    .then((data) => (data?.briefs ? data : null))
    .catch(() => null);
  return cache;
}

/** One task's brief; `single` loads just that task (the Practice Lab). */
export function useTaskBrief(taskId: string | null | undefined, single = false) {
  const [state, setState] = useState<{ company: { name: string; accentColor: string }; brief: TaskBrief } | null>(null);
  useEffect(() => {
    if (!taskId) return;
    let cancelled = false;
    loadBriefs(single ? taskId : undefined).then((data) => {
      const brief = data?.briefs[taskId];
      if (!cancelled) setState(brief && data ? { company: data.company, brief } : null);
    });
    return () => {
      cancelled = true;
    };
  }, [taskId, single]);
  return state;
}

export default function TaskBriefBlock({ taskId, single = false }: { taskId: string | null | undefined; single?: boolean }) {
  const data = useTaskBrief(taskId, single);
  if (!data) return null;
  const { company, brief } = data;
  return (
    <div className="mb-4 overflow-hidden rounded-xl border border-slate-200 text-xs leading-5 text-slate-700">
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-white" style={{ backgroundColor: company.accentColor }}>
        <span className="flex min-w-0 items-center gap-1.5 font-bold"><Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{company.name} · Brief</span></span>
        <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">{brief.priority}</span>
      </div>
      <dl className="space-y-2 bg-white p-3">
        <div><dt className="font-bold text-[#1C1D52]">From</dt><dd>{brief.from.name}, {brief.from.role}</dd></div>
        <div><dt className="font-bold text-[#1C1D52]">Business problem</dt><dd>{brief.businessProblem}</dd></div>
        <div><dt className="font-bold text-[#1C1D52]">Customer</dt><dd className="capitalize-first">{brief.customer}</dd></div>
        <div>
          <dt className="font-bold text-[#1C1D52]">Constraints</dt>
          <dd><ul className="list-disc pl-4">{brief.constraints.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        </div>
        <div>
          <dt className="font-bold text-[#1C1D52]">Done means</dt>
          <dd><ul className="list-disc pl-4">{brief.deliverable.map((item) => <li key={item}>{item}</li>)}</ul></dd>
        </div>
        <div>
          <dt className="font-bold text-[#1C1D52]">Competencies graded</dt>
          <dd className="mt-1 flex flex-wrap gap-1">
            {brief.competencies.map((item) => (
              <span key={item.key} className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${item.weight > 1 ? "bg-[#5FBB46]/15 text-[#2f7d52]" : "bg-slate-100 text-slate-600"}`}>
                {item.weight > 1 && <Star className="h-2.5 w-2.5" aria-hidden="true" />}{item.name}
              </span>
            ))}
          </dd>
        </div>
      </dl>
      <p className="border-t border-slate-100 bg-[#F5F8FC] px-3 py-1.5 text-[11px] font-semibold text-slate-500">Your task</p>
    </div>
  );
}
