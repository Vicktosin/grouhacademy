"use client";

import { useState } from "react";
import { Minimize2, Play, X } from "lucide-react";

export default function InternshipIntroVideoCard() {
  const [videoOpen, setVideoOpen] = useState(false);
  const [videoMinimized, setVideoMinimized] = useState(false);
  const videoUrl = getDriveEmbedUrl(
    process.env.NEXT_PUBLIC_INTERNSHIP_INTRO_VIDEO_URL ||
      "https://drive.google.com/file/d/1ddqC2zKdUz5gZJPEZplQmQ6GLOHW7DLX/view?usp=drivesdk",
  );

  return (
    <>
      <section className="flex items-center justify-between gap-4 rounded-2xl border border-[#dce9f7] bg-white p-4 text-left shadow-[0_8px_24px_rgba(28,29,82,0.08)] sm:p-5">
        <div className="min-w-0">
          <h2 className="text-base font-bold leading-6 text-[#1C1D52] sm:text-lg">Learn more about this virtual internship</h2>
          <p className="mt-1 text-[13px] leading-5 text-slate-600 sm:text-sm">Watch a short video to see what to expect.</p>
        </div>
        <button
          type="button"
          onClick={() => { setVideoOpen(true); setVideoMinimized(false); }}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#e8f7eb] px-4 py-3 text-sm font-bold text-[#1C1D52] transition hover:bg-[#d8f0dc]"
          aria-label="Watch the virtual internship introduction video"
        >
          <Play className="h-4 w-4 fill-current" /> Watch video
        </button>
      </section>
      {videoOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10112f]/65 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setVideoOpen(false); }}>
          <section
            role="dialog"
            aria-modal={!videoMinimized}
            aria-label="Virtual internship introduction video"
            className={`w-full overflow-hidden rounded-2xl bg-white shadow-2xl ${videoMinimized ? "fixed bottom-4 right-4 max-w-[min(22rem,calc(100vw-2rem))]" : "max-w-2xl"}`}
          >
            <header className="flex items-center justify-between gap-3 bg-[#1C1D52] px-4 py-3 text-white">
              <h2 className="text-sm font-bold">About the virtual internship</h2>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => setVideoMinimized((value) => !value)} className="rounded-lg p-2 hover:bg-white/10" aria-label={videoMinimized ? "Restore video" : "Minimize video"}>
                  <Minimize2 className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => setVideoOpen(false)} className="rounded-lg p-2 hover:bg-white/10" aria-label="Close video">
                  <X className="h-4 w-4" />
                </button>
              </div>
            </header>
            {!videoMinimized && (
              videoUrl ? (
                <div className="aspect-video bg-black">
                  <iframe src={videoUrl} title="Virtual internship introduction" className="h-full w-full" allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
                </div>
              ) : (
                <p className="p-6 text-sm text-slate-600">The introduction video will be available here soon.</p>
              )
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
  if (id && value.includes("drive.google.com")) return `https://drive.google.com/file/d/${id}/preview?autoplay=1`;
  return value;
}
