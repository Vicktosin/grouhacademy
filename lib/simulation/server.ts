import { LearnerAudience, Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { workspaceAccess } from "@/lib/internship-trial";
import { getInternTaskContext } from "@/lib/intern-tasks";
import { getInternTasksWithOfficeLife } from "@/lib/office-life/task-list";
import type { InternshipTaskItem } from "@/lib/internship-data";
import { parseCompanyProfile, type CompanyProfile } from "@/lib/simulation/profile";
import {
  buildRoleProfile,
  buildTaskBrief,
  hash,
  personasFor,
  simEmailFor,
  staffIdFor,
  type Personas,
  type RoleOverrides,
  type SimCompany,
} from "@/lib/simulation/role";
import { HIRE_SCORE, outcomeFor, type InterviewAttempt } from "@/lib/simulation/interview";
import { hiringMails, incidentMail, levelCompleteMails, taskAssignedMail, taskFeedbackMail, type MailDraft } from "@/lib/simulation/mail";
import { columnFor, onBoard, parseStarted } from "@/lib/simulation/board";
import { readinessReport, taskPercent, type Evidence } from "@/lib/simulation/readiness";
import { simulationEnabledFor } from "@/lib/simulation/flag";
import { recordSimEvent } from "@/lib/simulation/events";
import { trackKey } from "@/lib/simulation/tracks";

// The Company Simulation on the server. Everything here is behind the
// feature flag (lib/simulation/flag) and only touches the simulation's own
// tables: tasks, grades, payments and certificates are read, never changed.

const companySelect = { id: true, slug: true, name: true, region: true, sector: true, tagline: true, accentColor: true, profile: true, noticeText: true, active: true, sortOrder: true, sourceUrls: true, lastReviewedAt: true } as const;
type CompanyRow = Prisma.SimulationCompanyGetPayload<{ select: typeof companySelect }>;

export type LoadedCompany = SimCompany & { id: string; noticeText: string | null; active: boolean };

export function toCompany(row: CompanyRow): LoadedCompany | null {
  const profile = parseCompanyProfile(row.profile);
  if (!profile) return null;
  return { id: row.id, slug: row.slug, name: row.name, region: row.region, sector: row.sector, tagline: row.tagline, accentColor: row.accentColor, profile, noticeText: row.noticeText, active: row.active };
}

/** Companies a learner can choose: active ones (plus their current one, if disabled since). */
export async function listCompanies(options: { includeId?: string | null } = {}) {
  const rows = await getPrisma().simulationCompany.findMany({
    where: { OR: [{ active: true }, ...(options.includeId ? [{ id: options.includeId }] : [])] },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: companySelect,
  });
  return rows.map(toCompany).filter((item): item is LoadedCompany => Boolean(item));
}

export async function companyBySlug(slug: string) {
  const row = await getPrisma().simulationCompany.findUnique({ where: { slug }, select: companySelect });
  return row ? toCompany(row) : null;
}

export async function roleOverrides(companyId: string, trackName: string): Promise<RoleOverrides | null> {
  const row = await getPrisma().companyTrackRole.findUnique({ where: { companyId_trackKey: { companyId, trackKey: trackKey(trackName) } }, select: { overrides: true } });
  return row?.overrides && typeof row.overrides === "object" ? (row.overrides as RoleOverrides) : null;
}

/** A company card for the chooser and the public page: no internal detail. */
export function companyCard(company: LoadedCompany, trackName?: string) {
  const role = trackName ? buildRoleProfile(company, trackName) : null;
  return {
    slug: company.slug,
    name: company.name,
    region: company.region,
    sector: company.sector,
    tagline: company.tagline,
    accentColor: company.accentColor,
    practise: role ? role.sampleTasks.slice(0, 2) : company.profile.scenarios.tech?.slice(0, 2) ?? [],
    tools: role ? role.tools.slice(0, 5) : [],
    values: company.profile.values.slice(0, 3),
    emphasis: company.profile.emphasis as string[],
  };
}

/** A company card with its notice and the role preview for a track (onboarding and Company page). */
export function companyOption(company: LoadedCompany, trackName: string, levelRank?: number, notice?: string) {
  const role = buildRoleProfile(company, trackName, levelRank);
  return {
    ...companyCard(company, trackName),
    notice: notice ?? "",
    role: {
      title: role.title,
      summary: role.summary,
      weekly: role.weekly,
      tools: role.tools,
      competencies: role.competencies,
      sampleTasks: role.sampleTasks,
      sampleWeek: role.sampleWeek,
      interviewFormat: role.interviewFormat,
      readinessBar: role.readinessBar,
    },
  };
}
export type CompanyOption = ReturnType<typeof companyOption>;

// ---------------------------------------------------------------- the learner

const applicationSelect = {
  id: true,
  programId: true,
  levelId: true,
  createdAt: true,
  program: { select: { name: true } },
  level: { select: { name: true, rank: true } },
  payment: { select: { status: true } },
  simulation: { include: { company: { select: companySelect } } },
} as const;

/** The learner's newest application with access (the one their tasks come from). */
async function currentApplication(userId: string) {
  return getPrisma().internshipApplication.findFirst({
    where: { studentId: userId, status: { not: "REMOVED" }, AND: [workspaceAccess()] },
    orderBy: { createdAt: "desc" },
    select: applicationSelect,
  });
}

export async function displayNameFor(userId: string) {
  const user = await getPrisma().user.findUnique({ where: { id: userId }, select: { name: true, profile: { select: { firstName: true, lastName: true } } } });
  const full = [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(" ").trim() || user?.name?.trim() || "Intern";
  return { full, first: full.split(/\s+/)[0] };
}

export function parsePersonas(value: unknown): Personas | null {
  const personas = value as Personas | null;
  return personas?.manager?.email && personas.hr?.email && personas.it?.email && personas.buddy?.email ? personas : null;
}

export type SimulationState = NonNullable<Awaited<ReturnType<typeof loadSimulation>>>;

/**
 * The learner's simulation for their current track and level, or what's
 * needed to start one. Null when the feature is off for them.
 */
export async function loadSimulation(userId: string) {
  if (!(await simulationEnabledFor(userId))) return null;
  const application = await currentApplication(userId);
  if (!application) return { enabled: true as const, application: null, simulation: null, company: null, role: null, previousCompanySlug: null };
  const row = application.simulation;
  const company = row ? toCompany(row.company) : null;
  let previousCompanySlug: string | null = null;
  if (!row) {
    // Moving up a level: suggest the company they trained with before.
    const previous = await getPrisma().userSimulation.findFirst({ where: { userId }, orderBy: { createdAt: "desc" }, select: { company: { select: { slug: true, active: true } } } });
    previousCompanySlug = previous?.company.active ? previous.company.slug : null;
  }
  const role = company ? buildRoleProfile(company, application.program.name, application.level.rank, await roleOverrides(company.id, application.program.name)) : null;
  return { enabled: true as const, application, simulation: row, company, role, previousCompanySlug };
}

/**
 * For every internship page's shell: whether to show the Company link, the
 * invitation to pick a company (paid learners without one), and unread mail.
 */
export async function simulationSummary(userId: string) {
  if (!(await simulationEnabledFor(userId))) return { enabled: false, needsChoice: false, unread: 0 };
  const application = await getPrisma().internshipApplication.findFirst({
    where: { studentId: userId, status: { not: "REMOVED" }, AND: [workspaceAccess()] },
    orderBy: { createdAt: "desc" },
    select: { simulation: { select: { id: true } } },
  });
  const simulationId = application?.simulation?.id;
  const unread = simulationId ? await getPrisma().simMessage.count({ where: { simulationId, direction: "IN", readAt: null } }) : 0;
  return { enabled: true, needsChoice: Boolean(application && !simulationId), unread };
}

/** Lagos calendar date, YYYY-MM-DD. */
export const lagosDay = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(date);

/**
 * Chooses (or, before applying, changes) the company for an application.
 * After the learner applies, the company is fixed for that level; admins
 * can still change it.
 */
export async function chooseCompany(userId: string, applicationId: string, slug: string, options: { noticeAccepted: boolean; byAdmin?: boolean; source?: string }) {
  const prisma = getPrisma();
  const company = await companyBySlug(slug);
  if (!company || (!company.active && !options.byAdmin)) return { error: "That company isn't available.", status: 404 } as const;
  if (!options.noticeAccepted && !options.byAdmin) return { error: "Please read and accept the simulation notice first.", status: 400 } as const;
  const application = await prisma.internshipApplication.findFirst({ where: { id: applicationId, ...(options.byAdmin ? {} : { studentId: userId }) }, select: { id: true, studentId: true } });
  if (!application) return { error: "Application not found.", status: 404 } as const;
  const existing = await prisma.userSimulation.findUnique({ where: { applicationId }, select: { id: true, status: true, companyId: true } });
  if (existing && existing.companyId === company.id) return { ok: true, simulationId: existing.id } as const;
  if (existing && existing.status !== "CHOSEN" && !options.byAdmin) {
    return { error: "Your company is set for this level. You can choose again when you move up a level.", status: 409 } as const;
  }
  const simulation = existing
    ? await prisma.userSimulation.update({
        where: { id: existing.id },
        data: {
          companyId: company.id,
          // An admin move after hiring keeps the learner hired, with new
          // colleagues, staff ID and email. Before hiring, they apply again
          // (the interview is the new company's).
          ...(options.byAdmin && isHired(existing.status) ? { personas: Prisma.DbNull, simEmail: null, staffId: null } : {}),
          ...(options.byAdmin && existing.status === "APPLIED" ? { status: "CHOSEN" as const, personas: Prisma.DbNull, interview: Prisma.DbNull } : {}),
        },
        select: { id: true },
      })
    : await prisma.userSimulation.create({
        data: { userId: application.studentId, applicationId, companyId: company.id, noticeAcceptedAt: options.noticeAccepted ? new Date() : null },
        select: { id: true },
      });
  if (options.byAdmin && existing && isHired(existing.status)) await ensureIdentity(simulation.id);
  await recordSimEvent(existing ? "company_switched" : "company_chosen", { userId: application.studentId, companyId: company.id, props: { source: options.source ?? (options.byAdmin ? "admin" : "learner"), from: existing?.companyId ?? null } });
  return { ok: true, simulationId: simulation.id } as const;
}

/** Personas, staff ID and work email, made once at hiring (unique on retries). */
async function ensureIdentity(simulationId: string) {
  const prisma = getPrisma();
  const sim = await prisma.userSimulation.findUnique({ where: { id: simulationId }, include: { company: { select: companySelect }, application: { select: { program: { select: { name: true } }, level: { select: { rank: true } } } } } });
  if (!sim) return null;
  const company = toCompany(sim.company);
  if (!company) return null;
  const names = await displayNameFor(sim.userId);
  const role = buildRoleProfile(company, sim.application.program.name, sim.application.level.rank);
  const personas = parsePersonas(sim.personas) ?? personasFor(company, sim.application.program.name, role.team, sim.userId);
  // Pick the first staff ID and address nobody has; the unique indexes
  // still catch a race between two hires at the same moment.
  const free = async (field: "staffId" | "simEmail", candidate: (attempt: number) => string, from: number) => {
    const options = Array.from({ length: 25 }, (_, index) => candidate(from + index));
    const rows = await prisma.userSimulation.findMany({ where: { [field]: { in: options }, NOT: { id: simulationId } }, select: { staffId: true, simEmail: true } });
    const taken = new Set(rows.map((row) => row[field]));
    return options.find((option) => !taken.has(option)) ?? options[options.length - 1];
  };
  for (let attempt = 0; attempt < 75; attempt += 25) {
    try {
      return await prisma.userSimulation.update({
        where: { id: simulationId },
        data: {
          personas: personas as unknown as Prisma.InputJsonValue,
          staffId: sim.staffId ?? (await free("staffId", (n) => staffIdFor(company.slug, sim.id, n), attempt)),
          simEmail: sim.simEmail ?? (await free("simEmail", (n) => simEmailFor(names.full, company.slug, n), attempt)),
        },
      });
    } catch (error) {
      // Someone already has that staff ID or address: try the next one.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
  }
  throw new Error("Couldn't create a unique staff ID and work email.");
}

async function deliver(simulationId: string, toEmail: string, drafts: MailDraft[]) {
  if (!drafts.length) return 0;
  const result = await getPrisma().simMessage.createMany({
    data: drafts.map((draft) => ({
      simulationId,
      templateKey: draft.templateKey,
      fromName: draft.from.name,
      fromRole: draft.from.role,
      fromEmail: draft.from.email,
      toEmail,
      subject: draft.subject.slice(0, 200),
      body: draft.body.slice(0, 8000),
      taskId: draft.taskId ?? null,
      replyExpected: Boolean(draft.replyExpected),
    })),
    skipDuplicates: true,
  });
  if (result.count > 0) await notifyMail(simulationId, drafts, result.count);
  return result.count;
}

/**
 * New company mail also goes in the intern's notifications (the bell), so
 * mail that arrived while they were away is waiting for them. Never blocks
 * the mail itself.
 */
async function notifyMail(simulationId: string, drafts: MailDraft[], count: number) {
  try {
    const simulation = await getPrisma().userSimulation.findUnique({ where: { id: simulationId }, select: { userId: true, company: { select: { name: true } } } });
    if (!simulation) return;
    const latest = drafts[drafts.length - 1];
    await getPrisma().notification.create({
      data: {
        userId: simulation.userId,
        title: count === 1 ? `New email at ${simulation.company.name}` : `${count} new emails at ${simulation.company.name}`,
        message: `From ${latest.from.name}: "${latest.subject.slice(0, 120)}". Open My Office, then Mail, to read ${count === 1 ? "it" : "them"}.`,
        audience: LearnerAudience.INTERNSHIP,
      },
    });
  } catch (error) {
    console.error("Company Simulation: couldn't add the mail notification", error);
  }
}

/**
 * Hires the learner after the Office Life interview at their company (the
 * scripted interview in workday 1, marked like any Office Life meeting).
 * 60+ is hired; under that, hired with a development plan. Gives them their
 * team, staff ID and work email, and the welcome mail. Nothing happens
 * without a chosen company, with the feature off, or when already hired.
 */
export async function hireFromOfficeInterview(userId: string, applicationId: string, score: number) {
  if (!(await simulationEnabledFor(userId))) return null;
  const state = await loadSimulation(userId);
  const sim = state?.simulation;
  if (!sim || !state?.company || !state.role || !state.application || state.application.id !== applicationId) return null;
  if (isHired(sim.status)) return null;
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const outcome = outcomeFor(clamped);
  const attempt: InterviewAttempt = {
    at: new Date().toISOString(),
    answers: [],
    score: clamped,
    questionScores: [],
    competencyScores: {},
    strengths: clamped >= HIRE_SCORE ? ["You came across as ready to start."] : [],
    improvements:
      outcome === "HIRED_WITH_PLAN"
        ? ["Answer with a specific example: the situation, what you did, and the result.", `Show you know what ${state.company.name} does and who its customers are.`, "Ask one thoughtful question about the team or the work."]
        : [],
    coaching: [],
    outcome,
    source: "rules",
  };
  const prisma = getPrisma();
  const personas = parsePersonas(sim.personas) ?? personasFor(state.company, state.application.program.name, state.role.team, userId);
  // Only the first marking hires (a double submit can't hire twice).
  const claimed = await prisma.userSimulation.updateMany({
    where: { id: sim.id, status: { in: ["CHOSEN", "APPLIED"] } },
    data: {
      status: outcome,
      interviewScore: clamped,
      interviewAttempts: { increment: 1 },
      hiredAt: new Date(),
      personas: personas as unknown as Prisma.InputJsonValue,
      interview: { questions: [], attempts: [attempt] } as unknown as Prisma.InputJsonValue,
    },
  });
  if (!claimed.count) return null;
  const identity = await ensureIdentity(sim.id);
  const names = await displayNameFor(userId);
  if (identity?.simEmail && identity.staffId) {
    await deliver(sim.id, identity.simEmail, hiringMails(state.company, state.role, personas, names.first, identity.staffId, identity.simEmail, attempt));
  }
  await recordSimEvent("interview_completed", { userId, companyId: state.company.id, props: { score: clamped, outcome, attempt: 1, source: "office-life" } });
  await recordSimEvent("hired", { userId, companyId: state.company.id, props: { outcome } });
  return { outcome, score: clamped } as const;
}

// ---------------------------------------------------------------- work

const HIRED = new Set(["HIRED", "HIRED_WITH_PLAN", "COMPLETED"]);
export const isHired = (status?: string | null) => Boolean(status && HIRED.has(status));

/** The learner's tasks, as the tasks page shows them. */
export async function learnerTasks(userId: string, preview: boolean): Promise<InternshipTaskItem[]> {
  const context = await getInternTaskContext(userId);
  if (!context) return [];
  return getInternTasksWithOfficeLife(userId, context, preview);
}

/** Each task's curriculum key (for hand-written briefs) and real due date. */
async function taskFacts(taskIds: string[]) {
  if (!taskIds.length) return new Map<string, { curriculumKey: string | null; dueDate: Date }>();
  const rows = await getPrisma().internshipTask.findMany({ where: { id: { in: taskIds } }, select: { id: true, dueDate: true, template: { select: { curriculumKey: true } } } });
  return new Map(rows.map((row) => [row.id, { curriculumKey: row.template?.curriculumKey ?? null, dueDate: row.dueDate }]));
}

export type BoardCard = {
  id: string;
  title: string;
  column: ReturnType<typeof columnFor>;
  priority: string;
  deadline: string;
  dueLabel: string;
  weekLabel: string;
  competencies: { name: string; weight: number }[];
  manager: string;
  labScenarioId: string | null;
  officeLifeDay: number | null;
};

/** Board cards plus each task's brief, for the board, the tasks page and the lab. */
export async function briefsFor(state: SimulationState, tasks: InternshipTaskItem[]) {
  if (!state.company || !state.application || !state.simulation) return new Map<string, ReturnType<typeof buildTaskBrief>>();
  const { company, application } = state;
  const personas = parsePersonas(state.simulation.personas) ?? personasFor(company, application.program.name, state.role?.team ?? "the team", state.simulation.userId);
  const facts = await taskFacts(tasks.map((task) => task.id));
  return new Map(
    tasks.map((task) => [
      task.id,
      buildTaskBrief(company, application.program.name, personas, { id: task.id, title: task.title, description: task.description, curriculumKey: facts.get(task.id)?.curriculumKey ?? null, dueDate: facts.get(task.id)?.dueDate ?? null }),
    ]),
  );
}

export async function boardFor(state: SimulationState, tasks: InternshipTaskItem[]) {
  const started = parseStarted(state.simulation?.board);
  const briefs = await briefsFor(state, tasks);
  return tasks.filter(onBoard).map((task): BoardCard => {
    const brief = briefs.get(task.id)!;
    return {
      id: task.id,
      title: task.title,
      column: columnFor(task, started),
      priority: brief.priority,
      deadline: brief.deadlineLabel,
      dueLabel: task.dueDateLabel,
      weekLabel: task.weekLabel,
      competencies: brief.competencies.map((item) => ({ name: item.name, weight: item.weight })),
      manager: brief.from.name,
      labScenarioId: task.labScenarioId,
      officeLifeDay: task.officeLifeDay,
    };
  });
}

export async function moveCard(userId: string, taskId: string, to: "TODO" | "IN_PROGRESS") {
  const state = await loadSimulation(userId);
  if (!state?.simulation || !isHired(state.simulation.status)) return { error: "Get hired first.", status: 400 } as const;
  const started = parseStarted(state.simulation.board);
  if (to === "IN_PROGRESS") started.add(taskId);
  else started.delete(taskId);
  const board = { ...(state.simulation.board && typeof state.simulation.board === "object" ? (state.simulation.board as object) : {}), started: [...started] };
  await getPrisma().userSimulation.update({ where: { id: state.simulation.id }, data: { board } });
  return { ok: true } as const;
}

/** Per-competency evidence from graded tasks, stored for the report and admin. */
export async function syncCompetencyScores(state: SimulationState, tasks: InternshipTaskItem[]) {
  if (!state.simulation) return;
  const briefs = await briefsFor(state, tasks);
  const prisma = getPrisma();
  const graded = tasks.filter((task) => task.score !== null && (task.status === "Passed" || task.status === "Changes requested"));
  if (!graded.length) return;
  const submissions = await prisma.taskSubmission.findMany({ where: { taskId: { in: graded.map((task) => task.id) }, OR: [{ userId: state.simulation.userId }, { participants: { some: { userId: state.simulation.userId } } }] }, select: { id: true, taskId: true } });
  const submissionFor = new Map(submissions.map((row) => [row.taskId, row.id]));
  for (const task of graded) {
    const percent = taskPercent(task.score, task.maxScore);
    const submissionId = submissionFor.get(task.id);
    if (percent === null || !submissionId) continue;
    for (const competency of briefs.get(task.id)?.competencies ?? []) {
      await prisma.competencyScore.upsert({
        where: { simulationId_competencyKey_source: { simulationId: state.simulation.id, competencyKey: competency.key, source: `task:${submissionId}` } },
        create: { simulationId: state.simulation.id, competencyKey: competency.key, source: `task:${submissionId}`, taskId: task.id, score: percent },
        update: { score: percent },
      });
    }
  }
}

export async function readinessFor(state: SimulationState) {
  if (!state.simulation || !state.role) return null;
  const rows = await getPrisma().competencyScore.findMany({ where: { simulationId: state.simulation.id }, select: { competencyKey: true, source: true, taskId: true, score: true } });
  return readinessReport(state.role.competencies, rows as Evidence[]);
}

const SYNC_EVERY_MS = 60_000;

/**
 * Sends the mail the learner's progress calls for: task assignments,
 * feedback and revision requests, an incident once per level, and level
 * completion. Safe to run often: each message is sent once.
 */
export async function syncSimulation(state: SimulationState, tasks: InternshipTaskItem[], options: { force?: boolean } = {}) {
  const sim = state.simulation;
  if (!sim || !state.company || !state.application || !isHired(sim.status) || !sim.simEmail) return;
  const board = (sim.board && typeof sim.board === "object" ? sim.board : {}) as { syncedAt?: string; started?: string[] };
  if (!options.force && board.syncedAt && Date.now() - new Date(board.syncedAt).getTime() < SYNC_EVERY_MS) return;
  await getPrisma().userSimulation.update({ where: { id: sim.id }, data: { board: { ...board, syncedAt: new Date().toISOString() } } });
  const names = await displayNameFor(sim.userId);
  const personas = parsePersonas(sim.personas);
  if (!personas) return;
  const briefs = await briefsFor(state, tasks);
  const drafts: MailDraft[] = [];
  const open = tasks.filter((task) => task.window === "OPEN" && !task.submittedAt && task.status !== "Not included");
  for (const task of open.slice(0, 6)) drafts.push(taskAssignedMail(state.company, personas, names.first, task, briefs.get(task.id)!));
  for (const task of tasks) {
    if (task.status === "Passed" || task.status === "Changes requested") {
      drafts.push(taskFeedbackMail(state.company, personas, names.first, { id: task.id, title: task.title, status: task.status, submittedAt: task.submittedAt, feedback: task.submission?.feedback ?? null, scoreLabel: task.scoreLabel }));
    }
  }
  const submitted = tasks.filter((task) => task.submittedAt);
  if (submitted.length) {
    const incidents = state.company.profile.incidents;
    const incident = incidents[hash(`${sim.id}:${state.application.levelId}`) % Math.max(1, incidents.length)];
    if (incident) drafts.push(incidentMail(state.company, personas, names.first, incident, state.application.levelId));
    const first = await getPrisma().simulationEvent.findFirst({ where: { userId: sim.userId, name: "first_task_submitted", companyId: state.company.id }, select: { id: true } });
    if (!first) await recordSimEvent("first_task_submitted", { userId: sim.userId, companyId: state.company.id });
  }
  const certificate = await getPrisma().internshipCertificate.findFirst({ where: { applicationId: state.application.id, revokedAt: null }, select: { id: true } });
  if (certificate) {
    const report = await readinessFor(state);
    drafts.push(...levelCompleteMails(state.company, personas, names.first, state.application.levelId, report ? `${report.summary}\n\n${report.rows.map((row) => `• ${row.name}: ${row.label}`).join("\n")}` : "See your report."));
    if (sim.status !== "COMPLETED") {
      await getPrisma().userSimulation.update({ where: { id: sim.id }, data: { status: "COMPLETED", completedAt: new Date() } });
      await recordSimEvent("level_completed", { userId: sim.userId, companyId: state.company.id, props: { levelId: state.application.levelId } });
    }
  }
  await deliver(sim.id, sim.simEmail, drafts);
}

/**
 * The company's bar, for AI reviewers of the learner's work (null when the
 * learner has no simulation job, so their review is exactly as before).
 */
export async function companyReviewContext(userId: string) {
  try {
    const state = await loadSimulation(userId);
    if (!state?.simulation || !state.company || !state.role || !isHired(state.simulation.status)) return null;
    const p = state.company.profile;
    const weighted = state.role.competencies.filter((item) => item.weight > 1).map((item) => item.name);
    return [
      `The intern is training for "${state.role.title}" in a Sabirole simulation of ${state.company.name} (${p.description}).`,
      `Judge the work against ${state.company.name}'s bar as well as the brief: they weigh ${weighted.join(", ") || "clear, finished work"} most, and value ${p.values.slice(0, 3).join("; ")}.`,
      `Phrase your feedback the way a reviewer at ${state.company.name} would, referring to their customers (${p.customers.slice(0, 3).join(", ")}) where it helps. Don't change how strictly you mark the checks.`,
    ].join("\n");
  } catch (error) {
    console.error("company review context unavailable", error);
    return null;
  }
}

export type { CompanyProfile };
