"use client";

import { useCallback, useEffect, useState } from "react";
import { Edit3, Loader2, Plus, X } from "lucide-react";

import AdminShell from "@/components/AdminShell";

// Admin: the Company Simulation. The feature flag, the companies (edit,
// turn off, add), the funnel, how learners do by company and track, and
// moving a learner to another company.

type Mode = "OFF" | "PREVIEW" | "ON";
type Company = {
  id: string;
  slug: string;
  name: string;
  region: string;
  sector: string;
  tagline: string;
  accentColor: string;
  noticeText: string | null;
  sourceUrls: string[];
  lastReviewedAt: string | null;
  active: boolean;
  sortOrder: number;
  profile: unknown;
  learners: number;
};
type Overview = {
  mode: Mode;
  funnel: { name: string; all: number; last30: number }[];
  companies: Company[];
  breakdown: { company: string; track: string; learners: number; hired: number; withPlan: number; completed: number; avgInterview: number | null; submissions: number; acceptRate: number | null; revisionRate: number | null; replies: number; standups: number }[];
  learners: { id: string; applicationId: string; name: string; email: string; companyId: string; company: string; track: string; level: string; status: string; interviewScore: number | null }[];
};

const MODES: { value: Mode; label: string; help: string }[] = [
  { value: "OFF", label: "Off", help: "Today's experience. No learner sees the simulation. Nothing is deleted." },
  { value: "PREVIEW", label: "Admin preview", help: "Only your “Experience as intern” account sees it: test the full journey on production first." },
  { value: "ON", label: "On for everyone", help: "Every learner can choose a company; existing learners get an invitation." },
];

const FUNNEL_LABELS: Record<string, string> = {
  onboarding_company_step: "Reached the company step",
  company_previewed: "Previewed a company",
  company_chosen: "Chose a company",
  company_switched: "Switched company",
  interview_completed: "Office interviews completed",
  hired: "Hired",
  first_task_submitted: "First task submitted",
  standup_posted: "Standups posted",
  mail_replied: "Mail replies",
  level_completed: "Levels completed",
};

const cell = "px-3 py-2 text-xs";

export default function SimulationAdminPage() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Partial<Company> | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/internship/simulation", { cache: "no-store" });
    const body = await response.json().catch(() => null);
    if (!response.ok) return setError(body?.error ?? "Couldn't load the simulation.");
    setData(body);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once; state is set after the request
  useEffect(() => void load(), [load]);

  async function setMode(mode: Mode) {
    if (mode === "ON" && !window.confirm("Turn the Company Simulation on for every learner?")) return;
    setSaving(true);
    const response = await fetch("/api/admin/internship/simulation", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode }) });
    setSaving(false);
    if (!response.ok) return setError((await response.json().catch(() => null))?.error ?? "Couldn't change the mode.");
    await load();
  }

  async function moveLearner(applicationId: string, slug: string) {
    if (!window.confirm("Move this learner to another company? They keep their status, tasks and grades, and get new colleagues and a new work email.")) return;
    const response = await fetch("/api/admin/internship/simulation/learners", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ applicationId, slug }) });
    if (!response.ok) return setError((await response.json().catch(() => null))?.error ?? "Couldn't move the learner.");
    await load();
  }

  return (
    <AdminShell workspace="internship">
      <div className="mx-auto max-w-6xl space-y-5">
        <header>
          <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#5FBB46]">Internship administration</p>
          <h1 className="mt-1 text-2xl font-bold text-[#1C1D52]">Company Simulation</h1>
          <p className="mt-1 text-sm text-slate-500">Learners train for a real company: they apply, interview, get hired, and every task is framed as that company&apos;s work.</p>
        </header>
        {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
        {!data ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" /></div>
        ) : (
          <>
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-[#1C1D52]">Feature flag</h2>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {MODES.map((mode) => (
                  <button key={mode.value} type="button" disabled={saving} onClick={() => void setMode(mode.value)} className={`rounded-xl border p-3 text-left transition ${data.mode === mode.value ? "border-[#5FBB46] bg-[#f4faf2]" : "border-slate-200 hover:border-slate-300"}`}>
                    <span className="block text-sm font-bold text-[#1C1D52]">{mode.label}{data.mode === mode.value ? " ✓" : ""}</span>
                    <span className="mt-1 block text-xs leading-5 text-slate-500">{mode.help}</span>
                  </button>
                ))}
              </div>
            </section>

            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-[#1C1D52]">Funnel</h2>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {data.funnel.map((step) => (
                  <div key={step.name} className="rounded-xl bg-[#F5F8FC] p-3">
                    <p className="text-[11px] leading-4 text-slate-500">{FUNNEL_LABELS[step.name] ?? step.name}</p>
                    <p className="mt-1 text-xl font-bold text-[#1C1D52]">{step.all}</p>
                    <p className="text-[10px] text-slate-400">{step.last30} in 30 days</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-bold text-[#1C1D52]">Companies</h2>
                <button type="button" onClick={() => setEditing({ active: true, region: "Nigeria", accentColor: "#1C1D52", sourceUrls: [], profile: data.companies[0]?.profile })} className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1D52] px-3 py-2 text-xs font-bold text-white">
                  <Plus className="h-3.5 w-3.5" /> Add company
                </button>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[640px] text-left">
                  <thead className="text-[11px] uppercase text-slate-400"><tr><th className={cell}>Company</th><th className={cell}>Region</th><th className={cell}>Learners</th><th className={cell}>Last reviewed</th><th className={cell}>Status</th><th className={cell} /></tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.companies.map((company) => (
                      <tr key={company.id}>
                        <td className={cell}><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ backgroundColor: company.accentColor }} /><span className="font-semibold text-[#1C1D52]">{company.name}</span> <span className="text-slate-400">{company.sector}</span></td>
                        <td className={cell}>{company.region}</td>
                        <td className={cell}>{company.learners}</td>
                        <td className={cell}>{company.lastReviewedAt ? new Date(company.lastReviewedAt).toLocaleDateString("en-GB") : <span className="font-semibold text-amber-600">Not reviewed</span>}</td>
                        <td className={cell}>{company.active ? <span className="text-[#2f7d52]">Active</span> : <span className="text-slate-400">Off</span>}</td>
                        <td className={cell}><button type="button" onClick={() => setEditing(company)} className="inline-flex items-center gap-1 font-semibold text-[#2f7d52]"><Edit3 className="h-3.5 w-3.5" /> Edit</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Turning a company off hides it from new learners; learners already training there carry on.</p>
            </section>

            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-[#1C1D52]">By company and track</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left">
                  <thead className="text-[11px] uppercase text-slate-400"><tr>{["Company", "Track", "Learners", "Hired", "With plan", "Completed", "Avg interview", "Submissions", "Accepted", "Revisions", "Replies", "Standups"].map((label) => <th key={label} className={cell}>{label}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.breakdown.map((row) => (
                      <tr key={`${row.company}-${row.track}`}>
                        <td className={`${cell} font-semibold text-[#1C1D52]`}>{row.company}</td>
                        <td className={cell}>{row.track}</td>
                        <td className={cell}>{row.learners}</td>
                        <td className={cell}>{row.hired}</td>
                        <td className={cell}>{row.withPlan}</td>
                        <td className={cell}>{row.completed}</td>
                        <td className={cell}>{row.avgInterview ?? "–"}</td>
                        <td className={cell}>{row.submissions}</td>
                        <td className={cell}>{row.acceptRate === null ? "–" : `${row.acceptRate}%`}</td>
                        <td className={cell}>{row.revisionRate === null ? "–" : `${row.revisionRate}%`}</td>
                        <td className={cell}>{row.replies}</td>
                        <td className={cell}>{row.standups}</td>
                      </tr>
                    ))}
                    {data.breakdown.length === 0 && <tr><td className={`${cell} text-slate-400`} colSpan={12}>No learners yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-[#1C1D52]">Learners</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left">
                  <thead className="text-[11px] uppercase text-slate-400"><tr>{["Learner", "Track", "Status", "Interview", "Company"].map((label) => <th key={label} className={cell}>{label}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.learners.map((learner) => (
                      <tr key={learner.id}>
                        <td className={cell}><span className="font-semibold text-[#1C1D52]">{learner.name}</span><br /><span className="text-slate-400">{learner.email}</span></td>
                        <td className={cell}>{learner.track} · {learner.level}</td>
                        <td className={cell}>{learner.status.replaceAll("_", " ").toLowerCase()}</td>
                        <td className={cell}>{learner.interviewScore ?? "–"}</td>
                        <td className={cell}>
                          <select value={data.companies.find((company) => company.id === learner.companyId)?.slug ?? ""} onChange={(event) => void moveLearner(learner.applicationId, event.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs" aria-label={`Company for ${learner.name}`}>
                            {data.companies.map((company) => <option key={company.id} value={company.slug}>{company.name}{company.active ? "" : " (off)"}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                    {data.learners.length === 0 && <tr><td className={`${cell} text-slate-400`} colSpan={5}>No learners yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
      {editing && <CompanyEditor company={editing} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />}
    </AdminShell>
  );
}

function CompanyEditor({ company, onClose, onSaved }: { company: Partial<Company>; onClose: () => void; onSaved: () => Promise<void> }) {
  const isNew = !company.id;
  const [form, setForm] = useState({
    slug: company.slug ?? "",
    name: company.name ?? "",
    region: company.region ?? "Nigeria",
    sector: company.sector ?? "",
    tagline: company.tagline ?? "",
    accentColor: company.accentColor ?? "#1C1D52",
    noticeText: company.noticeText ?? "",
    sourceUrls: (company.sourceUrls ?? []).join("\n"),
    lastReviewedAt: company.lastReviewedAt ? company.lastReviewedAt.slice(0, 10) : "",
    active: company.active ?? true,
    profile: JSON.stringify(company.profile ?? {}, null, 2),
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setError("");
    let profile: unknown;
    try {
      profile = JSON.parse(form.profile);
    } catch {
      return setError("The profile isn't valid JSON.");
    }
    setBusy(true);
    const response = await fetch("/api/admin/internship/simulation/companies", {
      method: isNew ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(isNew ? {} : { id: company.id }),
        ...form,
        noticeText: form.noticeText || null,
        sourceUrls: form.sourceUrls.split(/\s+/).filter(Boolean),
        lastReviewedAt: form.lastReviewedAt || null,
        profile,
      }),
    });
    setBusy(false);
    if (!response.ok) return setError((await response.json().catch(() => null))?.error ?? "Couldn't save.");
    await onSaved();
  }

  const input = "mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#5FBB46]";
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="my-6 w-full max-w-2xl rounded-2xl bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-[#1C1D52]">{isNew ? "Add company" : `Edit ${company.name}`}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600">Slug {isNew ? "(used in work emails; can't change later)" : "(fixed)"}<input value={form.slug} disabled={!isNew} onChange={(event) => setForm({ ...form, slug: event.target.value })} className={input} /></label>
          <label className="text-xs font-semibold text-slate-600">Name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={input} /></label>
          <label className="text-xs font-semibold text-slate-600">Region<select value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} className={input}><option>Nigeria</option><option>Global</option></select></label>
          <label className="text-xs font-semibold text-slate-600">Sector<input value={form.sector} onChange={(event) => setForm({ ...form, sector: event.target.value })} className={input} /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">One-line description (our own words)<input value={form.tagline} onChange={(event) => setForm({ ...form, tagline: event.target.value })} className={input} /></label>
          <label className="text-xs font-semibold text-slate-600">Accent colour (generic, not their brand)<input value={form.accentColor} onChange={(event) => setForm({ ...form, accentColor: event.target.value })} className={input} /></label>
          <label className="text-xs font-semibold text-slate-600">Last reviewed<input type="date" value={form.lastReviewedAt} onChange={(event) => setForm({ ...form, lastReviewedAt: event.target.value })} className={input} /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Source URLs (one per line, admin only)<textarea value={form.sourceUrls} onChange={(event) => setForm({ ...form, sourceUrls: event.target.value })} rows={3} className={input} /></label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Simulation notice (blank: the standard one; {"{company}"} is replaced)<textarea value={form.noticeText} onChange={(event) => setForm({ ...form, noticeText: event.target.value })} rows={3} className={input} /></label>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#1C1D52] sm:col-span-2"><input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} className="h-4 w-4 accent-[#5FBB46]" /> Active (new learners can choose it)</label>
          <label className="text-xs font-semibold text-slate-600 sm:col-span-2">
            Profile (JSON): products, customers, teams, tools, values, work style, interview style and probes, emphasis, vocabulary, metrics, scenarios, case questions, incidents, task overrides
            <textarea value={form.profile} onChange={(event) => setForm({ ...form, profile: event.target.value })} rows={16} spellCheck={false} className={`${input} font-mono text-[11px]`} />
          </label>
        </div>
        {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600">Cancel</button>
          <button type="button" onClick={() => void save()} disabled={busy} className="rounded-lg bg-[#5FBB46] px-4 py-2 text-sm font-bold text-[#14204f] disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </div>
  );
}
