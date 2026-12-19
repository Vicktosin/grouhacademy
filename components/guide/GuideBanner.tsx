"use client";

import { ArrowRight, ChevronDown, ListChecks, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import SabiAvatar, { GUIDE_NAME } from "@/components/guide/SabiAvatar";
import type { Guide } from "@/lib/guide/guide";
import { OFFICE_ACTIVITY_EVENT } from "@/lib/notify/client";

// The guide banner at the top of every internship page: Sabi tells the
// intern the one thing to do right now (lib/guide). Pages that change what
// that is (finishing a workday step, choosing a company) call
// refreshGuide() so it updates without a reload; anything done in the office
// (lib/notify/client officeActivity) refreshes it too, and it checks again
// every minute, so it always points at the next thing to do.

const REFRESH_EVENT = "sabirole:guide-refresh";
/** The desk (OfficeLifeDesk) listens for this to open a workday step. */
export const DESK_FOCUS_EVENT = "sabirole:desk-focus";
const POLL_MS = 60_000;
const LEARNING_FLOW = [
  { label: "My Office & meetings", href: "/internship/dashboard/office", route: "/internship/dashboard/office" },
  { label: "Tasks", href: "/internship/dashboard/tasks", route: "/internship/dashboard/tasks" },
  { label: "Project board", href: "/internship/dashboard/office?tab=board", route: null },
  { label: "Resources", href: "/internship/dashboard/resources", route: "/internship/dashboard/resources" },
  { label: "Practice Lab", href: "/internship/dashboard/lab", route: "/internship/dashboard/lab" },
];

/** Ask every guide banner on the page to fetch the next step again. */
export function refreshGuide() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REFRESH_EVENT));
}

// The last guide, so moving between pages doesn't flash an empty banner.
let lastGuide: Guide | null = null;

export default function GuideBanner() {
  const pathname = usePathname();
  const [guide, setGuide] = useState<Guide | null>(lastGuide);
  const [collapsed, setCollapsed] = useState(true);
  const [showHow, setShowHow] = useState(false);
  // A moment of highlight when the next step changes, so the change is noticed.
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/internship/guide", { cache: "no-store" })
        .then((response) => (response.ok ? (response.json() as Promise<Guide>) : null))
        .then((next) => {
          if (cancelled || !next) return;
          if (lastGuide && lastGuide.key !== next.key) {
            setFresh(true);
            setShowHow(false);
          }
          lastGuide = next;
          setGuide(next);
        })
        .catch(() => {});
    // Office actions land on the server a moment before their reply is read.
    const soon = () => window.setTimeout(load, 400);
    const visible = () => {
      if (document.visibilityState === "visible") void load();
    };
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    window.addEventListener(REFRESH_EVENT, load);
    window.addEventListener(OFFICE_ACTIVITY_EVENT, soon);
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(REFRESH_EVENT, load);
      window.removeEventListener(OFFICE_ACTIVITY_EVENT, soon);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [pathname]);

  useEffect(() => {
    if (!fresh) return;
    const timer = window.setTimeout(() => setFresh(false), 2500);
    return () => window.clearTimeout(timer);
  }, [fresh]);

  if (!guide) return null;

  const toggle = () => {
    setCollapsed(!collapsed);
  };
  const here = (href: string) => href.split("?")[0] === pathname && !href.includes("?");
  // Already at this workday's desk: open the step there instead of reloading the page.
  const goTo = (event: React.MouseEvent) => {
    const focus = guide.focus;
    if (!focus || pathname !== "/internship/dashboard/office") return;
    if (new URLSearchParams(window.location.search).get("day") !== String(focus.day)) return;
    event.preventDefault();
    window.dispatchEvent(new CustomEvent(DESK_FOCUS_EVENT, { detail: focus }));
  };

  return (
    <section aria-label={`${GUIDE_NAME}, your guide`} aria-live="polite" className={`mb-4 overflow-hidden rounded-2xl bg-gradient-to-r from-[#1C1D52] to-[#28307a] text-white shadow-[0_10px_28px_rgba(28,29,82,0.18)] transition-shadow duration-500 ${fresh ? "ring-4 ring-[#5FBB46]/70" : ""}`}>
      <div className="flex items-start gap-3 p-3 sm:p-4">
        <SabiAvatar className={`${collapsed ? "h-9 w-9" : "h-12 w-12 sm:h-14 sm:w-14"} shrink-0 rounded-full ring-2 ring-white/15`} />
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9be28a]">
            {GUIDE_NAME} · what to do now
            {guide.mode === "self-paced" ? " · your pace" : guide.mode === "cohort" ? " · cohort" : ""}
          </p>
          <p className={`font-bold leading-snug ${collapsed ? "mt-0.5 truncate text-sm" : "mt-1 text-base sm:text-lg"}`}>{guide.headline}</p>
          {!collapsed && (
            <>
              {guide.update && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 py-1 text-[12px] font-semibold text-[#c9f3bd]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> {guide.update}
                </p>
              )}
              <p className="mt-1 text-[13px] leading-5 text-white/80 sm:text-sm sm:leading-6">{guide.message}</p>
              {showHow && guide.steps && (
                <ol className="mt-2 space-y-1 rounded-xl bg-white/10 p-3 text-[13px] leading-5 text-white/90">
                  {guide.steps.map((step, index) => (
                    <li key={step} className="flex gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#5FBB46] text-[11px] font-black text-[#14204f]">{index + 1}</span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              )}
              {(guide.action || guide.also.length > 0) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {guide.action && !here(guide.action.href) && (
                    <Link href={guide.action.href} onClick={goTo} className="inline-flex items-center gap-1.5 rounded-xl bg-[#5FBB46] px-4 py-2.5 text-sm font-bold text-[#14204f] shadow-[0_8px_20px_rgba(95,187,70,0.3)] transition active:scale-[0.98]">
                      {guide.action.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  )}
                  {guide.steps && guide.steps.length > 0 && (
                    <button type="button" onClick={() => setShowHow(!showHow)} aria-expanded={showHow} className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 px-3 py-2 text-xs font-bold text-white/90 transition hover:bg-white/10">
                      <ListChecks className="h-3.5 w-3.5" aria-hidden="true" /> {showHow ? "Hide steps" : "Show me how"}
                    </button>
                  )}
                  {guide.also.map((item) => (
                    <Link key={item.href + item.label} href={item.href} className="rounded-xl border border-white/20 px-3 py-2 text-xs font-bold text-white/90 transition hover:bg-white/10">
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </>
          )}
          {!collapsed && <nav aria-label="Internship learning flow" className="mt-4 border-t border-white/15 pt-3">
            <p className="mb-2 text-[9px] font-bold uppercase tracking-wider text-white/55">Move between your work</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {LEARNING_FLOW.map((item) => {
              const active = item.route !== null && (pathname === item.route || pathname.startsWith(`${item.route}/`));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-10 items-center justify-center rounded-lg border px-2 py-2 text-center text-[11px] font-bold leading-4 transition ${active ? "border-[#9be28a] bg-white/15 text-[#c9f3bd]" : "border-white/15 text-white/80 hover:bg-white/10 hover:text-white"}`}
                >
                  {item.label}
                </Link>
              );
            })}
            </div>
          </nav>}
          {!collapsed && (
            <button type="button" onClick={toggle} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/25 px-3 py-2.5 text-sm font-bold text-white/90 transition hover:bg-white/10" aria-expanded="true">
              Hide guidance <ChevronDown className="h-4 w-4 rotate-180" aria-hidden="true" />
            </button>
          )}
          {collapsed && (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {guide.action && !here(guide.action.href) && (
                <Link href={guide.action.href} onClick={goTo} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#5FBB46] px-3 py-2.5 text-center text-sm font-bold text-[#14204f]">
                  <span>{guide.action.label}</span> <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </Link>
              )}
              <button type="button" onClick={toggle} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-white/15" aria-expanded="false">
                See full guidance &amp; links <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
