import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@/generated/prisma/client";
import { markCancelledPayment, markFailedPayments } from "@/lib/payment-trouble";

process.env.PAYSTACK_SECRET_KEY = "test";

type Row = { id: string; reference: string; status: string; updatedAt: Date; userId: string };
const row = (reference: string, over: Partial<Row> = {}): Row => ({ id: reference, reference, status: "PENDING", updatedAt: new Date(), userId: "ada", ...over });

function fake(fees: Row[], trials: Row[] = []) {
  const table = (rows: Row[]) => ({
    findMany: async ({ where }: { where: { status: string; updatedAt: { gt: Date } } }) => rows.filter((r) => r.status === where.status && r.updatedAt > where.updatedAt.gt),
    findFirst: async ({ where }: { where: { reference: string; status: string; application: { studentId: string } } }) =>
      rows.find((r) => r.reference === where.reference && r.status === where.status && r.userId === where.application.studentId) ?? null,
    updateMany: async ({ where, data }: { where: { reference: string; status: string }; data: { status: string } }) => {
      const hit = rows.filter((r) => r.reference === where.reference && r.status === where.status);
      hit.forEach((r) => (r.status = data.status));
      return { count: hit.length };
    },
  });
  return { internshipPayment: table(fees), internshipTrial: table(trials) } as unknown as PrismaClient;
}
const paystack = (says: Record<string, string>) =>
  (async (url: string) => {
    const status = says[decodeURIComponent(String(url).split("/").pop()!)];
    if (!status) throw new Error("offline");
    return Response.json({ status: true, data: { status } });
  }) as unknown as typeof fetch;

test("only payments Paystack calls failed are marked", async () => {
  const fees = [row("a"), row("b"), row("c"), row("d"), row("old", { updatedAt: new Date(Date.now() - 2 * 3600_000) })];
  const trials = [row("t")];
  const marked = await markFailedPayments(fake(fees, trials), paystack({ a: "failed", b: "abandoned", c: "ongoing", t: "failed", old: "failed" }));
  assert.equal(marked, 2);
  assert.deepEqual(fees.map((r) => r.status), ["FAILED", "PENDING", "PENDING", "PENDING", "PENDING"]);
  assert.equal(trials[0].status, "FAILED");
});

test("cancelling: not while money may be on its way, not someone else's, not one already paid", async () => {
  const fees = [row("a"), row("b"), row("c", { status: "PAID" }), row("d")];
  const db = fake(fees);
  const says = paystack({ a: "abandoned", b: "ongoing", c: "abandoned" });
  assert.equal(await markCancelledPayment("a", "someone else", db, says), false);
  assert.equal(await markCancelledPayment("a", "ada", db, says), true);
  for (const reference of ["b", "c", "d"]) assert.equal(await markCancelledPayment(reference, "ada", db, says), false);
  assert.deepEqual(fees.map((r) => r.status), ["CANCELLED", "PENDING", "PAID", "PENDING"]);
});
