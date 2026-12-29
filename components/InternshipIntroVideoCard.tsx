"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronRight, Maximize2, Pause, Play, Volume2, VolumeX, X } from "lucide-react";

export const VIDEO_URL = "/videos/virtual-internship-explainer.mp4";

/**
 * "Learn more" video. `banner` is the payment-page card; `compact` is one
 * tappable row that sits inside a form (the sign-up page).
 */
export default function InternshipIntroVideoCard({ variant = "banner" }: { variant?: "banner" | "compact" }) {
  const [videoOpen, setVideoOpen] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!videoOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        videoRef.current?.pause();
        setIsPlaying(false);
        setVideoOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [videoOpen]);

  useEffect(() => {
    if (!videoOpen || !videoRef.current) return;
    void videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
  }, [videoOpen]);

  function openVideo() {
    setCurrentTime(0);
    setDuration(0);
    setIsMuted(false);
    setIsPlaying(false);
    setVideoOpen(true);
  }

  function closeVideo() {
    videoRef.current?.pause();
    setIsPlaying(false);
    setVideoOpen(false);
  }

  function togglePlayback() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
    else {
      video.pause();
      setIsPlaying(false);
    }
  }

  function toggleMute() {
    const next = !isMuted;
    setIsMuted(next);
    if (videoRef.current) videoRef.current.muted = next;
  }

  return (
    <>
      {variant === "compact" ? (
        <button
          type="button"
          onClick={openVideo}
          className="group flex w-full items-center gap-3 rounded-2xl border border-[#BFE5CB] bg-[#EAF7EE] p-3 text-left transition hover:border-[#8FD0A6] hover:bg-[#E1F3E7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25834D] focus-visible:ring-offset-2"
          aria-label="Watch a short video of how the SabiRole virtual internship works"
        >
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#25834D] text-white shadow-sm">
            <span className="absolute inset-0 animate-ping rounded-full bg-[#25834D]/25 motion-reduce:hidden" aria-hidden="true" />
            <Play className="relative ml-0.5 h-4 w-4 fill-current" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold leading-5 text-[#17452B]">Not sure yet? See how it works</span>
            <span className="block text-xs leading-5 text-[#496B55]">Watch a short video of the virtual internship.</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-[#25834D] transition group-hover:translate-x-0.5" />
        </button>
      ) : (
        <section className="flex items-center justify-between gap-4 rounded-2xl border border-[#BFE5CB] bg-[#EAF7EE] p-4 text-left shadow-[0_8px_24px_rgba(28,29,82,0.07)] sm:p-5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-bold leading-6 text-[#17452B] sm:text-lg">Learn more about this virtual internship</h2>
              <p className="mt-1 text-[13px] leading-5 text-[#496B55] sm:text-sm">Watch a short video to see what to expect.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={openVideo}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#25834D] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1D6E40] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25834D] focus-visible:ring-offset-2"
            aria-label="Watch the virtual internship introduction video"
          >
            <Play className="h-4 w-4 fill-current" /> Watch video
          </button>
        </section>
      )}

      {videoOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-[#111827]/55 p-4 backdrop-blur-[3px] sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeVideo();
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
                onClick={closeVideo}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700 transition hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#25834D]"
                aria-label="Close video"
              >
                <X className="h-5 w-5" />
              </button>
            </header>

            <div className="w-fit rounded-[2.8rem] border-[6px] border-[#17191D] bg-[#17191D] p-[6px] shadow-[0_28px_90px_rgba(0,0,0,0.38)] ring-1 ring-white/30">
              <div className="flex h-7 items-center justify-center gap-2" aria-hidden="true">
                <span className="h-1.5 w-12 rounded-full bg-[#41444A]" />
                <span className="h-2 w-2 rounded-full bg-[#30343A]" />
              </div>
              <video
                ref={videoRef}
                src={VIDEO_URL}
                autoPlay
                controls={false}
                playsInline
                preload="auto"
                className="block rounded-[2.1rem] bg-black object-contain"
                style={{
                  width: "min(82vw, 350px, calc((100dvh - 220px) * 0.5625))",
                  aspectRatio: "9 / 16",
                }}
                onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
                onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                aria-label="Virtual internship introduction video"
              />
            </div>
            <div className="mt-3 flex w-full max-w-[380px] items-center gap-3 rounded-2xl bg-white px-3 py-2.5 text-[#1C1D52] shadow-lg">
              <button type="button" onClick={togglePlayback} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF7EE] text-[#25834D] hover:bg-[#D9F0E1]" aria-label={isPlaying ? "Pause video" : "Play video"}>
                {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
              </button>
              <div className="min-w-0 flex-1">
                <input
                  type="range"
                  min={0}
                  max={duration || 0}
                  step={0.1}
                  value={Math.min(currentTime, duration || 0)}
                  onChange={(event) => {
                    const time = Number(event.currentTarget.value);
                    if (videoRef.current) videoRef.current.currentTime = time;
                    setCurrentTime(time);
                  }}
                  aria-label="Seek video"
                  className="block h-2 w-full cursor-pointer accent-[#25834D]"
                />
                <div className="mt-1 flex justify-between text-[10px] tabular-nums text-slate-500">
                  <span>{timeLabel(currentTime)}</span>
                  <span>{timeLabel(duration)}</span>
                </div>
              </div>
              <button type="button" onClick={toggleMute} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100" aria-label={isMuted ? "Unmute video" : "Mute video"}>
                {isMuted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
              </button>
              <button type="button" onClick={() => void videoRef.current?.requestFullscreen?.()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100" aria-label="Watch video fullscreen">
                <Maximize2 className="h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function timeLabel(value: number) {
  if (!Number.isFinite(value)) return "0:00";
  const seconds = Math.max(0, Math.floor(value));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
