"use client";

import { sendGAEvent } from "@next/third-parties/google";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CACHE_MS, cachedJson } from "@/lib/client-cache";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export type Banner = {
  id: string;
  title: string;
  imageUrl: string;
  mobileImageUrl: string | null;
  buttonLabel: string | null;
  buttonUrl: string | null;
};

const SLIDE_MS = 6000;
const SWIPE_PX = 40;
const ACTIVE_TIME_BEFORE_AD_MS = 140 * 60_000;
const AD_VISIBLE_MS = 5 * 60_000;
const AD_REST_MS = 60 * 60_000;
const ACTIVE_GRACE_MS = 5 * 60_000;
const USAGE_TICK_MS = 1000;

type BannerCycle = { activeMs: number; showingUntil: number | null; nextShowAt: number | null };

function readCycle(key: string): BannerCycle {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<BannerCycle> | null;
    return {
      activeMs: Number.isFinite(value?.activeMs) ? Math.max(0, Number(value?.activeMs)) : 0,
      showingUntil: Number.isFinite(value?.showingUntil) ? Number(value?.showingUntil) : null,
      nextShowAt: Number.isFinite(value?.nextShowAt) ? Number(value?.nextShowAt) : null,
    };
  } catch {
    return { activeMs: 0, showingUntil: null, nextShowAt: null };
  }
}

function advanceCycle(cycle: BannerCycle, now: number): BannerCycle {
  if (cycle.activeMs < ACTIVE_TIME_BEFORE_AD_MS) return { ...cycle, showingUntil: null };
  if (cycle.showingUntil && now < cycle.showingUntil) return cycle;
  if (cycle.nextShowAt && now < cycle.nextShowAt) return { ...cycle, showingUntil: null };
  const showingUntil = now + AD_VISIBLE_MS;
  return { ...cycle, showingUntil, nextShowAt: showingUntil + AD_REST_MS };
}

/** One banner image, using the phone image on small screens when set. */
export function BannerSlide({ banner }: { banner: Banner }) {
  const image = (
    <picture className="block h-full w-full">
      {banner.mobileImageUrl && (
        <source media="(max-width: 639px)" srcSet={banner.mobileImageUrl} />
      )}
      <img
        src={banner.imageUrl}
        alt={banner.title}
        draggable={false}
        className="h-full w-full object-cover"
      />
    </picture>
  );
  if (!banner.buttonUrl) return image;

  const internal = banner.buttonUrl.startsWith("/");
  const content = (
    <>
      {image}
      <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#1C1D52] shadow-[0_8px_20px_rgba(0,0,0,0.25)] sm:bottom-4 sm:right-4 sm:px-5 sm:py-2.5 sm:text-sm">
        {banner.buttonLabel}
        <ArrowUpRight className="h-4 w-4" />
      </span>
    </>
  );
  const props = {
    className: "relative block h-full w-full",
    onClick: () =>
      sendGAEvent("event", "banner_click", { banner: banner.title }),
  };
  return internal ? (
    <Link href={banner.buttonUrl} {...props}>
      {content}
    </Link>
  ) : (
    <a
      href={banner.buttonUrl}
      target="_blank"
      rel="noopener noreferrer"
      {...props}
    >
      {content}
    </a>
  );
}

/**
 * Admin-managed banners that slide at the top of internship workspace pages.
 * Renders nothing when no banner is live.
 */
export default function DashboardBanner() {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [eligibleFor, setEligibleFor] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    // Reused across pages for a while (see client-cache).
    cachedJson<{ banners?: Banner[] }>("/api/internship/banners", CACHE_MS.banners).then((data) =>
      setBanners(data?.banners ?? []),
    );
  }, []);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUserId(session?.user.id ?? null);
    });
    void supabase.auth.getUser().then(({ data }) => {
      if (active) setUserId(data.user?.id ?? null);
    });
    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) {
      setEligibleFor(null);
      return;
    }
    const key = `sabirole.dashboard-banner-cycle.${userId}`;
    let cycle = readCycle(key);
    let lastTick = Date.now();
    let lastActivity = lastTick;
    let disposed = false;
    const activity = () => { lastActivity = Date.now(); };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((event) => window.addEventListener(event, activity, { passive: true }));

    const persist = () => {
      if (disposed) return;
      const now = Date.now();
      const elapsed = Math.min(now - lastTick, 5000);
      lastTick = now;
      if (document.visibilityState === "visible" && now - lastActivity < ACTIVE_GRACE_MS)
        cycle = { ...cycle, activeMs: cycle.activeMs + elapsed };
      cycle = advanceCycle(cycle, now);
      try { localStorage.setItem(key, JSON.stringify(cycle)); } catch { /* Storage may be unavailable; keep this tab working. */ }
      setEligibleFor(cycle.showingUntil && now < cycle.showingUntil ? userId : null);
    };

    persist();
    const timer = window.setInterval(persist, USAGE_TICK_MS);
    const visibility = () => { lastTick = Date.now(); activity(); persist(); };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      events.forEach((event) => window.removeEventListener(event, activity));
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [userId]);

  const count = banners.length;
  useEffect(() => {
    if (count < 2 || paused || eligibleFor !== userId) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % count), SLIDE_MS);
    return () => clearInterval(id);
  }, [count, paused, eligibleFor, userId]);

  if (count === 0 || eligibleFor !== userId) return null;
  const current = index % count;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Academy announcements"
      className="mb-5"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(event) => {
        touchStartX.current = event.touches[0].clientX;
        setPaused(true);
      }}
      onTouchEnd={(event) => {
        const start = touchStartX.current;
        touchStartX.current = null;
        setPaused(false);
        if (start === null) return;
        const dx = event.changedTouches[0].clientX - start;
        if (Math.abs(dx) < SWIPE_PX) return;
        setIndex((current + (dx < 0 ? 1 : count - 1)) % count);
      }}
    >
      <div className="relative aspect-[2/1] overflow-hidden rounded-2xl bg-[#1C1D52] shadow-[0_12px_28px_rgba(28,29,82,0.14)] sm:aspect-[4/1]">
        <div
          className="flex h-full transition-transform duration-500 ease-out motion-reduce:transition-none"
          style={{ transform: `translateX(-${current * 100}%)` }}
        >
          {banners.map((banner, i) => (
            <div
              key={banner.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}`}
              aria-hidden={i !== current}
              inert={i !== current}
              className="h-full w-full shrink-0"
            >
              <BannerSlide banner={banner} />
            </div>
          ))}
        </div>
      </div>
      {count > 1 && (
        <div className="mt-2.5 flex justify-center gap-1.5">
          {banners.map((banner, i) => (
            <button
              key={banner.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show banner ${i + 1}`}
              aria-current={i === current}
              className={`h-2 rounded-full transition-all ${i === current ? "w-6 bg-[#5FBB46]" : "w-2 bg-[#1C1D52]/20 hover:bg-[#1C1D52]/40"}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}
