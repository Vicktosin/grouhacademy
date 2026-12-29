"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";
import { VIDEO_URL } from "@/components/InternshipIntroVideoCard";

/**
 * The internship explainer, playing in the page itself (the sign-up page).
 * The video only downloads once someone presses play.
 */
export default function InternshipIntroVideoEmbed() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  function start() {
    setStarted(true);
    videoRef.current?.focus();
    // If playback is refused, the player's own controls are showing by now.
    void videoRef.current?.play().catch(() => undefined);
  }

  return (
    <div className="relative mx-auto aspect-[9/16] w-full max-w-[250px] overflow-hidden rounded-3xl border-4 border-white bg-white shadow-[0_18px_50px_rgba(28,29,82,0.18)] md:max-w-[340px]">
      <video
        ref={videoRef}
        src={VIDEO_URL}
        poster="/videos/virtual-internship-explainer-poster.jpg"
        preload="none"
        controls={started}
        playsInline
        tabIndex={started ? 0 : -1}
        className="h-full w-full object-cover outline-none"
        aria-label="How the SabiRole virtual internship works"
      />
      {/* The poster leaves clear space above its phone for this button; the
          whole picture is tappable. */}
      {!started && (
        <button
          type="button"
          onClick={start}
          className="group absolute inset-0 flex items-start justify-center rounded-[1.25rem] pt-[16%] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#25834D]"
          aria-label="Play video: how the SabiRole virtual internship works"
        >
          <span className="flex items-center gap-2 rounded-full bg-[#25834D] px-5 py-3 text-sm font-bold text-white shadow-lg transition group-hover:bg-[#1D6E40]">
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            Watch video
          </span>
        </button>
      )}
    </div>
  );
}
