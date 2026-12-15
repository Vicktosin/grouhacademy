import { roleForTrack } from "@/lib/office-life/content";
import { officeLifeProgress, type OfficeLifeProgress } from "@/lib/office-life/server";
import { listRecommendedForIntern } from "@/lib/intern-resources";
import type { InternshipTaskItem } from "@/lib/internship-data";
import { displayNameFor, isHired, learnerTasks, loadSimulation, parsePersonas, readinessFor } from "@/lib/simulation/server";
import { companyLogoUrl } from "@/lib/simulation/logos";

// My Office: everything about the intern's office in one read. The company
// (their Company Simulation company, or Office Life's own agency), their
// place in it, the people and how the office is organised, this week's
// schedule, a peek at their tasks and resources, and how they're doing:
// readiness, what their manager thinks and what the client said.

type Person = { id: string; name: string; role: string; email?: string };

const DEFAULT_DEPARTMENTS = ["Marketing", "Social Media", "Content", "Automation", "Web Development", "Client Support", "Security"];
const DEFAULT_VALUES = ["Clear, written communication", "Ask early, not late", "Own your work end to end", "Clients first"];

function bossView(manager: string, average: number | null, plan: boolean) {
  const first = manager.split(/\s+/)[0] ?? manager;
  const note =
    average === null
      ? `${first} is looking forward to your first piece of work.`
      : average >= 80
        ? `${first} thinks you're doing excellent work and is ready to give you more responsibility.`
        : average >= 65
          ? `${first} is pleased with your progress. Keep your updates specific and on time.`
          : average >= 50
            ? `${first} sees potential, but wants more detail and care in your work. Read the feedback on your last piece of work.`
            : `${first} is a little concerned. Ask for help early, and use the feedback to lift your next piece of work.`;
  return plan ? `${note} You're also working through a short development plan from your interview.` : note;
}

function scheduleFor(progress: OfficeLifeProgress, tasks: InternshipTaskItem[]) {
  const days = progress.days
    .filter((day) => !day.completed && (day.open || day.opensAt))
    .slice(0, 2)
    .map((day) => ({
      kind: "workday" as const,
      title: `Workday ${day.day}: ${day.title}`,
      detail: day.open
        ? progress.selfPaced || !day.dueAt
          ? "Open now"
          : `Open now · due ${new Date(day.dueAt).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" })}`
        : day.opensAt
          ? `Opens ${new Date(day.opensAt).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" })}`
          : "Opens when you finish this week's tasks",
      meetings: day.meetings,
    }));
  const due = tasks
    .filter((task) => task.status === "Not submitted" || task.status === "Changes requested")
    .slice(0, 4)
    .map((task) => ({
      kind: "task" as const,
      title: task.title,
      detail: task.status === "Changes requested" ? "Changes requested" : progress.selfPaced ? "Open: at your pace" : task.dueDateLabel ? `Due ${task.dueDateLabel}` : "Open",
      meetings: [] as { title: string; done: boolean }[],
    }));
  return [...days, ...due];
}

export async function officeFor(userId: string, preview: boolean) {
  const [progress, state, names] = await Promise.all([
    officeLifeProgress(userId, preview),
    loadSimulation(userId).catch(() => null),
    displayNameFor(userId),
  ]);
  if (!progress) return { enrolled: false as const };
  const [allTasks, recommended] = await Promise.all([
    learnerTasks(userId, preview).catch(() => [] as InternshipTaskItem[]),
    listRecommendedForIntern(userId).catch(() => null),
  ]);

  // Tasks done as a workday are the workday itself: listed once, as the workday.
  const tasks = allTasks.filter((task) => !task.officeLife && !task.officeLifeDay);
  const sim = state?.simulation ?? null;
  const company = state?.company ?? null;
  const hired = isHired(sim?.status);
  const readiness = state && hired ? await readinessFor(state).catch(() => null) : null;
  const personas = parsePersonas(sim?.personas);

  const cast = new Map(progress.people.map((person) => [person.id, person]));
  const manager = cast.get("manager");
  const scored = progress.feedback.filter((item) => item.kind !== "inbox");
  const average = scored.length ? Math.round(scored.reduce((sum, item) => sum + item.score, 0) / scored.length) : null;

  const people: Person[] = [
    ...(["ceo", "manager", "supporter", "challenger"] as const).flatMap((id) => {
      const person = cast.get(id);
      return person ? [{ id, name: person.name, role: person.role, email: person.email }] : [];
    }),
    ...(personas ? [{ id: "hr", ...personas.hr }, { id: "it", ...personas.it }] : []),
  ];
  const client = cast.get("client");

  const passed = tasks.filter((task) => task.status === "Passed").length;
  const counted = tasks.filter((task) => task.status !== "Not included").length;

  return {
    enrolled: true as const,
    company: {
      name: progress.company.name,
      slug: company?.slug ?? null,
      logo: company ? companyLogoUrl(company.slug) : null,
      accentColor: company?.accentColor ?? "#1C1D52",
      sector: company?.sector ?? "Digital agency",
      about: company?.profile.description ?? `${progress.company.name} is ${progress.company.about}.`,
      workStyle: company?.profile.workStyle ?? "Small teams own their work end to end, write things down and keep clients updated.",
      values: company?.profile.values.slice(0, 5) ?? DEFAULT_VALUES,
      products: company?.profile.products.slice(0, 6) ?? [],
      departments: company?.profile.teams.length ? company.profile.teams : DEFAULT_DEPARTMENTS,
    },
    you: {
      name: names.full,
      first: names.first,
      role: state?.role?.title ?? roleForTrack(progress.track, progress.level),
      team: state?.role?.team ?? progress.department,
      department: progress.department,
      track: progress.track,
      level: progress.level,
      staffId: sim?.staffId ?? null,
      simEmail: sim?.simEmail ?? null,
      hiredAt: sim?.hiredAt?.toISOString() ?? null,
    },
    simulation: state
      ? { enabled: true, status: sim?.status ?? null, chosen: Boolean(sim), hired, interviewScore: sim?.interviewScore ?? null }
      : { enabled: false, status: null, chosen: false, hired: false, interviewScore: null },
    mode: progress.selfPaced ? ("self-paced" as const) : progress.hasCohort ? ("cohort" as const) : ("waiting" as const),
    current: progress.current,
    interviewDone: progress.interviewDone,
    org: {
      ceo: cast.get("ceo") ?? null,
      head: manager ?? null,
      team: (["supporter", "challenger"] as const).flatMap((id) => (cast.get(id) ? [cast.get(id)!] : [])),
      support: personas ? [personas.hr, personas.it] : [],
      client: client ? { name: client.name, role: client.role, company: progress.clientCompany } : null,
    },
    people,
    project: { name: progress.project, client: progress.clientCompany, tool: progress.labTool },
    schedule: scheduleFor(progress, tasks),
    tasks: {
      passed,
      total: counted,
      next: tasks
        .filter((task) => task.status === "Not submitted" || task.status === "Changes requested" || task.status === "Under review" || task.status === "Submitted")
        .slice(0, 3)
        .map((task) => ({ id: task.id, title: task.title, status: task.status, tone: task.tone, due: task.dueDateLabel })),
    },
    resources: (recommended?.resources ?? []).slice(0, 3).map((resource) => ({ slug: resource.slug, title: resource.title, progress: resource.progressPercent })),
    performance: {
      readiness: readiness?.overall ?? average,
      workdayAverage: average,
      bossView: bossView(manager?.name ?? "Your manager", average, sim?.status === "HIRED_WITH_PLAN"),
      manager: manager?.name ?? null,
      clientFeedback: progress.feedback.filter((item) => item.from === "client").slice(0, 3).map((item) => ({ step: item.step, fromName: item.fromName, reply: item.reply, score: item.score })),
      managerNotes: progress.feedback.filter((item) => item.from === "manager").slice(0, 2).map((item) => ({ step: item.step, fromName: item.fromName, reply: item.reply, score: item.score })),
    },
  };
}

export type OfficeData = Awaited<ReturnType<typeof officeFor>>;
