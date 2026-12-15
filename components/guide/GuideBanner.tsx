"use client";

import { ArrowRight, ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import SabiAvatar, { GUIDE_NAME } from "@/components/guide/SabiAvatar";
import type { Guide } from "@/lib/guide/guide";

// The guide banner at the top of every internship page: Sabi tells the
// intern the one thing to do right now (lib/guide). Pages that change what
// that is (finishing a workday step, choosing a company) call
// refreshGuide() so it updates without a reload.

const REFRESH_EVENT = "sabirole:guide-refresh";
const COLLAPSED_KEY = "sabirole.guide.collapsed";

/** Ask every guide banner on the page to fetch the next step again. */
export function refreshGuide() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REFRESH_EVENT));
}

// The last guide, so moving between pages doesn't flash an empty banner.
let lastGuide: Guide | null = null;

export default function GuideBanner() {
  const pathname = usePathname();
  const [guide, setGuide] = useState<Guide | null>(lastGuide);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the saved preference once, after hydration
    setCollapsed(window.sessionStorage.getItem(COLLAPSED_KEY) === "1");
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch("/api/internship/guide", { cache: "no-store" })
        .then((response) => (response.ok ? (response.json() as Promise<Guide>) : null))
        .then((next) => {
          if (cancelled || !next) return;
          lastGuide = next;
          setGuide(next);
        })
        .catch(() => {});
    void load();
    window.addEventListener(REFRESH_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(REFRESH_EVENT, load);
    };
  }, [pathname]);

  if (!guide) return null;

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    window.sessionStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
  };
  const here = (href: string) => href.split("?")[0] === pathname && !href.includes("?");

  return (
    <section aria-label={`${GUIDE_NAME}, your guide`} className="mb-4 overflow-hidden rounded-2xl bg-gradient-to-r from-[#1C1D52] to-[#28307a] text-white shadow-[0_10px_28px_rgba(28,29,82,0.18)]">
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
              <p className="mt-1 text-[13px] leading-5 text-white/80 sm:text-sm sm:leading-6">{guide.message}</p>
              {(guide.action || guide.also.length > 0) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {guide.action && !here(guide.action.href) && (
                    <Link href={guide.action.href} className="inline-flex items-center gap-1.5 rounded-xl bg-[#5FBB46] px-4 py-2.5 text-sm font-bold text-[#14204f] shadow-[0_8px_20px_rgba(95,187,70,0.3)] transition active:scale-[0.98]">
                      {guide.action.label} <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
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
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          {collapsed && guide.action && !here(guide.action.href) && (
            <Link href={guide.action.href} className="inline-flex items-center gap-1 rounded-lg bg-[#5FBB46] px-3 py-1.5 text-xs font-bold text-[#14204f]">
              Go <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <button type="button" onClick={toggle} className="rounded-full p-1 text-white/60 transition hover:bg-white/10 hover:text-white" aria-expanded={!collapsed} aria-label={collapsed ? `Show ${GUIDE_NAME}'s guidance` : `Shrink ${GUIDE_NAME}'s guidance`}>
            <ChevronDown className={`h-4 w-4 transition ${collapsed ? "" : "rotate-180"}`} aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
