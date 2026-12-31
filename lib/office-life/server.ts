import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { workspaceAccess } from "@/lib/internship-trial";
import { gradeStep, type Feedback, type Submission } from "@/lib/office-life/grade";
import { castFromOfficeLifeContent, defaultOfficeLifeContent, interviewScript, parseOfficeLifeContent, personalizeOfficeLifeContent, roleForTrack, type OfficeLifeContent } from "@/lib/office-life/content";
import { scheduleToDate } from "@/lib/task-schedule";
import { awardOfficeLifeAchievement, awardOfficeLifeClockIn, awardOfficeLifeStep } from "@/lib/achievements";
import { openWeekFor } from "@/lib/task-generation";
import { submitOfficeLifeTasks } from "@/lib/office-life/tasks";
import { rethemeOfficeLife } from "@/lib/simulation/office-life";
import { simulationEnabledFor } from "@/lib/simulation/flag";
import {
  castFor,
  workdaysFor,
  WORKDAYS,
  type Cast,
  type PersonId,
  type Step,
  type Workday,
} from "@/lib/office-life/story";

// Office Life on the server: who the intern is (track, cohort, first name),
// which workdays are open, and doing each step in order. One row per
// workday holds everything (OfficeLifeDay.state), as short text.

type StepResult = { at: string; submission?: Submission; feedback?: Feedback };
export type DayState = { clockedInAt?: string; steps: Record<string, StepResult>; workday?: Workday; cast?: Cast };

const LIMITS = { subject: 200, body: 4000, turn: 2000, field: 2000, summary: 3000, link: 500 };
const clip = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** The intern's track, cohort start and first name, from their newest application. */
async function internContext(userId: string) {
  const prisma = getPrisma();
  const [application, user] = await Promise.all([
    prisma.internshipApplication.findFirst({
      where: {
        studentId: userId,
        status: { not: "REMOVED" },
        AND: [workspaceAccess()],
      },
      orderBy: [{ level: { rank: "desc" } }, { createdAt: "desc" }],
      select: { id: true, selfPacedStartDate: true, programId: true, levelId: true, level: { select: { name: true, rank: true } }, program: { select: { name: true } }, cohort: { select: { id: true, name: true, startDate: true, endDate: true } } },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, profile: { select: { firstName: true } } },
    }),
  ]);
  if (!application) return null;
  const you = user?.profile?.firstName?.trim() || user?.name?.trim().split(/\s+/)[0] || "there";
  return {
    userId,
    applicationId: application.id,
    programId: application.programId,
    levelId: application.levelId,
    level: application.level,
    track: application.program.name,
    cohort: application.cohort,
    selfPaced: !application.cohort && Boolean(application.selfPacedStartDate),
    // Self-paced: workday N opens with week N of their tasks.
    openWeek: !application.cohort && application.selfPacedStartDate ? await openWeekFor(application.id, userId) : 0,
    you,
  };
}

type Context = NonNullable<Awaited<ReturnType<typeof internContext>>>;

function windowFor(context: Context, workday: Workday) {
  if (!context.cohort) return null;
  return {
    opensAt: scheduleToDate(context.cohort.startDate, { week: workday.opensWeek ?? workday.day, day: workday.opensDay ?? 1, time: workday.opensTime ?? "09:00" }),
    dueAt: scheduleToDate(context.cohort.startDate, { week: workday.dueWeek ?? workday.day, day: workday.dueDay ?? 7, time: workday.dueTime ?? "23:59" }),
  };
}

/** Open from its week until the intern leaves the level (or always, for an admin's preview). */
function availability(context: Context, workday: Workday, preview: boolean, now = new Date()) {
  const window = windowFor(context, workday);
  return {
    window,
    open: preview || workday.day <= context.openWeek || Boolean(window && now >= window.opensAt),
  };
}

const parseState = (value: unknown): DayState => {
  const state = (value && typeof value === "object" ? value : {}) as Partial<DayState>;
  return { clockedInAt: state.clockedInAt, steps: state.steps ?? {}, workday: state.workday, cast: state.cast };
};

/** Active Company Simulation days use current company copy; completed days remain a record of what the intern did. */
export function currentWorkdayForContent(content: OfficeLifeContent, workday: Workday, snapshot: Workday | null | undefined, completedAt?: Date | null) {
  const companySimulation = content.company.domain.endsWith(".sim.sabirole.com");
  return companySimulation && !completedAt ? workday : { ...workday, ...(snapshot ?? {}) };
}

async function contentFor(programId: string, levelId: string, track: string, levelName: string, intern: string, applicationId?: string, context?: Context): Promise<OfficeLifeContent> {
  const saved = await getPrisma().officeLifeContent.findUnique({ where: { programId_levelId: { programId, levelId } }, select: { content: true } });
  // Office Life content stored before the curriculum/company alignment contains
  // stale fictional-client scripts. Current tracks should always use the live
  // curriculum plan; retain saved plans only for tracks without curriculum data.
  const content = defaultOfficeLifeContent(track, levelName);
  const legacyContent = parseOfficeLifeContent(saved?.content);
  const sourceContent = content.workdays.some((day) => day.steps.some((step) => step.id.includes("-curriculum-")))
    ? content
    : legacyContent ?? content;
  const companyContent = await atSimulationCompany(sourceContent, applicationId, track, levelName);
  return personalizeOfficeLifeContent(context ? await alignAssignedLearning(companyContent, context) : companyContent, intern);
}

const resourceWords = (value: string) => new Set(value.toLowerCase().match(/[a-z0-9+#.-]{3,}/g) ?? []);

/** Ground each Office Life week in the actual tasks and media assigned to this learner. */
async function alignAssignedLearning(content: OfficeLifeContent, context: Context): Promise<OfficeLifeContent> {
  const prisma = getPrisma();
  const assignments = await prisma.internshipTask.findMany({
    where: {
      opensWeek: { in: content.workdays.map((day) => day.day) },
      OR: [
        { applicationId: context.applicationId },
        ...(context.cohort ? [{ cohortId: context.cohort.id }] : []),
      ],
    },
    orderBy: [{ opensWeek: "asc" }, { opensDay: "asc" }, { title: "asc" }],
    select: {
      title: true, description: true, opensWeek: true, officeLifeDay: true, labScenarioId: true,
      labScenario: { select: { id: true, title: true, brief: true, checks: true } },
    },
  });
  const resources = await prisma.internResource.findMany({
    where: { status: "PUBLISHED", level: { rank: { lte: context.level.rank } }, tracks: { some: { programId: context.programId } } },
    select: {
      slug: true, title: true,
      modules: { orderBy: { order: "asc" }, select: { id: true, title: true, videoUrl: true, lessons: { orderBy: { order: "asc" }, select: { id: true, title: true, videoUrl: true } } } },
    },
  });

  return {
    ...content,
    workdays: content.workdays.map((workday) => {
      const week = assignments.filter((task) => task.opensWeek === workday.day);
      const core = week.find((task) => !task.labScenarioId && task.officeLifeDay == null) ?? week.find((task) => task.officeLifeDay == null);
      const labTask = week.find((task) => task.labScenario);
      const scenario = labTask?.labScenario;
      const assignmentTitle = core?.title;
      const assignmentDescription = core?.description?.trim();
      const searchWords = resourceWords(`${workday.title} ${assignmentTitle ?? ""} ${assignmentDescription ?? ""} ${scenario?.title ?? ""} ${scenario?.brief ?? ""}`);
      const videoCandidates = resources.flatMap((resource) => resource.modules.flatMap((module) => [
        ...(module.videoUrl ? [{ resource, module, lesson: null as (typeof module.lessons)[number] | null, title: module.title }] : []),
        ...module.lessons.filter((lesson) => lesson.videoUrl).map((lesson) => ({ resource, module, lesson, title: lesson.title })),
      ]));
      const ranked = videoCandidates.map((candidate) => {
        const words = resourceWords(`${candidate.resource.title} ${candidate.module.title} ${candidate.title}`);
        return { ...candidate, score: [...searchWords].filter((word) => words.has(word)).length };
      }).sort((a, b) => b.score - a.score);
      const video = ranked[0]?.score ? ranked[0] : null;
      const resourceHref = video
        ? `/internship/dashboard/resources/${encodeURIComponent(video.resource.slug)}?moduleId=${encodeURIComponent(video.module.id)}${video.lesson ? `&lessonId=${encodeURIComponent(video.lesson.id)}` : ""}`
        : null;
      const resourceTitle = video ? `${video.resource.title}: ${video.title}` : null;
      const labText = scenario ? `${scenario.title}: ${scenario.brief}` : "No Practice Lab exercise is assigned for this week.";
      const taskText = assignmentTitle
        ? `${assignmentTitle}${assignmentDescription ? ` — ${assignmentDescription}` : ""}`
        : null;

      return {
        ...workday,
        summary: taskText ? `This week's assigned task: ${taskText}${scenario ? ` Practice it in ${scenario.title}.` : ""}${resourceTitle ? ` Supporting video: ${resourceTitle}.` : ""}` : workday.summary,
        steps: workday.steps.map((step) => {
          if (!taskText) return step;
          if (step.id.endsWith("-curriculum-brief") && step.kind === "inbox") return {
            ...step,
            body: `Hi {{intern}},\n\nYour assigned task for Week ${workday.day} is “${taskText}”. Follow these instructions as written and submit the work on your Tasks page.\n\n${scenario ? `Practise the same skill in the Practice Lab exercise “${labText}”.` : "Use the task instructions and the supporting learning materials for practice."}${resourceTitle ? `\n\nSupporting video: ${resourceTitle}.` : ""}\n\nBring questions to our check-in.\n\n${content.cast.manager.name}`,
            resourceHref,
            resourceTitle,
          };
          if (step.id.endsWith("-curriculum-kickoff") && step.kind === "meeting") return {
            ...step,
            agenda: `Confirm the assigned task “${assignmentTitle}”, its instructions, and how to practise and report the same deliverable.`,
            lines: step.lines.map((line) => "speaker" in line && line.speaker === "manager"
              ? { ...line, text: `Your assigned task is “${taskText}”. Follow those instructions and submit that deliverable on your Tasks page. ${scenario ? `Practise the same skill in the “${scenario.title}” Practice Lab exercise.` : "Use the supporting materials listed for the task."} ${resourceTitle ? `Watch “${resourceTitle}” in the Resource Library.` : "Bring any questions about the instructions to me."}` }
              : "speaker" in line && line.speaker === "supporter"
                ? { ...line, text: scenario ? `The Practice Lab exercise is “${scenario.title}”. ${scenario.brief}` : "Use the task's supporting materials to practise, then bring one specific question." }
                : line),
            rubric: `Restates the assigned task “${assignmentTitle}”, follows its instructions, and reports evidence from the same deliverable.`,
            resourceHref,
            resourceTitle,
          };
          if (step.id.endsWith("-curriculum-practice") && step.kind === "work") return {
            ...step,
            title: scenario ? `Practice Lab: ${scenario.title}` : `Work on: ${assignmentTitle}`,
            task: scenario ? `Complete the assigned Practice Lab exercise “${scenario.title}”. ${scenario.brief} Then submit “${assignmentTitle}” on your Tasks page using its instructions.` : `Complete “${taskText}” on your Tasks page, following the listed instructions.`,
            rubric: scenario ? `Complete the assigned “${scenario.title}” exercise, then connect that practice to “${assignmentTitle}”.` : `Submit evidence for the assigned task “${assignmentTitle}”.`,
            labScenarioId: scenario?.id ?? null,
            resourceHref,
            resourceTitle,
          };
          if (step.id.endsWith("-curriculum-report") && step.kind === "report") return {
            ...step,
            task: `Report on the assigned task “${taskText}”. State what you completed, point to the evidence submitted on Tasks${scenario ? ` and your “${scenario.title}” Practice Lab result` : ""}, identify any blocker, and name your next step.`,
            fields: ["Assigned task and what I completed", "Evidence or Practice Lab result", "Blocker or question", "Next step"],
            rubric: `The report refers to “${assignmentTitle}” and includes evidence from its corresponding task and practice work.`,
            resourceHref,
            resourceTitle,
          };
          return step;
        }),
      };
    }),
  };
}

/**
 * Company Simulation: once a learner chooses a company, their workdays are
 * at that company. Until they're hired, workday 1 starts with the company's
 * interview (the scripted Office Life interview); passing it hires them
 * (lib/simulation/server hireFromOfficeInterview). Days already clocked
 * into keep their snapshot.
 */
async function atSimulationCompany(content: OfficeLifeContent, applicationId: string | undefined, track: string, levelName: string) {
  if (!applicationId) return content;
  try {
    const simulation = await getPrisma().userSimulation.findUnique({
      where: { applicationId },
      select: { userId: true, status: true, company: { select: { slug: true, name: true, tagline: true } } },
    });
    if (!simulation) return content;
    if (!(await simulationEnabledFor(simulation.userId))) return content;
    const hiring = simulation.status === "CHOSEN" || simulation.status === "APPLIED";
    // Saved Office Life plans predate the ten-company simulation and can
    // contain their old fictional clients. Company Simulation uses the
    // current track/level plan, then grounds it in the selected company's
    // public products and scenarios.
    const currentPlan = defaultOfficeLifeContent(track, levelName);
    return rethemeOfficeLife(hiring ? withInterviewFirst(currentPlan, track, levelName) : currentPlan, simulation.company, levelName, track);
  } catch (error) {
    console.error("Office Life: company simulation unavailable", error);
    return content;
  }
}

/**
 * Workday 1 opens with the interview: the invitation, then the interview
 * with the manager and a senior colleague. Levels whose first workday has an
 * interview already (Beginner: apply, interview, offer) keep their own.
 */
export function withInterviewFirst(content: OfficeLifeContent, track: string, levelName: string): OfficeLifeContent {
  const first = content.workdays.find((workday) => workday.day === 1);
  if (!first || first.steps.some(isInterviewStep)) return content;
  const role = roleForTrack(track, levelName);
  const script = interviewScript(track, levelName, role);
  if (script.kind !== "meeting") return content;
  const interview: Step = {
    ...script,
    id: "w1-company-interview",
    participants: ["manager", "supporter"],
    // The company's own people interview you (the client comes later).
    lines: script.lines.map((line) => ("speaker" in line && line.speaker === "client" ? { ...line, speaker: "supporter" as const } : line)),
  };
  const manager = content.cast.manager.name;
  const invitation: Step = {
    id: "w1-company-invitation",
    kind: "inbox",
    title: "Read your interview invitation",
    from: "manager",
    subject: `Interview invitation: ${role}`,
    body: `Hi {{intern}},\n\nThank you for your interest in the ${role} role at ${content.company.name}. I'd like to invite you to an interview with me and ${content.cast.supporter.name} from the ${content.department} team.\n\nWe'll ask about how you work, how you learn and how you collaborate. Answer in your own words, with examples where you can. There are no trick questions.\n\nJoin the interview in your office when you're ready.\n\n${manager}`,
  };
  return {
    ...content,
    workdays: content.workdays.map((workday) =>
      workday.day === 1 ? { ...workday, title: `Interview day at ${content.company.name}`, summary: `Your interview first, then your first day's work.`, steps: [invitation, interview, ...workday.steps] } : workday,
    ),
  };
}

export const isInterviewStep = (step: Step) => step.kind === "meeting" && step.meetingType === "interview";

/** The cast, for the apps: names, roles, addresses and voices. */
function people(cast: Cast) {
  return (["ceo", "manager", "supporter", "challenger", "client"] as PersonId[]).map((id) => ({
    id,
    name: cast[id].name,
    role: cast[id].role,
    email: cast[id].email,
    voice: cast[id].voice,
  }));
}

/** Every workday: when it opens, whether it's done, on time, and its score. */
export async function officeLifeOverview(userId: string, preview: boolean) {
  const context = await internContext(userId);
  if (!context) return { enrolled: false as const };
  const content = await contentFor(context.programId, context.levelId, context.track, context.level.name, context.you, context.applicationId, context);
  const rows = await getPrisma().officeLifeDay.findMany({
    where: { userId, programId: context.programId, levelId: context.levelId },
    select: { day: true, score: true, completedAt: true, state: true },
  });
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const days = content.workdays.map((defaultWorkday) => {
    const row = byDay.get(defaultWorkday.day);
    const rowState = parseState(row?.state);
    const legacyWorkday = rowState.clockedInAt && !rowState.workday
      ? workdaysFor(context.track, context.you).find((item) => item.day === defaultWorkday.day)
      : null;
    const snapshot = rowState.workday ?? legacyWorkday;
    const workday = currentWorkdayForContent(content, defaultWorkday, snapshot, row?.completedAt);
    const { window, open } = availability(context, workday, preview);
    const state = parseState(row?.state);
    const done = workday.steps.filter((step) => state.steps[step.id]).length;
    return {
      day: workday.day,
      title: workday.title,
      summary: workday.summary,
      opensAt: window?.opensAt.toISOString() ?? null,
      dueAt: window?.dueAt.toISOString() ?? null,
      open,
      upcoming: Boolean(window && new Date() < window.opensAt),
      // Workdays stay open for as long as the intern is on the level.
      closed: false,
      stepsDone: done,
      stepsTotal: workday.steps.length,
      score: row?.score ?? null,
      completedAt: row?.completedAt?.toISOString() ?? null,
      late: Boolean(row?.completedAt && window && row.completedAt > window.dueAt),
    };
  });
  const scored = days.filter((day) => day.score !== null);
  return {
    enrolled: true as const,
    hasCohort: Boolean(context.cohort),
    // Self-paced interns have no cohort but do have workdays.
    selfPaced: context.selfPaced,
    cohort: context.cohort?.name ?? null,
    level: context.level.name,
    you: context.you,
    company: content.company.name,
    department: content.department,
    client: content.clientCompany,
    days,
    readiness: scored.length ? Math.round(scored.reduce((sum, day) => sum + (day.score ?? 0), 0) / scored.length) : null,
  };
}

function view(workday: Workday, state: DayState) {
  let reachedCurrent = false;
  const steps = workday.steps.map((step) => {
    const result = state.steps[step.id];
    const available = !result && !reachedCurrent && Boolean(state.clockedInAt);
    if (!result && !reachedCurrent) reachedCurrent = true;
    return { ...step, done: Boolean(result), available, at: result?.at ?? null, submission: result?.submission ?? null, feedback: result?.feedback ?? null };
  });
  return steps;
}

/** One workday, with every step's content, progress and feedback. */
export async function officeLifeDay(userId: string, day: number, preview: boolean) {
  const context = await internContext(userId);
  if (!context) return { error: "Your office opens once you're admitted to a track.", status: 403 } as const;
  const content = await contentFor(context.programId, context.levelId, context.track, context.level.name, context.you, context.applicationId, context);
  const row = await getPrisma().officeLifeDay.findUnique({
    where: { userId_programId_levelId_day: { userId, programId: context.programId, levelId: context.levelId, day } },
    select: { state: true, score: true, completedAt: true },
  });
  const state = parseState(row?.state);
  const defaultWorkday = content.workdays.find((item) => item.day === day);
  const legacyWorkday = state.clockedInAt && !state.workday
    ? workdaysFor(context.track, context.you).find((item) => item.day === day)
    : null;
  const snapshot = state.workday ?? legacyWorkday;
  const workday = defaultWorkday ? currentWorkdayForContent(content, defaultWorkday, snapshot, row?.completedAt) : snapshot;
  if (!workday) return { error: "That workday doesn't exist.", status: 404 } as const;
  const { window, open } = availability(context, workday, preview);
  if (!open && !row?.completedAt)
    return {
      error: window
        ? `This workday opens on ${window.opensAt.toUTCString()}.`
        : context.openWeek
          ? `This workday opens when you finish Week ${day - 1} on your Tasks page.`
          : "Your office opens once you're placed in a cohort.",
      status: 403,
    } as const;
  const companySimulation = content.company.domain.endsWith(".sim.sabirole.com");
  const cast = companySimulation && !row?.completedAt ? castFromOfficeLifeContent(content) : state.cast ?? (state.clockedInAt ? castFor(context.track) : castFromOfficeLifeContent(content));
  return {
    day: workday.day,
    title: workday.title,
    summary: workday.summary,
    you: context.you,
    level: context.level.name,
    company: { ...cast.company },
    department: cast.department,
    people: people(cast),
    dueAt: window?.dueAt.toISOString() ?? null,
    clockedInAt: state.clockedInAt ?? null,
    score: row?.score ?? null,
    completedAt: row?.completedAt?.toISOString() ?? null,
    steps: view(workday, state),
  };
}

export type OfficeLifeAction =
  | { action: "clock-in" }
  | { action: "read"; stepId: string }
  | { action: "email"; stepId: string; to: string[]; cc: string[]; subject: string; body: string }
  | { action: "meeting"; stepId: string; turns: string[] }
  | { action: "report"; stepId: string; fields: string[] }
  | { action: "work"; stepId: string; summary: string; link: string };

const PEOPLE: PersonId[] = ["ceo", "manager", "supporter", "challenger", "client"];
const asPeople = (value: unknown) =>
  Array.isArray(value) ? [...new Set(value.filter((id): id is PersonId => PEOPLE.includes(id as PersonId)))] : [];

/**
 * Does the next step of a workday. Steps go in order: only the first
 * unfinished one is accepted, and a finished step can't be redone (so
 * each piece of work is marked once).
 */
export async function officeLifeAct(userId: string, day: number, preview: boolean, input: OfficeLifeAction) {
  const context = await internContext(userId);
  if (!context) return { error: "Your office opens once you're admitted to a track.", status: 403 } as const;
  const content = await contentFor(context.programId, context.levelId, context.track, context.level.name, context.you, context.applicationId, context);

  const prisma = getPrisma();
  const key = { userId_programId_levelId_day: { userId, programId: context.programId, levelId: context.levelId, day } };
  const row = await prisma.officeLifeDay.findUnique({ where: key, select: { state: true } });
  const state = parseState(row?.state);
  const defaultWorkday = content.workdays.find((item) => item.day === day);
  if (!defaultWorkday && !state.workday) return { error: "That workday doesn't exist.", status: 404 } as const;
  const legacyWorkday = state.clockedInAt && !state.workday
    ? workdaysFor(context.track, context.you).find((item) => item.day === day)
    : null;
  const snapshot = state.workday ?? legacyWorkday;
  const workday = defaultWorkday ? currentWorkdayForContent(content, defaultWorkday, snapshot) : snapshot;
  if (!workday) return { error: "That workday doesn't exist.", status: 404 } as const;
  if (!availability(context, workday, preview).open) return { error: "This workday isn't open yet.", status: 403 } as const;
  const cast = content.company.domain.endsWith(".sim.sabirole.com") ? castFromOfficeLifeContent(content) : state.cast ?? (state.clockedInAt ? castFor(context.track) : castFromOfficeLifeContent(content));
  const now = new Date().toISOString();
  // What to celebrate once it's saved: a first clock-in or a graded step.
  let clockedIn = false;
  let doneStep: { id: string; kind: string; title: string; score: number | null } | null = null;
  // The company interview, just done: its score decides the hire.
  let interviewScore: number | null = null;

  if (input.action === "clock-in") {
    if (!state.clockedInAt) {
      clockedIn = true;
      state.clockedInAt = now;
      state.workday = defaultWorkday;
      state.cast = castFromOfficeLifeContent(content);
    }
  } else {
    if (!state.clockedInAt) return { error: "Clock in first.", status: 400 } as const;
    const next = workday.steps.find((step) => !state.steps[step.id]);
    if (!next || next.id !== input.stepId) return { error: "Finish the steps in order.", status: 409 } as const;
    const step = next;
    const result = await doStep(context, step, input, cast);
    if ("error" in result) return result;
    state.workday = workday;
    state.cast = cast;
    state.steps[step.id] = { at: now, ...result };
    if (step.kind !== "inbox")
      doneStep = { id: step.id, kind: step.kind, title: step.title, score: state.steps[step.id]?.feedback?.score ?? null };
    if (isInterviewStep(step)) interviewScore = state.steps[step.id]?.feedback?.score ?? 0;
  }

  const graded = workday.steps.filter((step) => step.kind !== "inbox");
  const finished = workday.steps.every((step) => state.steps[step.id]);
  const scores = graded.map((step) => state.steps[step.id]?.feedback?.score).filter((score): score is number => typeof score === "number");
  const score = finished && scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : null;

  await prisma.$transaction(async (tx) => {
    await tx.officeLifeDay.upsert({
      where: key,
      create: {
        userId,
        programId: context.programId,
        levelId: context.levelId,
        day,
        state: state as unknown as Prisma.InputJsonValue,
        score,
        completedAt: finished ? new Date() : null,
      },
      update: {
        state: state as unknown as Prisma.InputJsonValue,
        score,
        ...(finished ? { completedAt: new Date() } : {}),
      },
    });
    if (preview) return;
    const event = {
      userId,
      programId: context.programId,
      levelId: context.levelId,
      day,
      track: context.track,
      level: context.level.name,
    };
    if (clockedIn) await awardOfficeLifeClockIn(tx, event);
    if (doneStep)
      await awardOfficeLifeStep(tx, {
        ...event,
        stepId: doneStep.id,
        stepKind: doneStep.kind,
        stepTitle: doneStep.title,
        score: doneStep.score,
      });
    if (finished) await awardOfficeLifeAchievement(tx, { ...event, score });
  });
  // Company Simulation: the interview hires them at their company (no-op
  // without a chosen company, or when already hired). Imported here, not at
  // the top, because the simulation reads tasks that read Office Life.
  if (interviewScore !== null) {
    const { hireFromOfficeInterview } = await import("@/lib/simulation/server");
    await hireFromOfficeInterview(userId, context.applicationId, interviewScore).catch((error) =>
      console.error("[office-life] Hiring after the interview failed.", error instanceof Error ? error.message : error),
    );
  }
  // Finishing the workday submits (and passes) the tasks linked to it.
  if (finished)
    await submitOfficeLifeTasks({ userId, programId: context.programId, levelId: context.levelId, day }).catch((error) =>
      console.error("[office-life] Linked task submission failed.", error instanceof Error ? error.message : error),
    );
  return officeLifeDay(userId, day, preview);
}

async function doStep(
  context: Context,
  step: Step,
  input: Exclude<OfficeLifeAction, { action: "clock-in" }>,
  cast: Cast,
): Promise<{ submission?: Submission; feedback?: Feedback } | { error: string; status: number }> {
  if (step.kind === "work" && step.labScenarioId) {
    const attempt = await getPrisma().labAttempt.findUnique({
      where: { userId_scenarioId: { userId: context.userId, scenarioId: step.labScenarioId } },
      select: { status: true },
    });
    if (attempt?.status !== "SUBMITTED")
      return { error: "Complete and submit the linked Practice Lab exercise before sending this activity.", status: 409 };
  }
  if (step.kind === "inbox") {
    if (input.action !== "read") return { error: "Open the email first.", status: 400 };
    return {};
  }
  let submission: Submission;
  if (step.kind === "email" && input.action === "email") {
    const to = asPeople(input.to);
    const cc = asPeople(input.cc).filter((id) => !to.includes(id));
    const subject = clip(input.subject, LIMITS.subject);
    const body = clip(input.body, LIMITS.body);
    if (!to.length) return { error: "Add at least one recipient.", status: 400 };
    if (!body) return { error: "Write the email first.", status: 400 };
    submission = { kind: "email", to, cc, subject, body };
  } else if (step.kind === "meeting" && input.action === "meeting") {
    const prompts = step.lines.filter((line): line is { you: string } => "you" in line).map((line) => line.you);
    const turns = Array.isArray(input.turns) ? input.turns : [];
    submission = { kind: "meeting", turns: prompts.map((prompt, i) => ({ prompt, text: clip(turns[i], LIMITS.turn) })) };
  } else if (step.kind === "report" && input.action === "report") {
    const fields = Array.isArray(input.fields) ? input.fields : [];
    submission = { kind: "report", fields: step.fields.map((label, i) => ({ label, text: clip(fields[i], LIMITS.field) })) };
    if (submission.fields.every((field) => !field.text)) return { error: "Fill in the report first.", status: 400 };
  } else if (step.kind === "work" && input.action === "work") {
    const summary = clip(input.summary, LIMITS.summary);
    if (!summary) return { error: "Describe what you built first.", status: 400 };
    submission = { kind: "work", summary, link: clip(input.link, LIMITS.link) };
  } else {
    return { error: "That isn't this step.", status: 400 };
  }
  const feedback = await gradeStep(cast, step, submission, context.you);
  return { submission, feedback };
}

export { WORKDAYS };

/**
 * Where the intern is in Office Life, for the guide (lib/guide) and My
 * Office: the workday and step to do next, the next workday still to open,
 * the office's people, and what the manager and client said about their work.
 */
export async function officeLifeProgress(userId: string, preview: boolean) {
  const context = await internContext(userId);
  if (!context) return null;
  const content = await contentFor(context.programId, context.levelId, context.track, context.level.name, context.you, context.applicationId, context);
  const rows = await getPrisma().officeLifeDay.findMany({
    where: { userId, programId: context.programId, levelId: context.levelId },
    select: { day: true, score: true, completedAt: true, state: true },
  });
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const days = content.workdays.map((defaultWorkday) => {
    const row = byDay.get(defaultWorkday.day);
    const state = parseState(row?.state);
    const workday = currentWorkdayForContent(content, defaultWorkday, state.workday, row?.completedAt);
    const { window, open } = availability(context, workday, preview);
    const next = workday.steps.find((step) => !state.steps[step.id]) ?? null;
    return { workday, state, open, window, next, score: row?.score ?? null, completedAt: row?.completedAt ?? null };
  });
  const current = days.find((day) => day.open && !day.completedAt) ?? null;
  const upcoming = days.find((day) => !day.open && !day.completedAt) ?? null;
  const cast = castFromOfficeLifeContent(content);
  const nameOf = (id: PersonId) => cast[id]?.name ?? id;
  const feedback = days
    .flatMap(({ workday, state }) =>
      workday.steps.flatMap((step) => {
        const result = state.steps[step.id];
        if (!result?.feedback) return [];
        return [{ day: workday.day, step: step.title, kind: step.kind, from: result.feedback.from, fromName: nameOf(result.feedback.from), score: result.feedback.score, reply: result.feedback.reply, strengths: result.feedback.strengths, improvements: result.feedback.improvements, at: result.at }];
      }),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  const step = current?.next;
  return {
    you: context.you,
    track: context.track,
    level: context.level.name,
    selfPaced: context.selfPaced,
    hasCohort: Boolean(context.cohort),
    cohortStart: context.cohort?.startDate.toISOString() ?? null,
    company: content.company,
    department: content.department,
    clientCompany: content.clientCompany,
    project: content.project,
    labTool: content.labTool,
    people: people(cast),
    current: current && step
      ? {
          day: current.workday.day,
          title: current.workday.title,
          clockedIn: Boolean(current.state.clockedInAt),
          dueAt: current.window?.dueAt.toISOString() ?? null,
          stepsDone: current.workday.steps.filter((item) => current.state.steps[item.id]).length,
          stepsTotal: current.workday.steps.length,
          /** The company interview is in this workday and still to do. */
          interviewPending: current.workday.steps.some((item) => isInterviewStep(item) && !current.state.steps[item.id]),
          step: {
            id: step.id,
            kind: step.kind,
            title: step.title,
            interview: isInterviewStep(step),
            /** An email to read: its subject (an invitation, an offer...). */
            subject: step.kind === "inbox" ? step.subject : null,
            with: step.kind === "meeting" ? step.participants.map(nameOf) : step.kind === "inbox" ? [nameOf(step.from)] : step.kind === "email" ? step.to.map(nameOf) : [],
            labScenarioId: step.kind === "work" ? (step.labScenarioId ?? null) : null,
          },
        }
      : null,
    upcoming: upcoming ? { day: upcoming.workday.day, title: upcoming.workday.title, opensAt: upcoming.window?.opensAt.toISOString() ?? null } : null,
    days: days.map(({ workday, open, window, score, completedAt, state }) => ({
      day: workday.day,
      title: workday.title,
      open,
      opensAt: window?.opensAt.toISOString() ?? null,
      dueAt: window?.dueAt.toISOString() ?? null,
      score,
      completed: Boolean(completedAt),
      meetings: workday.steps.filter((item) => item.kind === "meeting").map((item) => ({ title: item.title, done: Boolean(state.steps[item.id]) })),
    })),
    interviewDone: days.some(({ workday, state }) => workday.steps.some((item) => isInterviewStep(item) && state.steps[item.id])),
    allDone: days.length > 0 && days.every((day) => day.completedAt),
    feedback,
  };
}

export type OfficeLifeProgress = NonNullable<Awaited<ReturnType<typeof officeLifeProgress>>>;
