"use client";

import { useEffect, useState } from "react";
import { Play, X } from "lucide-react";

const DEFAULT_VIDEO_URL =
  "https://drive.google.com/file/d/1RiCeZk3UYekUire0DS-8cv6IleL22sbj/view?usp=drivesdk";

export default function InternshipIntroVideoCard() {
  const [videoOpen, setVideoOpen] = useState(false);
  const videoUrl = getDriveEmbedUrl(DEFAULT_VIDEO_URL);

  useEffect(() => {
    if (!videoOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setVideoOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [videoOpen]);

  return (
    <>
      <section className="flex items-center justify-between gap-4 rounded-2xl border border-[#BFE5CB] bg-[#EAF7EE] p-4 text-left shadow-[0_8px_24px_rgba(28,29,82,0.07)] sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/80 text-[#25834D] ring-1 ring-[#CDEBD6]">
            <Play className="ml-0.5 h-5 w-5 fill-current" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-6 text-[#17452B] sm:text-lg">Learn more about this virtual internship</h2>
            <p className="mt-1 text-[13px] leading-5 text-[#496B55] sm:text-sm">Watch a short video to see what to expect.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setVideoOpen(true)}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#25834D] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1D6E40] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25834D] focus-visible:ring-offset-2"
          aria-label="Watch the virtual internship introduction video"
        >
          <Play className="h-4 w-4 fill-current" /> Watch video
        </button>
      </section>

      {videoOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#111827]/55 p-4 backdrop-blur-[3px] sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setVideoOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Virtual internship introduction video"
            className="flex max-h-[calc(100dvh-2rem)] w-full flex-col items-center"
          >
            <header className="mb-3 flex w-full max-w-[380px] items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 text-[#1C1D52] shadow-lg">
              <div className="min-w-0">
                <p className="text-sm font-bold">About the virtual internship</p>
                <p className="text-xs text-slate-500">Portrait video</p>
              </div>
              <button
                type="button"
                onClick={() => setVideoOpen(false)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25834D]"
                aria-label="Close video"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            {videoUrl ? (
              <div className="w-fit rounded-[2.8rem] border-[6px] border-[#17191D] bg-[#17191D] p-[6px] shadow-[0_28px_90px_rgba(0,0,0,0.38)] ring-1 ring-white/30">
                <div className="flex h-7 items-center justify-center gap-2" aria-hidden="true">
                  <span className="h-1.5 w-12 rounded-full bg-[#41444A]" />
                  <span className="h-2 w-2 rounded-full bg-[#30343A]" />
                </div>
                <iframe
                  src={videoUrl}
                  title="Virtual internship introduction"
                  className="block rounded-[2.1rem] bg-black"
                  style={{
                    width: "min(82vw, 350px, calc((100dvh - 150px) * 0.5625))",
                    aspectRatio: "9 / 16",
                  }}
                  allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                  allowFullScreen
                  loading="eager"
                />
              </div>
            ) : (
              <p className="rounded-2xl bg-white p-6 text-sm text-slate-600">The introduction video will be available here soon.</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function getDriveEmbedUrl(value?: string) {
  if (!value) return "";
  const match = value.match(/\/file\/d\/([\w-]+)/) || value.match(/[?&]id=([\w-]+)/);
  const id = match?.[1];
  if (id && value.includes("drive.google.com"))
    return `https://drive.google.com/file/d/${id}/preview?autoplay=1`;
  return value;
}
