import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { getInternshipAccessStatus, hasInternshipWorkspaceAccess, internshipWorkspaceRedirect } from "../lib/internship-access";
import { checkCertificate, getCurrentApplication } from "../lib/internship-progression";
import { chooseApplicationLevel } from "../lib/internship-levels";
import { canStartTrial, trialCredit } from "../lib/internship-trial";
import { getInternTaskContext } from "../lib/intern-tasks";
import { switchToCohort } from "../lib/learning-mode";
import { refundTrial, settleTrialPayment } from "../lib/trial-payments";

// The 7-day trial on a real Postgres in memory (PGlite). Never touches the
// live or development database.
//
//   npx tsx --test tests/internship-trial.db.test.ts

const PORT = 56_000 + (process.pid % 1000);
const DAY = 86_400_000;
let pg: PGlite;
let socket: PGLiteSocketServer;
let db: PrismaClient;
let programId: string;
let otherProgramId: string;
let levelId: string;

const track = (name: string) =>
  db.internshipProgram.create({
    data: { name, slug: name, duration: "4 weeks", price: 0, acceptanceFee: 15000, description: "", features: [], requirements: [], certificateEligibility: "", status: "PUBLISHED" },
  });

async function applicant() {
  const id = randomUUID();
  await db.user.create({ data: { id, email: `${id}@example.com` } });
  const application = await db.internshipApplication.create({
    // Chose a cohort when onboarding: a trial starts self-paced all the same.
    data: { studentId: id, programId, levelId, learningMode: "COHORT", onboardingAnswers: {} },
  });
  return { id, applicationId: application.id };
}

const transaction = (applicationId: string, over: object = {}) => ({
  status: "success",
  reference: `trial_${applicationId}_1_a`,
  amount: 99_000,
  currency: "NGN",
  metadata: { applicationId, purpose: "internship_trial" },
  ...over,
});

async function onTrial() {
  const who = await applicant();
  await db.internshipTrial.create({ data: { applicationId: who.applicationId, reference: `trial_${who.applicationId}_1_a`, amount: 990 } });
  assert.deepEqual(await settleTrialPayment(transaction(who.applicationId)), { ok: true, amount: 990, programName: "Marketing" });
  return who;
}

const submit = async (who: { id: string; applicationId: string }, week: number) => {
  for (const task of await db.internshipTask.findMany({ where: { applicationId: who.applicationId, opensWeek: week } }))
    await db.taskSubmission.create({ data: { taskId: task.id, userId: who.id, content: "x", status: "SUBMITTED" } });
};

const payInFull = (applicationId: string) =>
  db.internshipPayment.create({ data: { applicationId, reference: randomUUID(), amount: 14010, status: "PAID", paidAt: new Date() } });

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
  // The table as the migration makes it, not as the schema would.
  await pg.exec('DROP TABLE "InternshipTrial"');
  await pg.exec(readFileSync("prisma/migrations/20261231120000_internship_trial/migration.sql", "utf8"));
  socket = new PGLiteSocketServer({ db: pg, port: PORT, host: "127.0.0.1" });
  await socket.start();
  db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PORT}/postgres?sslmode=disable`, max: 1 }),
  });
  globalThis.__grouhPrismaClient = db;
  levelId = (await db.internshipLevel.create({ data: { name: "Beginner", rank: 1 } })).id;
  programId = (await track("Marketing")).id;
  otherProgramId = (await track("Design")).id;
  for (const week of [1, 2, 3, 4])
    for (const n of [1, 2])
      await db.internshipTaskTemplate.create({
        data: { programId, levelId, title: `W${week} T${n}`, opensWeek: week, opensDay: 1, opensTime: "09:00", dueWeek: week, dueDay: 7, dueTime: "23:59" },
      });
});

after(async () => {
  await db?.$disconnect();
  await socket?.stop();
  await pg?.close();
});

test("paying for the trial opens the office at once, self-paced, for 7 days", async () => {
  const who = await onTrial();
  assert.equal(await hasInternshipWorkspaceAccess(who.id), true);
  const status = await getInternshipAccessStatus(who.id);
  assert.equal(status.acceptanceFeePaid, true);
  assert.equal(status.needsLearningModeChoice, false);
  assert.equal(status.trial?.status, "active");
  assert.equal(status.trial?.balance, 14010);
  const days = (new Date(status.trial!.endsAt).getTime() - Date.now()) / DAY;
  assert.ok(days > 6.99 && days <= 7);
  assert.equal((await getInternTaskContext(who.id))?.id, who.applicationId);
  assert.equal(await db.internshipTask.count({ where: { applicationId: who.applicationId } }), 8);
});

test("a repeated webhook doesn't restart the 7 days", async () => {
  const who = await onTrial();
  const before = await db.internshipTrial.findUniqueOrThrow({ where: { applicationId: who.applicationId } });
  assert.equal((await settleTrialPayment(transaction(who.applicationId))).ok, true);
  const now = await db.internshipTrial.findUniqueOrThrow({ where: { applicationId: who.applicationId } });
  assert.equal(now.endsAt?.getTime(), before.endsAt?.getTime());
});

test("a wrong amount, purpose or someone else's reference starts nothing", async () => {
  const who = await applicant();
  await db.internshipTrial.create({ data: { applicationId: who.applicationId, reference: `trial_${who.applicationId}_1_a`, amount: 990 } });
  for (const over of [
    { amount: 100 },
    { currency: "USD" },
    { status: "failed" },
    { reference: "trial_other_1_a" },
    { metadata: { applicationId: who.applicationId, purpose: "internship_acceptance_fee" } },
  ])
    assert.equal((await settleTrialPayment(transaction(who.applicationId, over))).ok, false);
  assert.equal(await hasInternshipWorkspaceAccess(who.id), false);
});

test("finishing Week 2 locks the trial before the 7 days are up", async () => {
  const who = await onTrial();
  await submit(who, 1);
  assert.equal(await hasInternshipWorkspaceAccess(who.id), true);
  await submit(who, 2);
  assert.equal(await hasInternshipWorkspaceAccess(who.id), false);
  assert.equal(await getInternTaskContext(who.id), null);
  assert.equal(await internshipWorkspaceRedirect(who.id), "/internship/payment");
  const status = await getInternshipAccessStatus(who.id);
  assert.equal(status.acceptanceFeePaid, false);
  assert.equal(status.acceptanceFeeAmount, 14010);
  assert.equal(status.trial?.status, "ended");
});

test("7 days up locks it; paying the balance opens it again with the work kept", async () => {
  const who = await onTrial();
  await submit(who, 1);
  await db.internshipTrial.update({ where: { applicationId: who.applicationId }, data: { endsAt: new Date(Date.now() - 1000) } });
  assert.equal(await hasInternshipWorkspaceAccess(who.id), false);
  assert.equal(await trialCredit(who.id), 990);
  await payInFull(who.applicationId);
  assert.equal(await hasInternshipWorkspaceAccess(who.id), true);
  assert.equal((await getInternshipAccessStatus(who.id)).trial, null);
  assert.equal(await db.taskSubmission.count({ where: { userId: who.id } }), 2);
  assert.equal(await trialCredit(who.id), 0);
});

test("no certificate, no cohort and no change of track during a trial", async () => {
  const who = await onTrial();
  for (const task of await db.internshipTask.findMany({ where: { applicationId: who.applicationId } }))
    await db.taskSubmission.create({ data: { taskId: task.id, userId: who.id, content: "x", status: "ACCEPTED", score: 100 } });
  assert.equal((await checkCertificate((await getCurrentApplication(who.id))!)).eligible, false);

  const other = await onTrial();
  assert.equal((await switchToCohort(other.id)).ok, false);
  assert.ok("error" in (await chooseApplicationLevel(other.id, otherProgramId, levelId)));
});

test("one trial each, and never after paying", async () => {
  const program = { excludeFromSelfPacedAndPools: false };
  const fresh = await applicant();
  const application = { studentId: fresh.id, promotedFromId: null, program };
  assert.equal(await canStartTrial(application, 15000), true);
  assert.equal(await canStartTrial({ ...application, promotedFromId: "a" }, 15000), false);
  assert.equal(await canStartTrial({ ...application, program: { excludeFromSelfPacedAndPools: true } }, 100000), false);
  assert.equal(await canStartTrial({ ...application, studentId: (await onTrial()).id }, 15000), false);
  await payInFull(fresh.applicationId);
  assert.equal(await canStartTrial(application, 15000), false);
});

test("a refunded trial closes and takes nothing off the fee", async () => {
  const who = await onTrial();
  assert.equal(await refundTrial(`trial_${who.applicationId}_1_a`), true);
  assert.equal(await hasInternshipWorkspaceAccess(who.id), false);
  assert.equal(await trialCredit(who.id), 0);
  assert.equal(await refundTrial("acceptance_x"), false);
});
