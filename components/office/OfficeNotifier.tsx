"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import NoticeCard from "@/components/office/NoticeCard";
import type { OfficeNotice } from "@/lib/office/notices";
import { OFFICE_ACTIVITY_EVENT, markShown, playChime, wasShown } from "@/lib/notify/client";

// The office-wide notifier, on every internship page: when something new is
// waiting in the office (an email in a workday, a meeting starting, company
// mail), it pops up once with a chime and a button that goes straight there.
// It checks on every page, every 45 seconds while the tab is open, and right
// after anything done in the office. At a workday's desk the desk shows its
// own pop-ups (it may be full screen), so workday notices are left to it.

const POLL_MS = 45_000;
const SHOW_MS = 20_000;
const MARK = "🔔 ";

export default function OfficeNotifier() {
  const pathname = usePathname();
  const router = useRouter();
  const [notice, setNotice] = useState<OfficeNotice | null>(null);
  const showing = useRef(false);

  const check = useCallback(async () => {
    if (showing.current) return;
    const response = await fetch("/api/internship/office/notices", { cache: "no-store" }).catch(() => null);
    const data = (await response?.json().catch(() => null)) as { notices?: OfficeNotice[] } | null;
    const atDesk = window.location.pathname === "/internship/dashboard/office" && new URLSearchParams(window.location.search).has("day");
    const fresh = (data?.notices ?? []).filter((item) => !wasShown(item.id) && !(atDesk && item.id.startsWith("ol:")));
    if (!fresh.length || showing.current) return;
    markShown(...fresh.map((item) => item.id));
    showing.current = true;
    setNotice({ ...fresh[0], more: fresh.length - 1 });
    playChime();
  }, []);

  useEffect(() => {
    // Let the page settle first; the desk announces its own steps on arrival.
    const first = window.setTimeout(() => void check(), 1500);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void check();
    }, POLL_MS);
    const afterActivity = () => window.setTimeout(() => void check(), 1200);
    const visible = () => {
      if (document.visibilityState === "visible") void check();
    };
    window.addEventListener(OFFICE_ACTIVITY_EVENT, afterActivity);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      window.removeEventListener(OFFICE_ACTIVITY_EVENT, afterActivity);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [check, pathname]);

  // While a notice is up, the tab title says so (for interns on another tab).
  useEffect(() => {
    if (!notice) return;
    if (!document.title.startsWith(MARK)) document.title = MARK + document.title;
    const timer = window.setTimeout(() => {
      showing.current = false;
      setNotice(null);
    }, SHOW_MS);
    return () => {
      window.clearTimeout(timer);
      if (document.title.startsWith(MARK)) document.title = document.title.slice(MARK.length);
    };
  }, [notice]);

  function close() {
    showing.current = false;
    setNotice(null);
  }

  if (!notice) return null;
  return (
    <div className="fixed right-3 top-20 z-[80] sm:right-5">
      <NoticeCard
        notice={notice}
        onDismiss={close}
        onAction={() => {
          close();
          router.push(notice.href);
        }}
      />
    </div>
  );
}
