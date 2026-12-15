"use client";

import { Bell, Mail, Video, ClipboardList, Volume2, VolumeX, X, PartyPopper } from "lucide-react";
import { useState } from "react";
import { setSoundOn, soundOn } from "@/lib/notify/client";

// The office pop-up: who or what, one line on it, and the button that takes
// the intern straight there. Used by the desk (OfficeLifeDesk) and by the
// office-wide notifier (OfficeNotifier), which also shows it on other pages.

export type NoticeKind = "mail" | "meeting" | "email" | "report" | "work" | "workday" | "done";

export type Notice = {
  id: string;
  kind: NoticeKind;
  title: string;
  body: string;
  /** The button: what it says. */
  action: string;
  /** Initials of the person it's from, when there is one. */
  from?: string | null;
  /** More notices waiting behind this one. */
  more?: number;
};

const ICONS = { mail: Mail, email: Mail, meeting: Video, report: ClipboardList, work: ClipboardList, workday: Bell, done: PartyPopper } as const;

export default function NoticeCard({
  notice,
  onAction,
  onDismiss,
  className = "",
}: {
  notice: Notice;
  onAction: () => void;
  onDismiss: () => void;
  className?: string;
}) {
  const [sound, setSound] = useState(soundOn);
  const Icon = ICONS[notice.kind];
  return (
    <div
      role="status"
      aria-live="polite"
      className={`w-[min(380px,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-white text-left shadow-[0_18px_44px_rgba(28,29,82,0.28)] ${className}`}
      style={{ animation: "sabirole-notice-in 260ms cubic-bezier(.2,.9,.3,1.2)" }}
    >
      <style>{"@keyframes sabirole-notice-in{from{opacity:0;transform:translateY(-12px) scale(.97)}to{opacity:1;transform:none}}"}</style>
      <div className="flex gap-3 border-l-4 border-[#5FBB46] p-3.5">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1C1D52] text-[13px] font-bold text-white">
          {notice.from ?? <Icon className="h-5 w-5" aria-hidden="true" />}
          <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white bg-[#EA4335]" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold leading-snug text-[#1C1D52]">{notice.title}</p>
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-slate-600">{notice.body}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button type="button" onClick={onAction} className="rounded-full bg-[#5FBB46] px-4 py-1.5 text-[13px] font-bold text-[#14204f] transition active:scale-[0.98]">
              {notice.action}
            </button>
            <button type="button" onClick={onDismiss} className="rounded-full px-3 py-1.5 text-[13px] font-semibold text-slate-500 hover:bg-slate-100">
              Later
            </button>
            {Boolean(notice.more) && <span className="text-[12px] text-slate-400">+{notice.more} more</span>}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1">
          <button type="button" onClick={onDismiss} aria-label="Close" className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
            <X className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setSoundOn(!sound);
              setSound(!sound);
            }}
            aria-label={sound ? "Turn notification sound off" : "Turn notification sound on"}
            title={sound ? "Sound on" : "Sound off"}
            className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}
