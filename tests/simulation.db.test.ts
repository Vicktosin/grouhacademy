import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import type { InternshipTaskItem } from "../lib/internship-data";
import { isSimAddress } from "../lib/simulation/profile";
import { seedSimulationCompanies } from "../lib/simulation/seed";
import {
  chooseCompany,
  companyReviewContext,
  loadSimulation,
  moveCard,
  hireFromOfficeInterview,
  simulationSummary,
  syncSimulation,
  type SimulationState,
} from "../lib/simulation/server";
import { simulationOverview } from "../lib/simulation/admin";

// The Company Simulation on a real Postgres, in memory (PGlite): seeds,
// choosing a company, applying, the interview's outcome paths, the
// mailbox, the work board and who may change what. Never touches the live
// or development database, and never calls an AI provider (rules grading).
//
//   npx tsx --test tests/simulation.db.test.ts

for (const key of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "OPENROUTER_API_KEY", "GROQ_API_KEY", "XAI_API_KEY", "OPENAI_API_KEY"]) delete process.env[key];

const PORT = 54_000 + ((process.pid + 7) % 1000);
let pg: PGlite;
let socket: PGLiteSocketServer;
let db: PrismaClient;
let programId = "";
let noviceId = "";

const GOOD = "For example, I would first read the brief, then check the API logs and the customer's transaction reference, write down what I found, and explain the fix clearly to the merchant and the team before I ship it. I test it and keep notes.";

async function mode(value: "OFF" | "PREVIEW" | "ON") {
  await db.platformSettings.upsert({ where: { id: "singleton" }, create: { id: "singleton", companySimulationMode: value }, update: { companySimulationMode: value } });
}

/** A paid Novice learner with a name. */
async function learner(options: { paid?: boolean; preview?: boolean } = {}) {
  const user = await db.user.create({ data: { id: randomUUID(), email: `${randomUUID()}@example.com`, name: "Adaeze Okafor", isPreview: Boolean(options.preview) } });
  const application = await db.internshipApplication.create({ data: { studentId: user.id, programId, levelId: noviceId, learningMode: "SELF_PACED", selfPacedStartDate: new Date() } });
  if (options.paid ?? true) await db.internshipPayment.create({ data: { applicationId: application.id, reference: randomUUID(), amount: 1000, status: "PAID", paidAt: new Date() } });
  return { userId: user.id, applicationId: application.id };
}

/** Hired at Paystack through the Office Life interview (good: 85, weak: 40). */
async function hired(score: "good" | "weak" = "good") {
  const { userId, applicationId } = await learner();
  assert.ok("ok" in (await chooseCompany(userId, applicationId, "paystack", { noticeAccepted: true })));
  assert.ok(await hireFromOfficeInterview(userId, applicationId, score === "good" ? 85 : 40));
  return { userId, applicationId };
}

function task(id: string, patch: Partial<InternshipTaskItem>): InternshipTaskItem {
  return {
    id, title: `Task ${id}`, description: "Build the page.", window: "OPEN", status: "Not submitted", submittedAt: null, score: null, maxScore: 100,
    scoreLabel: "", submission: null, dueDateLabel: "Fri", weekLabel: "Week 1", labScenarioId: null, officeLifeDay: null, officeLife: null,
    ...patch,
  } as unknown as InternshipTaskItem;
}

async function state(userId: string) {
  const loaded = await loadSimulation(userId);
  assert.ok(loaded);
  return loaded as SimulationState;
}

before(async () => {
  pg = await PGlite.create();
  const schema = execFileSync(
    process.execPath,
    [require.resolve("prisma/build/index.js"), "migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"],
    {
      encoding: "utf8",
      maxBuffer: 1e8,
      stdio: ["ignore", "pipe", "ignore"],
      env: { ...process.env, DIRECT_URL: "postgresql://x:x@127.0.0.1:1/none", DATABASE_URL: "postgresql://x:x@127.0.0.1:1/none" },
    },
  );
  await pg.exec(schema.slice(schema.search(/^(--|CREATE)/m)));
  socket = new PGLiteSocketServer({ db: pg, port: PORT, host: "127.0.0.1" });
  await socket.start();
  db = new PrismaClient({ adapter: new PrismaPg({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres?sslmode=disable`, max: 1 }) });
  globalThis.__grouhPrismaClient = db;
  for (const [index, name] of ["Beginner", "Novice", "Intermediate", "Advanced", "Professional"].entries()) {
    const level = await db.internshipLevel.create({ data: { name, rank: index + 1 } });
    if (name === "Novice") noviceId = level.id;
  }
  const program = await db.internshipProgram.create({
    data: { slug: "frontend", name: "Front-End Development", duration: "1 Month", price: 0, acceptanceFee: 990, description: "x", features: [], requirements: [], certificateEligibility: "Yes", status: "PUBLISHED" },
  });
  programId = program.id;
  assert.deepEqual(await seedSimulationCompanies(db), { created: 10, updated: 0, kept: 0 });
  await mode("ON");
});

after(async () => {
  await db?.$disconnect();
  await socket?.stop();
  await pg?.close();
});

test("seeding is idempotent and keeps admin edits", async () => {
  await db.simulationCompany.update({ where: { slug: "chowdeck" }, data: { tagline: "Edited by admin" } });
  assert.deepEqual(await seedSimulationCompanies(db), { created: 0, updated: 0, kept: 10 });
  assert.equal((await db.simulationCompany.findUniqueOrThrow({ where: { slug: "chowdeck" } })).tagline, "Edited by admin");
  assert.equal(await db.simulationCompany.count(), 10);
});

test("the flag: OFF hides everything, PREVIEW is preview accounts only, ON is everyone", async () => {
  const real = await learner();
  const preview = await learner({ preview: true });
  await mode("OFF");
  assert.equal(await loadSimulation(real.userId), null);
  assert.deepEqual(await simulationSummary(real.userId), { enabled: false, needsChoice: false, unread: 0 });
  await mode("PREVIEW");
  assert.equal(await loadSimulation(real.userId), null);
  assert.equal((await simulationSummary(preview.userId)).needsChoice, true);
  await mode("ON");
  assert.equal((await simulationSummary(real.userId)).needsChoice, true);
  // Unpaid learners aren't invited.
  const unpaid = await learner({ paid: false });
  assert.equal((await simulationSummary(unpaid.userId)).needsChoice, false);
});

test("choosing: needs the notice, only your own application, free to change until the interview", async () => {
  await mode("ON");
  const a = await learner();
  const b = await learner();
  assert.equal((await chooseCompany(a.userId, a.applicationId, "paystack", { noticeAccepted: false })).status, 400);
  assert.equal((await chooseCompany(a.userId, b.applicationId, "paystack", { noticeAccepted: true })).status, 404, "can't choose on someone else's application");
  assert.equal((await chooseCompany(a.userId, a.applicationId, "no-such-co", { noticeAccepted: true })).status, 404);
  await db.simulationCompany.update({ where: { slug: "google" }, data: { active: false } });
  assert.equal((await chooseCompany(a.userId, a.applicationId, "google", { noticeAccepted: true })).status, 404, "inactive companies can't be chosen");
  await db.simulationCompany.update({ where: { slug: "google" }, data: { active: true } });
  assert.ok("ok" in (await chooseCompany(a.userId, a.applicationId, "paystack", { noticeAccepted: true })));
  assert.ok("ok" in (await chooseCompany(a.userId, a.applicationId, "flutterwave", { noticeAccepted: true })), "free to change before the interview");
  assert.equal((await state(a.userId)).company?.slug, "flutterwave");
  assert.equal(await db.simulationEvent.count({ where: { userId: a.userId, name: "company_switched" } }), 1);
  // The interview hires them and fixes the company for the level.
  assert.ok(await hireFromOfficeInterview(a.userId, a.applicationId, 80));
  assert.equal((await chooseCompany(a.userId, a.applicationId, "paystack", { noticeAccepted: true })).status, 409);
  // An admin can still move them: still hired, with a new staff ID and email.
  assert.ok("ok" in (await chooseCompany("admin", a.applicationId, "paystack", { noticeAccepted: false, byAdmin: true })));
  const moved = await state(a.userId);
  assert.equal(moved.company?.slug, "paystack");
  assert.equal(moved.simulation?.status, "HIRED");
  assert.match(moved.simulation?.staffId ?? "", /^SR-PAY-\d{5}$/);
});

test("the interview hires: a strong one is hired, a weak one is hired with a plan, never rejected", async () => {
  await mode("ON");
  const strong = await hired("good");
  const s = await state(strong.userId);
  assert.equal(s.simulation?.status, "HIRED");
  assert.equal(s.simulation?.interviewScore, 85);
  assert.match(s.simulation?.staffId ?? "", /^SR-PAY-\d{5}$/);
  assert.match(s.simulation?.simEmail ?? "", /^adaeze\.okafor\d*@paystack\.sim\.sabirole\.com$/);
  const mail = await db.simMessage.findMany({ where: { simulationId: s.simulation!.id } });
  const keys = mail.map((m) => m.templateKey);
  for (const key of ["offer", "welcome:hr", "welcome:manager", "welcome:it", "welcome:buddy"]) assert.ok(keys.includes(key), key);
  assert.ok(!keys.includes("development-plan"));
  for (const m of mail) assert.ok(isSimAddress(m.fromEmail) && isSimAddress(m.toEmail), `${m.fromEmail} -> ${m.toEmail}`);
  assert.equal(await hireFromOfficeInterview(strong.userId, strong.applicationId, 99), null, "hired once");
  assert.equal(await db.simMessage.count({ where: { simulationId: s.simulation!.id } }), mail.length, "no repeat mail");

  // Same name, same company: a different, unique work email.
  const weak = await hired("weak");
  const w = await state(weak.userId);
  assert.equal(w.simulation?.status, "HIRED_WITH_PLAN");
  assert.match(w.simulation?.simEmail ?? "", /^adaeze\.okafor\d+@paystack\.sim\.sabirole\.com$/);
  assert.notEqual(w.simulation?.simEmail, s.simulation?.simEmail);
  assert.notEqual(w.simulation?.staffId, s.simulation?.staffId);
  assert.ok(await db.simMessage.findFirst({ where: { simulationId: w.simulation!.id, templateKey: "development-plan" } }));
});

test("mailbox triggers: assignments, feedback, one incident, level completion; each sent once", async () => {
  await mode("ON");
  const { userId, applicationId } = await hired("good");
  const tasks = [
    task("t-open", {}),
    task("t-passed", { status: "Passed", submittedAt: "2026-12-10T10:00:00Z", score: 80, scoreLabel: "80/100", submission: { feedback: "Nice work" } as never }),
    task("t-revise", { status: "Changes requested", submittedAt: "2026-12-11T10:00:00Z", score: 50, scoreLabel: "50/100" }),
    task("t-later", { window: "UPCOMING" as never }),
  ];
  const sim = (await state(userId)).simulation!;
  const before = await db.simMessage.count({ where: { simulationId: sim.id } });
  await syncSimulation(await state(userId), tasks, { force: true });
  const keys = (await db.simMessage.findMany({ where: { simulationId: sim.id }, select: { templateKey: true } })).map((m) => m.templateKey ?? "");
  assert.ok(keys.includes("task:t-open:assigned"));
  assert.ok(!keys.includes("task:t-later:assigned"), "future tasks aren't assigned yet");
  assert.ok(keys.some((k) => k.startsWith("task:t-passed:passed")));
  assert.ok(keys.some((k) => k.startsWith("task:t-revise:revise")));
  assert.equal(keys.filter((k) => k.startsWith("incident:")).length, 1);
  assert.equal(await db.simulationEvent.count({ where: { userId, name: "first_task_submitted" } }), 1);
  const afterFirst = await db.simMessage.count({ where: { simulationId: sim.id } });
  assert.ok(afterFirst > before);

  // Running again (or throttled) sends nothing new.
  await syncSimulation(await state(userId), tasks, { force: true });
  await syncSimulation(await state(userId), tasks);
  assert.equal(await db.simMessage.count({ where: { simulationId: sim.id } }), afterFirst);
  assert.equal(await db.simulationEvent.count({ where: { userId, name: "first_task_submitted" } }), 1);

  // A certificate completes the level.
  await db.internshipCertificate.create({ data: { userId, programId, applicationId, title: "Front-End Development Novice", certificateNumber: randomUUID() } });
  await syncSimulation(await state(userId), tasks, { force: true });
  assert.equal((await state(userId)).simulation?.status, "COMPLETED");
  assert.ok(await db.simMessage.findFirst({ where: { simulationId: sim.id, templateKey: { startsWith: "level:" } } }));
  const unread = (await simulationSummary(userId)).unread;
  assert.equal(unread, await db.simMessage.count({ where: { simulationId: sim.id, direction: "IN", readAt: null } }));
});

test("work board: only hired learners move cards, and only their own", async () => {
  await mode("ON");
  const notHired = await learner();
  assert.equal((await moveCard(notHired.userId, "t1", "IN_PROGRESS")).status, 400);
  const a = await hired("good");
  const b = await hired("good");
  assert.ok("ok" in (await moveCard(a.userId, "t1", "IN_PROGRESS")));
  assert.deepEqual(((await state(a.userId)).simulation?.board as { started: string[] }).started, ["t1"]);
  assert.equal((await state(b.userId)).simulation?.board, null, "another learner's board is untouched");
  assert.ok("ok" in (await moveCard(a.userId, "t1", "TODO")));
  assert.deepEqual(((await state(a.userId)).simulation?.board as { started: string[] }).started, []);
});

test("AI reviewers get the company's bar only for hired learners", async () => {
  await mode("ON");
  const notHired = await learner();
  assert.equal(await companyReviewContext(notHired.userId), null);
  const { userId } = await hired("good");
  assert.match((await companyReviewContext(userId)) ?? "", /Paystack/);
  await mode("OFF");
  assert.equal(await companyReviewContext(userId), null, "flag off: reviews exactly as before");
  await mode("ON");
});

test("admin overview counts the funnel and leaves preview accounts out", async () => {
  await mode("ON");
  const overview = await simulationOverview();
  assert.equal(overview.mode, "ON");
  assert.equal(overview.companies.length, 10);
  assert.ok(overview.learners.length > 0);
  const preview = await learner({ preview: true });
  await chooseCompany(preview.userId, preview.applicationId, "meta", { noticeAccepted: true });
  const again = await simulationOverview();
  assert.ok(again.learners.some((row) => row.company === "Paystack"));
  assert.ok(!again.learners.some((row) => row.applicationId === preview.applicationId), "preview accounts aren't counted");
});

test("permissions: every simulation API checks who is asking, and mail can't be addressed", () => {
  const roots = [path.join(process.cwd(), "app", "api", "internship", "simulation"), path.join(process.cwd(), "app", "api", "admin", "internship", "simulation")];
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(path.join(dir, entry.name)) : entry.name === "route.ts" ? [path.join(dir, entry.name)] : []));
  const files = roots.flatMap(walk);
  assert.ok(files.length >= 10);
  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const admin = file.includes(`${path.sep}admin${path.sep}`);
    for (const handler of source.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\b/g)) {
      const body = source.slice(handler.index);
      const guard = admin ? /requireAdminApi\(\)/ : /requireSimulationLearner\(\)|getCurrentUserId\(\)/;
      assert.match(body.slice(0, 600), guard, `${path.relative(process.cwd(), file)} ${handler[1]}`);
    }
    if (file.includes(`${path.sep}mail${path.sep}`)) assert.doesNotMatch(source, /\.(to|toEmail|recipient)\b\s*[,)]/, "replies have no address field");
  }
});

test("My Office: the Office Life interview comes first, hires at the company, and Sabi points the way", async () => {
  await mode("ON");
  const { officeLifeAct, officeLifeDay, officeLifeProgress } = await import("../lib/office-life/server");
  const { guideFor } = await import("../lib/guide/guide");
  const { hireFromOfficeInterview } = await import("../lib/simulation/server");
  const { userId, applicationId } = await learner();

  // Before choosing: Sabi asks them to choose a company.
  assert.equal((await guideFor(userId, false)).key, "choose-company");
  assert.ok("ok" in (await chooseCompany(userId, applicationId, "paystack", { noticeAccepted: true })));

  // Workday 1 is at Paystack and opens with the invitation and the interview.
  const progress = await officeLifeProgress(userId, false);
  assert.ok(progress?.current, "workday 1 is open");
  assert.equal(progress.company.name, "Paystack");
  assert.equal(progress.current.step.id, "w1-company-invitation");
  const guide = await guideFor(userId, false);
  assert.equal(guide.key, "interview");
  assert.match(guide.action?.href ?? "", /\/internship\/dashboard\/office\?day=1$/);

  // Clock in, read the invitation, do the interview: hired, with a staff card and mail.
  assert.ok(!("error" in (await officeLifeAct(userId, 1, false, { action: "clock-in" }))));
  assert.ok(!("error" in (await officeLifeAct(userId, 1, false, { action: "read", stepId: "w1-company-invitation" }))));
  const day = await officeLifeDay(userId, 1, false);
  assert.ok(!("error" in day));
  const interview = day.steps.find((step) => step.id === "w1-company-interview");
  assert.ok(interview && interview.kind === "meeting" && interview.participants.includes("manager"));
  assert.ok(!interview.lines.some((line) => "speaker" in line && line.speaker === "client"), "the company's own people interview");
  const turns = interview.lines.filter((line) => "you" in line).map(() => GOOD);
  assert.ok(!("error" in (await officeLifeAct(userId, 1, false, { action: "meeting", stepId: "w1-company-interview", turns }))));
  const after = await state(userId);
  assert.ok(after.simulation && ["HIRED", "HIRED_WITH_PLAN"].includes(after.simulation.status), after.simulation?.status);
  assert.match(after.simulation.staffId ?? "", /^SR-PAY-\d{5}$/);
  assert.ok((await db.simMessage.count({ where: { simulationId: after.simulation.id } })) > 0, "welcome mail delivered");
  assert.notEqual((await guideFor(userId, false)).key, "interview", "Sabi moves on after the interview");

  // The rest of the day keeps its steps after hiring (the snapshot is kept).
  const continued = await officeLifeDay(userId, 1, false);
  assert.ok(!("error" in continued) && continued.steps[1].id === "w1-company-interview" && continued.steps[1].done);

  // Hiring happens once; a weak interview is hired with a development plan.
  assert.equal(await hireFromOfficeInterview(userId, applicationId, 95), null);
  const weak = await learner();
  await chooseCompany(weak.userId, weak.applicationId, "chowdeck", { noticeAccepted: true });
  assert.deepEqual(await hireFromOfficeInterview(weak.userId, weak.applicationId, 40), { outcome: "HIRED_WITH_PLAN", score: 40 });
  assert.equal((await state(weak.userId)).simulation?.status, "HIRED_WITH_PLAN");

  // No company chosen (feature off): Office Life is unchanged, nobody is hired.
  await mode("OFF");
  const plain = await learner();
  assert.equal(await hireFromOfficeInterview(plain.userId, plain.applicationId, 90), null);
  assert.notEqual((await officeLifeProgress(plain.userId, false))?.current?.step.id, "w1-company-invitation");
  await mode("ON");
});
