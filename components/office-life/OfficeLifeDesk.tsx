"use client";

import { announceWorkSubmitted } from "@/lib/trial-events";
import { ArrowLeft, Check, ClipboardList, Clock, Lock, Mail, Video } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { FullscreenToggle } from "@/components/FullscreenFrame";
import MailApp from "./MailApp";
import MeetApp from "./MeetApp";
import ReportsApp from "./ReportsApp";
import { initials, personById, type Act, type DayData, type StepView } from "./shared";
import NoticeCard, { type Notice } from "@/components/office/NoticeCard";
import { DESK_FOCUS_EVENT, refreshGuide } from "@/components/guide/GuideBanner";
import { markShown, officeActivity, playChime, wasShown } from "@/lib/notify/client";
import { checkForAchievements } from "@/lib/achievement-events";
import { companyLogoForDomain } from "@/lib/simulation/logos";

// A Office Life workday: clock in, then work through the day's steps in
// order using Mail, Meet and Reports, as at a real job.

type App = "mail" | "meet" | "reports";

const appFor = (step: StepView | undefined): App =>
  !step ? "mail" : step.kind === "meeting" ? "meet" : step.kind === "report" || step.kind === "work" ? "reports" : "mail";

const ICON = { inbox: Mail, email: Mail, meeting: Video, report: ClipboardList, work: ClipboardList } as const;

const noticeId = (day: number, stepId: string) => `ol:${day}:${stepId}`;
const firstName = (name: string) => name.split(" ")[0];
const names = (list: string[]) => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

/** The pop-up for a step that has just arrived: who it's from and the button that opens it. */
export function noticeForStep(day: DayData, step: StepView): Notice & { stepId: string } {
  const person = (id: Parameters<typeof personById>[1]) => personById(day.people, id);
  const base = { id: noticeId(day.day, step.id), stepId: step.id };
  switch (step.kind) {
    case "inbox": {
      const from = person(step.from);
      return { ...base, kind: "mail", from: initials(from.name), title: `New email from ${firstName(from.name)}`, body: step.subject, action: "Open it" };
    }
    case "meeting": {
      const who = step.participants.map((id) => person(id));
      const interview = step.meetingType === "interview";
      return {
        ...base,
        kind: "meeting",
        from: initials(who[0]?.name ?? "M"),
        title: interview ? "Your interview is starting" : `${names(who.map((p) => firstName(p.name)))} ${who.length === 1 ? "is" : "are"} waiting in a meeting`,
        body: step.title,
        action: "Join now",
      };
    }
    case "email": {
      const to = step.to.map((id) => person(id));
      return { ...base, kind: "email", from: initials(to[0]?.name ?? "E"), title: `${names(to.map((p) => firstName(p.name)))} ${to.length === 1 ? "needs" : "need"} an email from you`, body: step.task, action: "Write it" };
    }
    case "report":
      return { ...base, kind: "report", from: null, title: "Time to send your report", body: step.title, action: "Write it" };
    default:
      return { ...base, kind: "work", from: null, title: "New task for you", body: step.title, action: "See the task" };
  }
}

export default function OfficeLifeDesk({ initial, onBack }: { initial: DayData; onBack: () => void }) {
  const [day, setDay] = useState(initial);
  const [app, setApp] = useState<App>(() => appFor(initial.steps.find((step) => step.available)));
  const [toast, setToast] = useState<string | null>(null);
  const [notice, setNotice] = useState<(Notice & { stepId: string | null }) | null>(null);
  // Asks Mail to open an email ("compose" for a new one); n makes each request new.
  const [mailFocus, setMailFocus] = useState<{ id: string; n: number } | null>(null);
  const noticeTimer = useRef<number | null>(null);
  const [now, setNow] = useState(() => new Date());
  const current = day.steps.find((step) => step.available);
  const logo = companyLogoForDomain(day.company.domain);
  const doneCount = day.steps.filter((step) => step.done).length;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  /** Show a pop-up once (it's remembered across pages), with the chime. */
  const announce = useCallback((next: Notice & { stepId: string | null }, delay: number) => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => {
      if (wasShown(next.id)) return;
      markShown(next.id);
      setNotice(next);
      playChime();
    }, delay);
  }, []);
  useEffect(() => () => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current);
  }, []);

  /** Open whatever the step needs: the email, a new email, the meeting or the report. */
  const openStep = useCallback(
    (stepId: string | null) => {
      setNotice(null);
      const step = day.steps.find((item) => item.id === stepId) ?? day.steps.find((item) => item.available);
      if (!step) return;
      setApp(appFor(step));
      if (step.kind === "inbox") setMailFocus({ id: step.id, n: Date.now() });
      if (step.kind === "email") setMailFocus({ id: "compose", n: Date.now() });
    },
    [day],
  );

  // Arriving at the desk with something waiting: say so.
  useEffect(() => {
    if (current && day.clockedInAt) announce(noticeForStep(day, current), 700);
    // Only on arrival; later steps are announced as they come.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sabi's button, pressed while already here, opens the step.
  useEffect(() => {
    const onFocus = (event: Event) => {
      const detail = (event as CustomEvent<{ day: number; stepId: string }>).detail;
      if (detail?.day === day.day) openStep(detail.stepId);
    };
    window.addEventListener(DESK_FOCUS_EVENT, onFocus);
    return () => window.removeEventListener(DESK_FOCUS_EVENT, onFocus);
  }, [day.day, openStep]);

  const act: Act = useCallback(
    async (body) => {
      const response = await fetch(`/api/internship/office-life/${day.day}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).catch(() => null);
      const data = await response?.json().catch(() => null);
      if (!response?.ok) return data?.error ?? "That didn't go through. Check your connection and try again.";
      const next = data as DayData;
      // The day's last step can finish a week of tasks.
      if (next.steps.every((step) => !step.available)) announceWorkSubmitted();
      // When the work moves to a new step, open the app it needs.
      const before = day.steps.find((step) => step.available)?.id;
      const after = next.steps.find((step) => step.available);
      // An email being sent opens its reply first; the next step is announced a moment later.
      const replying = body.action === "email";
      if (after && after.id !== before && !replying) setApp(appFor(after));
      setDay(next);
      if (after && after.id !== before) announce(noticeForStep(next, after), replying ? 2200 : 900);
      if (!day.completedAt && next.completedAt)
        announce({ id: noticeId(next.day, "done"), stepId: null, kind: "done", from: null, title: "Workday complete!", body: `Your score: ${next.score}/100. Sabi has your next step.`, action: "Back to My Office" }, replying ? 2200 : 900);
      checkForAchievements();
      officeActivity();
      refreshGuide();
      return null;
    },
    [day, announce],
  );

  const clock = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" });

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#DADCE0] bg-white shadow-[0_8px_24px_rgba(28,29,82,0.09)]" style={{ fontFamily: "Roboto, Arial, sans-serif" }}>
      <header className="flex flex-wrap items-center gap-3 border-b border-[#E8EAED] bg-white px-4 py-2.5">
        <button type="button" onClick={onBack} aria-label="All workdays" className="rounded-full p-2 text-[#5F6368] hover:bg-[#F1F3F4]">
          <ArrowLeft className="h-5 w-5" />
        </button>
        {logo ? (
          <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-0.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- tiny static icon */}
            <img src={logo} alt={`${day.company.name} logo`} className="h-full w-full object-contain" />
          </span>
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0B57D0] text-[14px] font-black text-white">{day.company.name.charAt(0).toUpperCase() || "B"}</span>
        )}
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[14px] font-medium text-[#202124]">{day.company.name}</p>
          <p className="truncate text-[12px] text-[#5F6368]">
            {day.department} · Workday {day.day}: {day.title}
          </p>
        </div>
        <div className="ml-auto flex items-center gap-2 text-[13px] text-[#3C4043]">
          <Clock className="h-4 w-4 text-[#5F6368]" /> {clock}
          {day.clockedInAt && <span className="hidden text-[#5F6368] sm:inline">· in since {new Date(day.clockedInAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })}</span>}
          <FullscreenToggle className="bg-[#F1F3F4] text-[#3C4043] hover:bg-[#E8EAED]" />
        </div>
      </header>

      {!day.clockedInAt ? (
        <div className="flex min-h-[520px] flex-col items-center justify-center gap-3 bg-[#F8F9FA] p-8 text-center">
          <p className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[#5F6368]">Workday {day.day}</p>
          <p className="text-[26px] text-[#202124]">{day.title}</p>
          <p className="max-w-lg text-[14px] text-[#5F6368]">{day.summary}</p>
          {day.dueAt && <p className="text-[13px] text-[#5F6368]">Finish by {new Date(day.dueAt).toLocaleString("en-GB", { weekday: "long", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })} (Lagos time) to be on time.</p>}
          <button
            type="button"
            onClick={() => void act({ action: "clock-in" })}
            className="mt-3 rounded-full bg-[#0B57D0] px-8 py-3 text-[15px] font-medium text-white hover:bg-[#0842A0]"
          >
            Clock in and start work
          </button>
        </div>
      ) : (
        <div className="grid lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="border-b border-[#E8EAED] bg-[#F8F9FA] p-4 lg:border-b-0 lg:border-r">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#5F6368]">Today · {doneCount}/{day.steps.length}</p>
            <ol className="mt-3 space-y-1.5">
              {day.steps.map((step) => {
                const Icon = ICON[step.kind];
                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      disabled={!step.available && !step.done}
                      onClick={() => setApp(appFor(step))}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] ${step.available ? "bg-[#D3E3FD] font-medium text-[#041E49]" : step.done ? "text-[#3C4043] hover:bg-[#F1F3F4]" : "text-[#9AA0A6]"}`}
                    >
                      <span className="mt-0.5">
                        {step.done ? <Check className="h-4 w-4 text-[#137333]" /> : step.available ? <Icon className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        {step.title}
                        {step.available && <span className="block text-[11px] font-normal text-[#0B57D0]">Now</span>}
                        {step.feedback && <span className="block text-[11px] font-normal text-[#5F6368]">{step.feedback.score}/100</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            {day.completedAt && (
              <div className="mt-4 rounded-lg bg-[#E6F4EA] p-3 text-[13px] text-[#137333]">
                <p className="font-semibold">Workday complete</p>
                <p>Score: {day.score}/100</p>
              </div>
            )}
          </aside>

          <div className="flex min-w-0 flex-col">
            <nav className="flex border-b border-[#E8EAED] bg-white" role="tablist">
              {(
                [
                  ["mail", "Mail", Mail],
                  ["meet", "Meet", Video],
                  ["reports", "Reports", ClipboardList],
                ] as const
              ).map(([key, label, Icon]) => {
                const due = current && appFor(current) === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={app === key}
                    onClick={() => setApp(key)}
                    className={`relative -mb-px inline-flex flex-1 items-center justify-center gap-2 border-b-[3px] px-4 py-3 text-[14px] font-medium sm:flex-none sm:px-6 ${app === key ? "border-[#0B57D0] text-[#0B57D0]" : "border-transparent text-[#5F6368] hover:bg-[#F8F9FA]"}`}
                  >
                    <Icon className="h-4 w-4" /> {label}
                    {due && <span className="h-2 w-2 rounded-full bg-[#EA4335]" aria-label="needs you" />}
                  </button>
                );
              })}
            </nav>
            <div className="min-h-0 flex-1">
              {app === "mail" && <MailApp day={day} act={act} onSent={setToast} focus={mailFocus} />}
              {app === "meet" && <MeetApp day={day} act={act} onDone={setToast} />}
              {app === "reports" && <ReportsApp day={day} act={act} onSent={setToast} />}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="fixed right-3 top-20 z-[95] sm:right-5">
          <NoticeCard
            notice={notice}
            onDismiss={() => setNotice(null)}
            onAction={() => (notice.kind === "done" ? onBack() : openStep(notice.stepId))}
          />
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[90] -translate-x-1/2 rounded-lg bg-[#323232] px-5 py-3 text-[14px] text-white shadow-lg" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
