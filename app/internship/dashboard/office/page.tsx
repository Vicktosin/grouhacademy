"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import FullscreenFrame from "@/components/FullscreenFrame";
import InternshipShell from "@/components/InternshipShell";
import { refreshGuide } from "@/components/guide/GuideBanner";
import ChooseCompany from "@/components/office/ChooseCompany";
import OfficeHome from "@/components/office/OfficeHome";
import InternWelcome from "@/components/onboarding/InternWelcome";
import OfficeLifeDesk from "@/components/office-life/OfficeLifeDesk";
import type { DayData } from "@/components/office-life/shared";
import type { HubData } from "@/components/simulation/hub";
import BoardView from "@/components/simulation/BoardView";
import MailView from "@/components/simulation/MailView";
import ReportView from "@/components/simulation/ReportView";
import { clearCachedJson } from "@/lib/client-cache";
import type { OfficeData } from "@/lib/office/office";
import type { officeLifeOverview } from "@/lib/office-life/server";

// My Office: where interns land, and the anchor of the internship. Office
// Life's workdays (mail, meetings, the interview, reports) happen here, at
// the intern's company; Sabi's banner above says what to do now.

type Overview = Awaited<ReturnType<typeof officeLifeOverview>>;
const TABS = { mail: "Office mail", board: "Project board", report: "My performance" } as const;
type Tab = keyof typeof TABS;

const json = async <T,>(url: string): Promise<T | null> => {
  const response = await fetch(url, { cache: "no-store" }).catch(() => null);
  return response?.ok ? ((await response.json().catch(() => null)) as T | null) : null;
};

function OfficePageContent() {
  const params = useSearchParams();
  const router = useRouter();
  const [office, setOffice] = useState<OfficeData | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [hub, setHub] = useState<HubData | null>(null);
  const [day, setDay] = useState<DayData | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [changing, setChanging] = useState(false);
  const [error, setError] = useState("");
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    const [nextOffice, nextOverview, nextHub] = await Promise.all([
      json<OfficeData>("/api/internship/office"),
      json<Overview>("/api/internship/office-life"),
      json<HubData>("/api/internship/simulation"),
    ]);
    if (!nextOffice) setError("Couldn't load your office. Please refresh the page.");
    setOffice(nextOffice);
    setOverview(nextOverview);
    setHub(nextHub);
    setUnread(nextHub?.simulation?.unread ?? 0);
    // The sidebar's badge and Sabi read these: refresh them.
    clearCachedJson("/api/internship/shell");
    refreshGuide();
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads once; state is set after the requests
    void load();
  }, [load]);

  const open = useCallback(async (number: number) => {
    setOpening(number);
    setError("");
    const response = await fetch(`/api/internship/office-life/${number}`, { cache: "no-store" }).catch(() => null);
    const data = await response?.json().catch(() => null);
    setOpening(null);
    if (!response?.ok) return setError(data?.error ?? "Couldn't open this workday.");
    setDay(data as DayData);
  }, []);

  // Sabi links straight to a workday: /internship/dashboard/office?day=1
  const requestedDay = Number(params.get("day"));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the linked workday; state is set by the request
    if (Number.isInteger(requestedDay) && requestedDay >= 1 && requestedDay <= 8) void open(requestedDay);
  }, [requestedDay, open]);

  const closeDay = () => {
    setDay(null);
    if (params.get("day")) router.replace("/internship/dashboard/office");
    void load();
  };

  if (day)
    return (
      <FullscreenFrame ownControls>
        <OfficeLifeDesk key={day.day} initial={day} onBack={closeDay} />
      </FullscreenFrame>
    );

  const requestedTab = params.get("tab") as Tab | null;
  // Mail opens as soon as there's a company (the invitation comes first);
  // the board and performance report once hired.
  const hired = Boolean(hub?.simulation?.hired);
  const tab = requestedTab && requestedTab in TABS && (hired || (requestedTab === "mail" && hub?.simulation)) ? requestedTab : null;

  if (tab)
    return (
      <div className="mx-auto w-full max-w-3xl pb-10">
        <Link href="/internship/dashboard/office" className="mb-3 inline-flex items-center gap-1.5 text-sm font-bold text-[#1C1D52]">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to my office
        </Link>
        <h1 className="mb-3 text-2xl font-bold text-[#1C1D52]">{TABS[tab]}</h1>
        {tab === "mail" ? <MailView key={params.get("open") ?? "inbox"} initialOpen={params.get("open")} onUnreadChange={(count) => { setUnread(count); refreshGuide(); }} /> : tab === "board" ? <BoardView /> : <ReportView />}
      </div>
    );

  if (!office)
    return error ? <p role="alert" className="rounded-2xl bg-white p-5 text-sm font-semibold text-red-600">{error}</p> : <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" /></div>;
  if (!office.enrolled) return <p className="rounded-2xl bg-white p-6 text-sm text-slate-500">Your office opens once you&apos;re admitted to a track.</p>;

  // Company Simulation: choose a company first (or change it before the interview).
  if (hub?.enabled && hub.application && (!hub.simulation || changing))
    return (
      <div className="mx-auto w-full max-w-3xl pb-10">
        <ChooseCompany
          companies={hub.companies ?? []}
          current={hub.simulation?.company.slug ?? null}
          suggested={hub.previousCompanySlug ?? null}
          track={hub.application.track}
          onChosen={async () => {
            setChanging(false);
            await load();
          }}
          onCancel={hub.simulation ? () => setChanging(false) : undefined}
        />
      </div>
    );

  const attempts = hub?.simulation?.interview?.attempts ?? [];
  const last = attempts[attempts.length - 1];
  const plan = hub?.simulation?.status === "HIRED_WITH_PLAN" && last ? [...last.improvements, ...last.coaching].slice(0, 4) : [];
  const workdays = overview && overview.enrolled
    ? overview.days.map((item) => ({ day: item.day, title: item.title, open: item.open, opensAt: item.opensAt, completed: Boolean(item.completedAt), score: item.score }))
    : [];

  return (
    <div className="mx-auto w-full max-w-4xl pb-10">
      <InternWelcome autoOpen />
      {error && <p role="alert" className="mb-3 rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p>}
      <OfficeHome office={office} workdays={workdays} unread={unread} plan={plan} opening={opening} onOpenDay={(number) => void open(number)} onChangeCompany={() => setChanging(true)} />
    </div>
  );
}

export default function OfficePage() {
  return (
    <InternshipShell>
      <Suspense fallback={<div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[#5FBB46]" /></div>}>
        <OfficePageContent />
      </Suspense>
    </InternshipShell>
  );
}
