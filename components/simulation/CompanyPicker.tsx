"use client";

import { useEffect, useMemo, useState } from "react";
import { Briefcase, Check, ChevronDown, Sparkles, Star, X } from "lucide-react";

import { companyLogoUrl } from "@/lib/simulation/logos";
import { recommend, RECOMMEND_QUESTIONS, type RecommendAnswers } from "@/lib/simulation/recommend";

// Choose the company to train for: cards grouped Nigeria / Global, a
// three-question helper, a role preview, and the one-time simulation notice.
// Used in onboarding (before payment) and on the Company page.

export type PickerCompany = {
  slug: string;
  name: string;
  region: string;
  sector: string;
  tagline: string;
  accentColor: string;
  practise: string[];
  tools: string[];
  values: string[];
  emphasis: string[];
  notice: string;
  role: {
    title: string;
    summary: string;
    weekly: string[];
    tools: string[];
    competencies: { key: string; name: string; bar: string; companyBar: string; weight: number }[];
    sampleTasks: string[];
    sampleWeek: { day: string; item: string }[];
    interviewFormat: string;
    readinessBar: string;
  };
};

type Props = {
  companies: PickerCompany[];
  selected: string;
  onSelect: (slug: string) => void;
  noticeAccepted: boolean;
  onNoticeAccepted: (accepted: boolean) => void;
  /** Shown when the company can't change any more (after applying). */
  locked?: boolean;
  showErrors?: boolean;
};

// The company's logo from /public/simulation/logos, or its initial on its
// accent colour when there's none (e.g. a company an admin added later).
export function CompanyLogo({ company, size = "h-10 w-10" }: { company: Pick<PickerCompany, "slug" | "name" | "accentColor">; size?: string }) {
  const [failed, setFailed] = useState(false);
  const logo = companyLogoUrl(company.slug);
  if (logo && !failed)
    return (
      <span className={`flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-white p-1`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icons */}
        <img src={logo} alt={`${company.name} logo`} className="h-full w-full object-contain" onError={() => setFailed(true)} />
      </span>
    );
  return (
    <span className={`flex ${size} shrink-0 items-center justify-center rounded-lg text-base font-bold text-white`} style={{ backgroundColor: company.accentColor }} aria-hidden="true">
      {company.name.charAt(0)}
    </span>
  );
}

export default function CompanyPicker({ companies, selected, onSelect, noticeAccepted, onNoticeAccepted, locked, showErrors }: Props) {
  const [helper, setHelper] = useState(false);
  const [answers, setAnswers] = useState<RecommendAnswers>({});
  const [preview, setPreview] = useState<PickerCompany | null>(null);
  const answered = Object.values(answers).filter(Boolean).length;
  const ordered = useMemo(() => (answered ? recommend(companies, answers) : companies), [companies, answers, answered]);
  const top = answered === RECOMMEND_QUESTIONS.length ? ordered[0]?.slug : null;
  const chosen = companies.find((company) => company.slug === selected);

  useEffect(() => {
    if (!preview) return;
    void fetch("/api/internship/simulation/companies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: preview.slug }) }).catch(() => {});
    const close = (event: KeyboardEvent) => event.key === "Escape" && setPreview(null);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [preview]);

  const groups = (["Nigeria", "Global"] as const).map((region) => ({ region, items: ordered.filter((company) => (region === "Nigeria" ? company.region === "Nigeria" : company.region !== "Nigeria")) }));

  return (
    <div>
      {/* Recommendation helper */}
      <div className="mt-4 rounded-2xl border border-[#5FBB46]/30 bg-[#F3FAF0]">
        <button type="button" onClick={() => setHelper((open) => !open)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left" aria-expanded={helper}>
          <span className="flex items-center gap-2 text-sm font-bold text-[#1C1D52]">
            <Sparkles className="h-4 w-4 text-[#2f7d52]" aria-hidden="true" />
            Not sure? Answer 3 quick questions
          </span>
          <ChevronDown className={`h-4 w-4 text-slate-500 transition ${helper ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
        {helper && (
          <div className="space-y-4 border-t border-[#5FBB46]/20 px-4 pb-4 pt-3">
            {RECOMMEND_QUESTIONS.map((question) => (
              <fieldset key={question.key}>
                <legend className="text-xs font-semibold text-slate-600">{question.question}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {question.options.map((option) => {
                    const on = answers[question.key as keyof RecommendAnswers] === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setAnswers((current) => ({ ...current, [question.key]: on ? undefined : option.value }))}
                        className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${on ? "border-[#2f7d52] bg-[#2f7d52] text-white" : "border-slate-200 bg-white text-slate-700"}`}
                        aria-pressed={on}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            {top && (
              <p className="text-xs text-slate-600">
                Your best match is <span className="font-bold text-[#1C1D52]">{companies.find((company) => company.slug === top)?.name}</span> (marked <Sparkles className="inline h-3 w-3 text-[#2f7d52]" aria-hidden="true" />). You can still choose any company.
              </p>
            )}
          </div>
        )}
      </div>

      {groups.map(({ region, items }) =>
        items.length ? (
          <section key={region} className="mt-5">
            <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">{region === "Nigeria" ? "Nigerian companies" : "Global companies"}</h2>
            {/* Compact logo tiles: every company fits in one phone screen.
                Tap the tile to choose; "Learn more" opens the full preview. */}
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {items.map((company) => {
                const isSelected = company.slug === selected;
                return (
                  <div key={company.slug} className={`relative rounded-xl border bg-white transition ${isSelected ? "border-[#5FBB46] ring-2 ring-[#5FBB46]/30" : "border-slate-200"}`}>
                    {/* The whole tile chooses; "Learn more" sits on top of it. */}
                    <button type="button" disabled={locked && !isSelected} onClick={() => onSelect(company.slug)} className="flex w-full items-center gap-2.5 p-2 text-left disabled:opacity-50" aria-pressed={isSelected} aria-label={`Choose ${company.name}`}>
                      <CompanyLogo company={company} />
                      <span className="min-w-0 flex-1 pb-4">
                        <span className="block truncate text-sm font-bold leading-5 text-[#1C1D52]">{company.name}</span>
                      </span>
                    </button>
                    <button type="button" onClick={() => setPreview(company)} className="absolute bottom-2 left-[3.6rem] text-[11px] font-bold leading-4 text-[#2f7d52] underline-offset-2 hover:underline">
                      Learn more
                    </button>
                    {isSelected && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#5FBB46] ring-2 ring-white" aria-hidden="true">
                        <Check className="h-3 w-3 text-white" />
                      </span>
                    )}
                    {top === company.slug && !isSelected && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#2f7d52] ring-2 ring-white" title="Best match">
                        <Sparkles className="h-3 w-3 text-white" aria-hidden="true" />
                        <span className="sr-only">Best match</span>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null,
      )}

      {/* The one-time simulation notice */}
      {chosen && !locked && (
        <div className={`mt-5 rounded-2xl border bg-white p-4 ${showErrors && !noticeAccepted ? "border-red-300" : "border-slate-200"}`}>
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Before you start</p>
          <p className="mt-2 text-sm leading-6 text-slate-700">{chosen.notice}</p>
          <label className="mt-3 flex items-start gap-3 text-sm font-semibold text-[#1C1D52]">
            <input type="checkbox" checked={noticeAccepted} onChange={(event) => onNoticeAccepted(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#5FBB46]" />
            I understand. Let&apos;s train the way {chosen.name} works.
          </label>
          {showErrors && !noticeAccepted && <p className="mt-2 text-xs font-semibold text-red-600">Please tick to continue.</p>}
        </div>
      )}
      {locked && <p className="mt-4 text-xs text-slate-500">Your company is set for this level. You can choose again when you move up a level.</p>}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" role="dialog" aria-modal="true" aria-label={`${preview.name} role preview`} onClick={() => setPreview(null)}>
          <div className="max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white sm:rounded-3xl" onClick={(event) => event.stopPropagation()}>
            <div className="sticky top-0 flex items-start justify-between gap-3 border-b border-slate-100 bg-white px-5 py-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-500">{preview.name} · {preview.sector}</p>
                <h3 className="mt-0.5 text-lg font-bold leading-snug text-[#1C1D52]">{preview.role.title}</h3>
              </div>
              <button type="button" onClick={() => setPreview(null)} className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-5 px-5 py-4 text-sm leading-6 text-slate-700">
              <p>{preview.role.summary}</p>
              <div>
                <h4 className="font-bold text-[#1C1D52]">A sample week</h4>
                <ol className="mt-2 space-y-2">
                  {preview.role.sampleWeek.map((item) => (
                    <li key={item.day} className="flex gap-3">
                      <span className="w-9 shrink-0 self-start rounded-md bg-[#1C1D52] py-0.5 text-center text-[11px] font-bold text-white">{item.day}</span>
                      <span className="text-xs leading-5">{item.item}</span>
                    </li>
                  ))}
                </ol>
              </div>
              <div>
                <h4 className="font-bold text-[#1C1D52]">Tasks you&apos;ll get</h4>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-xs leading-5">
                  {preview.role.sampleTasks.map((task) => <li key={task}>{task.replace(/^Fix it: /, "")}</li>)}
                </ul>
              </div>
              <div>
                <h4 className="font-bold text-[#1C1D52]">What&apos;s graded</h4>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {preview.role.competencies.map((competency) => (
                    <li key={competency.key} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${competency.weight > 1 ? "bg-[#5FBB46]/15 text-[#2f7d52]" : "bg-slate-100 text-slate-600"}`}>
                      {competency.weight > 1 && <Star className="h-3 w-3" aria-hidden="true" />}
                      {competency.name}
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-[11px] text-slate-500">★ weighted higher: what {preview.name} hires for.</p>
              </div>
              {preview.role.tools.length > 0 && (
                <div>
                  <h4 className="font-bold text-[#1C1D52]">Tools</h4>
                  <p className="mt-1 text-xs">{preview.role.tools.join(" · ")}</p>
                </div>
              )}
              <div>
                <h4 className="flex items-center gap-1.5 font-bold text-[#1C1D52]"><Briefcase className="h-4 w-4" aria-hidden="true" /> The interview</h4>
                <p className="mt-1 text-xs leading-5">{preview.role.interviewFormat}</p>
              </div>
              <div className="rounded-xl bg-[#F5F8FC] p-3 text-xs leading-5">
                <span className="font-bold text-[#1C1D52]">The readiness bar: </span>
                {preview.role.readinessBar}
              </div>
            </div>
            <div className="sticky bottom-0 border-t border-slate-100 bg-white px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={locked && preview.slug !== selected}
                onClick={() => {
                  onSelect(preview.slug);
                  setPreview(null);
                }}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#5FBB46] px-4 py-3 text-sm font-bold text-[#14204f] disabled:opacity-50"
              >
                {preview.slug === selected ? "Chosen" : `Choose ${preview.name}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
