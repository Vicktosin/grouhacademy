import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { agentStage, type StageInput } from "@/lib/agent-lead-stage";

const at = (hour: number) => new Date(Date.UTC(2026, 11, 31, hour));
const NOW = at(12);
const base: StageInput = { createdAt: at(1), levelId: "entry", payment: null, trial: null, attempts: [] };
const pay = (status: string, hour: number) => ({
  status,
  paidAt: status === "PAID" ? at(hour) : null,
  refundedAt: null as Date | null,
  updatedAt: at(hour),
});
const attempt = (status: string, hour: number, levelId = "entry") => ({
  status,
  submittedAt: at(hour),
  createdAt: at(hour),
  assessment: { levelId },
});
const stage = (over: Partial<StageInput>) => agentStage({ ...base, ...over }, NOW);

test("a new registration", () => {
  assert.deepEqual(stage({}), { stage: "APPLIED", since: at(1) });
  assert.equal(stage({ attempts: [attempt("IN_PROGRESS", 2)] })?.stage, "APPLIED");
});

test("assessment results: a pass wins over a later fail, other levels don't count", () => {
  assert.deepEqual(stage({ attempts: [attempt("FAILED", 3)] }), { stage: "FAILED", since: at(3) });
  assert.deepEqual(stage({ attempts: [attempt("FAILED", 4), attempt("PASSED", 3)] }), { stage: "PASSED_UNPAID", since: at(3) });
  assert.equal(stage({ attempts: [attempt("PASSED", 3, "advanced")] })?.stage, "APPLIED");
});

test("payment beats everything before it", () => {
  const attempts = [attempt("PASSED", 3)];
  assert.equal(stage({ attempts, payment: pay("PENDING", 5) })?.stage, "PAYMENT_STARTED");
  assert.deepEqual(stage({ attempts, payment: pay("PAID", 6) }), { stage: "PAID", since: at(6) });
});

test("a payment that failed or was cancelled, until they try again or it goes through", () => {
  for (const status of ["FAILED", "CANCELLED"]) {
    assert.deepEqual(stage({ payment: pay(status, 5) }), { stage: "PAYMENT_FAILED", since: at(5) });
    assert.equal(stage({ trial: { ...pay(status, 5), endsAt: null, completedAt: null } })?.stage, "PAYMENT_FAILED");
    assert.equal(stage({ payment: pay(status, 5), trial: { ...pay("PENDING", 6), endsAt: null, completedAt: null } })?.stage, "PAYMENT_STARTED");
  }
});

test("trial: started, running, ended by time or by finishing", () => {
  const trial = (over: object) => ({ ...pay("PAID", 2), endsAt: at(20), completedAt: null, ...over });
  assert.equal(stage({ trial: { ...pay("PENDING", 2), endsAt: null, completedAt: null } })?.stage, "PAYMENT_STARTED");
  assert.equal(stage({ trial: trial({}) })?.stage, "TRIAL");
  assert.deepEqual(stage({ trial: trial({ endsAt: at(10) }) }), { stage: "TRIAL_ENDED", since: at(10) });
  assert.deepEqual(stage({ trial: trial({ completedAt: at(9) }) }), { stage: "TRIAL_ENDED", since: at(9) });
  // The balance was opened but not paid: still the trial that ended.
  assert.equal(stage({ trial: trial({ endsAt: at(10) }), payment: pay("PENDING", 11) })?.stage, "TRIAL_ENDED");
  assert.equal(stage({ trial: trial({}), payment: pay("PAID", 11) })?.stage, "PAID");
});

test("refunds are left alone", () => {
  assert.equal(stage({ payment: { ...pay("PAID", 5), refundedAt: at(6) } }), null);
});

test("every agent endpoint checks the key first", () => {
  for (const file of ["leads/route.ts", "catalog/route.ts", "card/route.tsx"]) {
    const source = readFileSync(`app/api/agent/${file}`, "utf8");
    const handlers = source.split(/export async function (?:GET|POST)/).slice(1);
    assert.ok(handlers.length > 0);
    for (const body of handlers)
      assert.match(body, /^\(request: Request\) \{\s+const refused = refuseAgent\(request\);\s+if \(refused\) return refused;/);
  }
});
