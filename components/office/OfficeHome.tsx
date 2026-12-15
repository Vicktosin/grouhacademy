"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Briefcase, Building2, CalendarDays, CheckCircle2, ClipboardList, Inbox, KanbanSquare, Laptop, Lock, MessageSquareQuote, Star, Target, Users, Video } from "lucide-react";

import { CompanyLogo } from "@/components/simulation/CompanyPicker";
import { StaffCard } from "@/components/simulation/StaffCard";
import type { OfficeData } from "@/lib/office/office";

// My Office's main view: the office itself (company, people, departments,
// org chart), your place in it, today's workday, the week ahead, and how
// you're doing. The details live on their own pages (Tasks, Practice Lab,
// Resources); this page points to them, like a real office.

type Office = Extract<OfficeData, { enrolled: true }>;
type Workday = { day: number; title: string; open: boolean; opensAt: string | null; completed: boolean; score: number | null; stepsDone?: number; stepsTotal?: number };

const card = "min-w-0 rounded-2xl bg-white p-5 shadow-[0_8px_24px_rgba(28,29,82,0.08)]";
const h2 = "flex items-center gap-2 text-base font-bold text-[#1C1D52]";
const initials = (name: string) => name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" }) : "");

const STATUS: Record<string, { label: string; tone: string }> = {
  CHOSEN: { label: "Candidate: interview first", tone: "bg-amber-100 text-amber-800" },
  APPLIED: { label: "Candidate: interview first", tone: "bg-amber-100 text-amber-800" },
  HIRED: { label: "Hired", tone: "bg-emerald-100 text-emerald-800" },
  HIRED_WITH_PLAN: { label: "Hired · development plan", tone: "bg-emerald-100 text-emerald-800" },
  COMPLETED: { label: "Level complete", tone: "bg-[#1C1D52] text-white" },
};

export default function OfficeHome({ office, workdays, unread, plan, opening, onOpenDay, onChangeCompany }: {
  office: Office;
  workdays: Workday[];
  unread: number;
  plan: string[];
  opening: number | null;
  onOpenDay: (day: number) => void;
  onChangeCompany?: () => void;
}) {
  const { company, you, simulation, current, org, performance } = office;
  const status = simulation.enabled && simulation.status ? STATUS[simulation.status] : null;
  const hired = !simulation.enabled || simulation.hired;
  const notes = [...performance.managerNotes.map((note) => ({ ...note, who: "Manager" })), ...performance.clientFeedback.map((note) => ({ ...note, who: "Client" }))];

  return (
    <div className="space-y-4">
      {/* The office and your place in it */}
      <section className="rounded-3xl bg-gradient-to-br from-[#1C1D52] to-[#2f3a8f] p-5 text-white">
        <div className="flex items-center gap-3">
          {company.slug ? (
            <CompanyLogo company={{ slug: company.slug, name: company.name, accentColor: company.accentColor }} size="h-12 w-12" />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white/10"><Building2 className="h-6 w-6 text-[#9be28a]" aria-hidden="true" /></span>
          )}
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9be28a]">My Office</p>
            <h1 className="truncate text-xl font-bold leading-tight sm:text-2xl">{company.name}</h1>
            <p className="truncate text-xs text-white/70">{company.sector} · {you.department} team</p>
          </div>
        </div>
        <p className="mt-4 text-sm leading-6 text-white/85">
          {hired ? `You're ${/^[aeiou]/i.test(you.role) ? "an" : "a"} ${you.role} in ${you.team}, working on ${office.project.name} for ${office.project.client}.` : `You're interviewing for ${/^[aeiou]/i.test(you.role) ? "an" : "a"} ${you.role} role in ${you.team}.`}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {status && <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${status.tone}`}>{status.label}</span>}
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/85">{you.track} · {you.level}</span>
          <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/85">{office.mode === "self-paced" ? "Self-paced" : office.mode === "cohort" ? "Cohort" : "Waiting for a cohort"}</span>
          {onChangeCompany && !office.interviewDone && simulation.status === "CHOSEN" && (
            <button type="button" onClick={onChangeCompany} className="text-[11px] font-bold text-[#9be28a] underline-offset-2 hover:underline">Change company</button>
          )}
        </div>
        {simulation.hired && you.staffId && you.simEmail && (
          <div className="mt-4">
            <StaffCard name={you.name} roleTitle={you.role} team={you.team} company={company.name} accentColor={company.accentColor} staffId={you.staffId} simEmail={you.simEmail} hiredAt={you.hiredAt} />
          </div>
        )}
      </section>

      {/* Today in the office */}
      <section className={card}>
        <h2 className={h2}><Briefcase className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> Today in the office</h2>
        {current ? (
          <div className="mt-3 rounded-xl border border-[#5FBB46]/40 bg-[#F3FAF0] p-4">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#2f7d52]">Workday {current.day} · {current.stepsDone}/{current.stepsTotal} done</p>
            <p className="mt-1 font-bold text-[#1C1D52]">{current.title}</p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
              {current.step.kind === "meeting" ? <Video className="h-4 w-4 shrink-0" aria-hidden="true" /> : current.step.kind === "inbox" || current.step.kind === "email" ? <Inbox className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ClipboardList className="h-4 w-4 shrink-0" aria-hidden="true" />}
              Next: {current.step.title}
              {current.step.with.length > 0 && <span className="text-slate-400"> · with {current.step.with.map((name) => name.split(" ")[0]).join(", ")}</span>}
            </p>
            <button type="button" onClick={() => onOpenDay(current.day)} disabled={opening !== null} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-[#5FBB46] px-4 py-2.5 text-sm font-bold text-[#14204f] disabled:opacity-60">
              {current.clockedIn ? (current.step.interview ? "Join my interview" : "Continue my day") : "Clock in"} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-600">No workday open right now. Your schedule below shows what&apos;s next.</p>
        )}
        {workdays.length > 0 && (
          <ol className="mt-4 grid gap-2 sm:grid-cols-2">
            {workdays.map((day) => (
              <li key={day.day}>
                <button type="button" onClick={() => onOpenDay(day.day)} disabled={(!day.open && !day.completed) || opening !== null} className="flex w-full items-center gap-3 rounded-xl border border-slate-100 bg-[#F8FAFD] px-3 py-2.5 text-left disabled:cursor-default">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${day.completed ? "bg-emerald-100 text-emerald-700" : day.open ? "bg-[#5FBB46] text-white" : "bg-slate-200 text-slate-500"}`}>
                    {day.completed ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : day.open ? day.day : <Lock className="h-3.5 w-3.5" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#1C1D52]">{day.title}</span>
                    <span className="block text-[11px] text-slate-500">{day.completed ? `Done · ${day.score ?? "–"}/100` : day.open ? "Open now" : day.opensAt ? `Opens ${date(day.opensAt)}` : "Opens after this week's tasks"}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Around the office: where the detail lives */}
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Around the office">
        {[
          { href: "?tab=mail", label: "Office mail", icon: Inbox, badge: unread, show: simulation.chosen },
          { href: "/internship/dashboard/tasks", label: "My tasks", icon: ClipboardList, badge: 0, show: true },
          { href: "/internship/dashboard/lab", label: "My desk (Practice Lab)", icon: Laptop, badge: 0, show: true },
          { href: "/internship/dashboard/resources", label: "Resource Library", icon: BookOpen, badge: 0, show: true },
          { href: "?tab=board", label: "Project board", icon: KanbanSquare, badge: 0, show: simulation.hired },
          { href: "?tab=report", label: "My performance", icon: Target, badge: 0, show: simulation.hired },
        ]
          .filter((item) => item.show && item.href)
          .map((item) => (
            <Link key={item.label} href={item.href} className="relative flex items-center gap-2 rounded-2xl bg-white px-3 py-3 text-xs font-bold text-[#1C1D52] shadow-[0_4px_16px_rgba(28,29,82,0.07)]">
              <item.icon className="h-5 w-5 shrink-0 text-[#2f7d52]" aria-hidden="true" />
              <span className="leading-4">{item.label}</span>
              {item.badge > 0 && <span className="ml-auto rounded-full bg-[#5FBB46] px-1.5 text-[10px] text-white">{item.badge}</span>}
            </Link>
          ))}
      </nav>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        {/* This week */}
        <section className={card}>
          <h2 className={h2}><CalendarDays className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> Your week</h2>
          <p className="mt-1 text-xs text-slate-500">{office.mode === "self-paced" ? "At your own pace: the next workday opens when you finish this week's tasks." : "Your cohort's dates and deadlines."}</p>
          {office.schedule.length ? (
            <ul className="mt-3 space-y-2">
              {office.schedule.map((item) => (
                <li key={item.kind + item.title} className="rounded-xl bg-[#F8FAFD] px-3 py-2.5">
                  <p className="break-words text-sm font-semibold text-[#1C1D52]">{item.title}</p>
                  <p className="text-[11px] text-slate-500">{item.detail}</p>
                  {item.meetings.length > 0 && (
                    <p className="mt-1 text-[11px] text-slate-600">Meetings: {item.meetings.map((meeting) => `${meeting.title}${meeting.done ? " ✓" : ""}`).join(" · ")}</p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-600">Nothing scheduled. You&apos;re all caught up.</p>
          )}
        </section>

        {/* Tasks peek */}
        <section className={card}>
          <h2 className={h2}><ClipboardList className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> Your tasks</h2>
          <p className="mt-1 text-xs text-slate-500">{office.tasks.passed} of {office.tasks.total} passed. The full briefs are on your Tasks page.</p>
          {office.tasks.next.length ? (
            <ul className="mt-3 divide-y divide-slate-100">
              {office.tasks.next.map((task) => (
                <li key={task.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[#1C1D52]">{task.title}</span>
                    <span className="block text-[11px] text-slate-500">{task.status}{task.due ? ` · due ${task.due}` : ""}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-slate-600">No tasks waiting on you right now.</p>
          )}
          <Link href="/internship/dashboard/tasks" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#2f7d52]">Open Tasks <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
        </section>
      </div>

      {/* How you're doing */}
      <section className={card}>
        <h2 className={h2}><Target className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> How you&apos;re doing</h2>
        <div className="mt-3 flex items-center gap-4">
          <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-[#1C1D52] text-white">
            <span className="text-xl font-bold leading-none">{performance.readiness ?? "–"}</span>
            <span className="mt-0.5 text-[9px] uppercase tracking-wide text-white/70">readiness</span>
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">What {performance.manager?.split(" ")[0] ?? "your manager"} thinks</p>
            <p className="mt-0.5 text-sm leading-6 text-slate-700">{performance.bossView}</p>
          </div>
        </div>
        {plan.length > 0 && (
          <div className="mt-4 rounded-xl border-l-4 border-amber-400 bg-amber-50/60 p-3">
            <p className="text-sm font-bold text-[#1C1D52]">Your development plan</p>
            <ul className="mt-2 space-y-1.5 text-sm leading-5 text-slate-700">
              {plan.map((item) => <li key={item} className="flex gap-2"><Star className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />{item}</li>)}
            </ul>
          </div>
        )}
        {notes.length > 0 && (
          <ul className="mt-4 space-y-2">
            {notes.map((note) => (
              <li key={note.who + note.step} className="rounded-xl bg-[#F8FAFD] p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500"><MessageSquareQuote className="h-3.5 w-3.5" aria-hidden="true" /> {note.who === "Client" ? (office.simulation.chosen ? "Stakeholder feedback" : "Client feedback") : "From your manager"} · {note.fromName} · {note.step} · {note.score}/100</p>
                <p className="mt-1 line-clamp-4 text-sm leading-6 text-slate-700">{note.reply}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Resources peek */}
      {office.resources.length > 0 && (
        <section className={card}>
          <h2 className={h2}><BookOpen className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> Watch and read</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-3">
            {office.resources.map((resource) => (
              <li key={resource.slug}>
                <Link href={`/internship/dashboard/resources/${resource.slug}`} className="block rounded-xl bg-[#F8FAFD] px-3 py-2.5">
                  <span className="line-clamp-2 text-sm font-semibold text-[#1C1D52]">{resource.title}</span>
                  <span className="text-[11px] text-slate-500">{resource.progress}% done</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link href="/internship/dashboard/resources" className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#2f7d52]">Open the Resource Library <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
        </section>
      )}

      {/* The office itself */}
      <section className={card}>
        <h2 className={h2}><Users className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> Who&apos;s who</h2>
        <p className="mt-1 text-xs text-slate-500">How {company.name}&apos;s {you.department} team is organised, and where you fit.</p>
        <div className="mt-4 flex flex-col items-center gap-2 text-center">
          {org.ceo && <OrgCard name={org.ceo.name} role={org.ceo.role} />}
          {org.ceo && org.head && <span className="h-4 w-px bg-slate-300" aria-hidden="true" />}
          {org.head && <OrgCard name={org.head.name} role={`${org.head.role} · your manager`} strong />}
          <span className="h-4 w-px bg-slate-300" aria-hidden="true" />
          <div className="flex flex-wrap justify-center gap-2">
            {org.team.map((person) => <OrgCard key={person.name} name={person.name} role={person.role} />)}
            <OrgCard name={you.name} role={`${you.role} · you`} you />
          </div>
        </div>
        {(org.support.length > 0 || org.client) && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {org.support.map((person) => (
              <p key={person.name} className="rounded-xl bg-[#F8FAFD] px-3 py-2 text-xs text-slate-600"><span className="font-semibold text-[#1C1D52]">{person.name}</span> · {person.role}</p>
            ))}
            {org.client && (
              <p className="rounded-xl bg-[#F8FAFD] px-3 py-2 text-xs text-slate-600">{office.simulation.chosen ? "You're doing the work for" : "Client"}: <span className="font-semibold text-[#1C1D52]">{org.client.name}</span>, {org.client.role.includes(org.client.company) ? org.client.role : `${org.client.role} at ${org.client.company}`}</p>
            )}
          </div>
        )}
      </section>

      <section className={card}>
        <h2 className={h2}><Building2 className="h-5 w-5 text-[#2f7d52]" aria-hidden="true" /> About {company.name}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">{company.about}</p>
        <p className="mt-2 text-sm leading-6 text-slate-600"><span className="font-semibold text-[#1C1D52]">How we work: </span>{company.workStyle}</p>
        <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Departments</h3>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {company.departments.map((department) => {
            const mine = department.toLowerCase() === you.department.toLowerCase() || department.toLowerCase() === you.team.toLowerCase();
            return <li key={department} className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${mine ? "bg-[#5FBB46] text-white" : "bg-slate-100 text-slate-600"}`}>{department}{mine ? " · you" : ""}</li>;
          })}
        </ul>
        <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">What we value</h3>
        <ul className="mt-2 space-y-1 text-sm text-slate-700">
          {company.values.map((value) => <li key={value} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2f7d52]" aria-hidden="true" />{value}</li>)}
        </ul>
        {company.products.length > 0 && (
          <>
            <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Products</h3>
            <p className="mt-1 text-sm text-slate-700">{company.products.join(" · ")}</p>
          </>
        )}
      </section>
    </div>
  );
}

function OrgCard({ name, role, strong, you }: { name: string; role: string; strong?: boolean; you?: boolean }) {
  return (
    <div className={`flex min-w-[9.5rem] items-center gap-2 rounded-xl border px-3 py-2 text-left ${you ? "border-[#5FBB46] bg-[#F3FAF0]" : strong ? "border-[#1C1D52]/20 bg-white" : "border-slate-200 bg-white"}`}>
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${you ? "bg-[#5FBB46] text-white" : "bg-[#1C1D52]/10 text-[#1C1D52]"}`}>{initials(name)}</span>
      <span className="min-w-0">
        <span className="block truncate text-xs font-bold text-[#1C1D52]">{name}</span>
        <span className="block truncate text-[10px] text-slate-500">{role}</span>
      </span>
    </div>
  );
}
