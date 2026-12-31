import { getPrisma } from "@/lib/prisma";
import { workspaceAccess } from "@/lib/internship-trial";
import { officeLifeProgress } from "@/lib/office-life/server";
import { simulationEnabledFor } from "@/lib/simulation/flag";
import type { Notice } from "@/components/office/NoticeCard";

// What's waiting for the intern in their office right now, as pop-ups for
// the office-wide notifier (components/office/OfficeNotifier): the workday
// step that needs them (a new email, a meeting, an email to write, a report)
// and unread company mail. Ids are stable, so the browser shows each one
// once; the desk uses the same ids for its own pop-ups.

export type OfficeNotice = Notice & { href: string };

const OFFICE = "/internship/dashboard/office";
const LAB = "/internship/dashboard/lab";

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const names = (list: string[]) => (list.length <= 1 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

export async function officeNotices(userId: string, preview: boolean): Promise<OfficeNotice[]> {
  const notices: OfficeNotice[] = [];

  const office = await officeLifeProgress(userId, preview).catch(() => null);
  const current = office?.current;
  if (office && current) {
    const href = `${OFFICE}?day=${current.day}`;
    const step = current.step;
    const who = step.with;
    if (!current.clockedIn)
      notices.push({
        id: `ol:${current.day}:open`,
        kind: "workday",
        from: null,
        title: current.interviewPending ? `Your interview at ${office.company.name} is ready` : `Workday ${current.day} is open`,
        body: current.interviewPending ? "Clock in to start the day: the interview comes up early." : `"${current.title}": clock in to start.`,
        action: "Clock in",
        href,
      });
    else if (step.kind === "inbox")
      notices.push({ id: `ol:${current.day}:${step.id}`, kind: "mail", from: who[0] ? initials(who[0]) : null, title: `New email from ${firstName(who[0] ?? "your team")}`, body: step.subject ?? step.title, action: "Open it", href });
    else if (step.kind === "meeting")
      notices.push({
        id: `ol:${current.day}:${step.id}`,
        kind: "meeting",
        from: who[0] ? initials(who[0]) : null,
        title: step.interview ? "Your interview is starting" : `${names(who.map(firstName))} ${who.length === 1 ? "is" : "are"} waiting in a meeting`,
        body: step.title,
        action: "Join now",
        href,
      });
    else if (step.kind === "email")
      notices.push({ id: `ol:${current.day}:${step.id}`, kind: "email", from: who[0] ? initials(who[0]) : null, title: `${names(who.map(firstName))} ${who.length === 1 ? "needs" : "need"} an email from you`, body: step.title, action: "Write it", href });
    else if (step.kind === "report")
      notices.push({ id: `ol:${current.day}:${step.id}`, kind: "report", from: null, title: "Time to send your report", body: step.title, action: "Write it", href });
    else
      notices.push({ id: `ol:${current.day}:${step.id}`, kind: "work", from: null, title: "New task for you", body: step.title, action: "See the task", href: step.labScenarioId ? `${LAB}/${step.labScenarioId}` : href });
  }

  if (await simulationEnabledFor(userId)) {
    const application = await getPrisma().internshipApplication.findFirst({
      where: { studentId: userId, status: { not: "REMOVED" }, AND: [workspaceAccess()] },
      orderBy: { createdAt: "desc" },
      select: { simulation: { select: { id: true } } },
    });
    const simulationId = application?.simulation?.id;
    if (simulationId) {
      const unread = await getPrisma().simMessage.findMany({
        where: { simulationId, direction: "IN", readAt: null },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { id: true, fromName: true, fromRole: true, subject: true },
      });
      for (const message of unread)
        notices.push({
          id: `mail:${message.id}`,
          kind: "mail",
          from: initials(message.fromName),
          title: `New email from ${firstName(message.fromName)} (${message.fromRole})`,
          body: message.subject,
          action: "Read it",
          href: `${OFFICE}?tab=mail&open=${message.id}`,
        });
    }
  }
  return notices;
}
