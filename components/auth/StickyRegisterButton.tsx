"use client";

import { useEffect, useState } from "react";
import { ArrowDown } from "lucide-react";

/**
 * Phones only: keeps the way to the sign-up form on screen while someone is
 * at the video. Hidden while the same button in the intro, or the form
 * itself, is showing.
 */
export default function StickyRegisterButton({ introButtonId, formId }: { introButtonId: string; formId: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const introButton = document.getElementById(introButtonId);
    const form = document.getElementById(formId);
    if (!introButton || !form) return;
    let introShowing = true;
    let formShowing = false;
    const update = () => setVisible(!introShowing && !formShowing);
    const introObserver = new IntersectionObserver(([entry]) => {
      introShowing = entry.isIntersecting;
      update();
    });
    // The form counts as reached once it is halfway up the screen, not when
    // its heading first peeks in below the video.
    const formObserver = new IntersectionObserver(
      ([entry]) => {
        formShowing = entry.isIntersecting;
        update();
      },
      { rootMargin: "0px 0px -50% 0px" },
    );
    introObserver.observe(introButton);
    formObserver.observe(form);
    return () => {
      introObserver.disconnect();
      formObserver.disconnect();
    };
  }, [introButtonId, formId]);

  if (!visible) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 shadow-[0_-8px_24px_rgba(28,29,82,0.12)] backdrop-blur md:hidden">
      <a
        href="#create-account"
        className="mx-auto flex w-full max-w-md items-center justify-center gap-2 rounded-xl bg-[#1c1d52] px-5 py-3.5 text-sm font-semibold text-white transition hover:bg-[#292a68] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#1c1d52]/30"
      >
        Create your account now
        <ArrowDown className="h-4 w-4" aria-hidden="true" />
      </a>
    </div>
  );
}
