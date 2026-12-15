import { getPrisma } from "@/lib/prisma";
import { getInternshipAccessStatus } from "@/lib/internship-access";
import { officeLifeProgress, type OfficeLifeProgress } from "@/lib/office-life/server";
import { learnerTasks, simulationSummary } from "@/lib/simulation/server";
import type { InternshipTaskItem } from "@/lib/internship-data";

// Sabi, the intern's guide: the one thing to do right now, worked out from
// where they are in their internship. Shown in the banner on every
// internship page (components/guide/GuideBanner) and at the top of My
// Office. Cohort interns get dates and deadlines; self-paced interns get
// "whenever you're ready".

export type GuideAction = { label: string; href: string };

export type Guide = {
  /** Stable id for the step, e.g. "interview" or "task:<id>". */
  key: string;
  headline: string;
  message: string;
  action: GuideAction | null;
  /** Other useful places for this step (resources, Practice Lab, mail). */
  also: GuideAction[];
  mode: "cohort" | "self-paced" | "waiting" | null;
};

export const OFFICE = "/internship/dashboard/office";
const TASKS = "/internship/dashboard/tasks";
const LAB = "/internship/dashboard/lab";
const RESOURCES = "/internship/dashboard/resources";

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })
    : "";

const list = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

const firstName = (name: string) => name.split(/\s+/)[0] ?? name;

export async function guideFor(userId: string, preview: boolean): Promise<Guide> {
  const access = await getInternshipAccessStatus(userId);
  if (!access.hasApplication)
    return { key: "onboarding", headline: "Let's get you started", message: "Pick your track and tell us a little about you. It takes about five minutes.", action: { label: "Start onboarding", href: "/internship/onboarding" }, also: [], mode: null };
  if (!access.acceptanceFeePaid)
    return { key: "payment", headline: "One step to your office", message: "Pay your acceptance fee and your office opens straight away: your company, your team and your first workday.", action: { label: "Pay acceptance fee", href: "/internship/payment" }, also: [], mode: null };
  if (access.needsLearningModeChoice)
    return { key: "learning-mode", headline: "How do you want to learn?", message: "Join a cohort with fixed dates and classmates, or go at your own pace. You can switch to a cohort later.", action: { label: "Choose how I learn", href: "/internship/dashboard/choose" }, also: [], mode: null };

  const [simulation, office] = await Promise.all([
    simulationSummary(userId).catch(() => ({ enabled: false, needsChoice: false, unread: 0 })),
    officeLifeProgress(userId, preview).catch(() => null),
  ]);

  if (simulation.enabled && simulation.needsChoice)
    return { key: "choose-company", headline: "Choose your company", message: "Pick the company you'd like to work for. Your interview there is the first thing you'll do in your office.", action: { label: "Choose my company", href: OFFICE }, also: [], mode: null };

  if (!office)
    return { key: "office", headline: "Welcome to your office", message: "Everything you do here starts in My Office. Have a look around.", action: { label: "Go to My Office", href: OFFICE }, also: [], mode: null };

  const mode: Guide["mode"] = office.selfPaced ? "self-paced" : office.hasCohort ? "cohort" : "waiting";
  const mail: GuideAction[] = simulation.unread > 0 ? [{ label: `${simulation.unread} new mail${simulation.unread === 1 ? "" : "s"}`, href: `${OFFICE}?tab=mail` }] : [];

  if (mode === "waiting")
    return { key: "waiting", headline: "Your cohort is on its way", message: "We're placing you in the next cohort for your track. Until it starts, look around your office and get a head start in the Resource Library.", action: { label: "Visit My Office", href: OFFICE }, also: [{ label: "Resource Library", href: RESOURCES }], mode };

  const fromOffice = officeStep(office, mode);
  if (fromOffice) return { ...fromOffice, also: [...fromOffice.also, ...mail], mode };

  const tasks = await learnerTasks(userId, preview).catch(() => [] as InternshipTaskItem[]);
  const fromTasks = taskStep(tasks, office, mode);
  if (fromTasks) return { ...fromTasks, also: [...fromTasks.also, ...mail], mode };

  if (mail.length)
    return { key: "mail", headline: "You've got mail", message: `There ${simulation.unread === 1 ? "is a new message" : `are ${simulation.unread} new messages`} waiting in your office mail.`, action: { label: "Read my mail", href: `${OFFICE}?tab=mail` }, also: [], mode };

  if (office.allDone) {
    const application = await getPrisma().internshipApplication.findFirst({
      where: { studentId: userId, status: { not: "REMOVED" }, payment: { is: { status: "PAID" } } },
      orderBy: { createdAt: "desc" },
      select: { id: true, simulation: { select: { status: true } } },
    });
    const certificate = application
      ? await getPrisma().internshipCertificate.findFirst({ where: { applicationId: application.id, revokedAt: null }, select: { id: true } })
      : null;
    if (certificate)
      return { key: "level-done", headline: "Level complete!", message: "You've finished this level. Collect your certificate, then move up when you're ready.", action: { label: "See my certificate", href: "/internship/dashboard/certificate" }, also: [{ label: "Next level", href: "/internship/dashboard/next-level" }], mode };
    return { key: "all-done", headline: "Great work this level", message: "Every workday is done. Your final reviews are on the way: keep an eye on your Tasks and grades.", action: { label: "See my grades", href: "/internship/dashboard/grades" }, also: [], mode };
  }

  if (office.upcoming)
    return {
      key: `wait:${office.upcoming.day}`,
      headline: "You're all caught up",
      message:
        mode === "cohort" && office.upcoming.opensAt
          ? `Workday ${office.upcoming.day}, "${office.upcoming.title}", opens ${when(office.upcoming.opensAt)}. Until then, sharpen up in the Resource Library.`
          : `Workday ${office.upcoming.day}, "${office.upcoming.title}", opens when you finish this week's tasks. Go at your own pace.`,
      action: { label: "Resource Library", href: RESOURCES },
      also: [{ label: "Practice Lab", href: LAB }],
      mode,
    };

  return { key: "office", headline: "Welcome back", message: "Check in with your office to see what's happening today.", action: { label: "Go to My Office", href: OFFICE }, also: [], mode };
}

/** The next thing to do in today's workday, if one is open. */
function officeStep(office: OfficeLifeProgress, mode: Guide["mode"]): Omit<Guide, "mode"> | null {
  const current = office.current;
  if (!current) return null;
  const href = `${OFFICE}?day=${current.day}`;
  const due = mode === "cohort" && current.dueAt ? ` Due ${when(current.dueAt)}.` : "";
  const step = current.step;
  const company = office.company.name;
  const manager = office.people.find((person) => person.id === "manager");

  const soon = current.interviewPending && !step.interview ? " Your interview is coming up today, right after this." : "";

  if (!current.clockedIn) {
    if (current.interviewPending)
      return { key: "interview", headline: `Your interview at ${company}`, message: `First things first: your interview with ${company}. Clock in at your office and work through the day: the interview comes up early. Be yourself and use examples.${due}`, action: { label: "Go to my interview", href }, also: [], };
    return { key: `clock-in:${current.day}`, headline: `Workday ${current.day} is open`, message: `"${current.title}". Clock in at your office to start the day.${due}`, action: { label: "Clock in", href }, also: [] };
  }

  switch (step.kind) {
    case "meeting":
      if (step.interview)
        return { key: "interview", headline: "Time for your interview", message: `${list(step.with.map(firstName))} ${step.with.length === 1 ? "is" : "are"} ready for you. Answer in your own words and give examples. You've got this.${due}`, action: { label: "Join my interview", href }, also: [] };
      return {
        key: `meeting:${step.id}`,
        headline: step.with.includes(manager?.name ?? "") ? `${firstName(manager?.name ?? "Your manager")} wants to meet you` : "You have a meeting",
        message: `"${step.title}" with ${list(step.with.map(firstName))}. Join from your office.${due}`,
        action: { label: "Join the meeting", href },
        also: [],
      };
    case "inbox":
      return { key: `mail:${step.id}`, headline: `New mail from ${firstName(step.with[0] ?? "the office")}`, message: `${step.title}. Open it in your office to see what's next.${soon}${due}`, action: { label: "Read it", href }, also: [] };
    case "email":
      return { key: `reply:${step.id}`, headline: "A reply is waiting on you", message: `${step.title}. Write it from your office mail.${soon}${due}`, action: { label: "Write the email", href }, also: [] };
    case "work":
      return {
        key: `work:${step.id}`,
        headline: "Time to do the work",
        message: `${step.title}. Do it at your desk in the Practice Lab, then report back in your office.${due}`,
        action: { label: "Open my desk", href: step.labScenarioId ? `${LAB}/${step.labScenarioId}` : LAB },
        also: [{ label: "Back to my office", href }, { label: "Resource Library", href: RESOURCES }],
      };
    case "report":
      return { key: `report:${step.id}`, headline: "Wrap up your day", message: `${step.title}: tell your manager what you did, what's blocking you, and what's next.${due}`, action: { label: "Write my report", href }, also: [] };
    default:
      return null;
  }
}

/** Tasks to do or fix, once today's workday is done. */
function taskStep(tasks: InternshipTaskItem[], office: OfficeLifeProgress, mode: Guide["mode"]): Omit<Guide, "mode"> | null {
  const revise = tasks.find((task) => task.status === "Changes requested");
  if (revise)
    return { key: `revise:${revise.id}`, headline: "Your manager sent changes", message: `"${revise.title}" needs a few fixes. Read the feedback in Tasks, make the changes and resubmit.`, action: { label: "See the feedback", href: TASKS }, also: [{ label: "Resource Library", href: RESOURCES }] };
  const todo = tasks.find((task) => task.status === "Not submitted" && task.canSubmit && !task.officeLife && !task.officeLifeDay);
  if (!todo) return null;
  const due = mode === "cohort" && todo.dueDateLabel ? ` It's due ${todo.dueDateLabel}.` : " Take it at your own pace.";
  const manager = office.people.find((person) => person.id === "manager");
  return {
    key: `task:${todo.id}`,
    headline: "You have a task",
    message: `${firstName(manager?.name ?? "Your manager")} has given you "${todo.title}". Read the brief in Tasks, watch the tutorials in the Resource Library, then do the work at your desk.${due}`,
    action: { label: "Read the task", href: TASKS },
    also: [{ label: "Resource Library", href: RESOURCES }, { label: "Practice Lab", href: todo.labScenarioId ? `${LAB}/${todo.labScenarioId}` : LAB }],
  };
}

