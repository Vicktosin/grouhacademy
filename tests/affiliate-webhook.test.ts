import test from "node:test";
import assert from "node:assert/strict";

import {
  handlePaystackWebhookEvent,
  paystackEventKey,
  type WebhookDeps,
} from "../lib/paystack-webhook";

/** Webhook dependencies backed by memory, recording what happened. */
function fakeDeps(verifyResult: Record<string, unknown> | Error = { status: "success", reference: "acceptance_app1_1_x", amount: 99_000, currency: "NGN" }) {
  const events = new Map<string, { processed: boolean }>();
  const log = { settled: 0, after: 0, reversed: [] as string[], verified: 0 };
  const deps: WebhookDeps = {
    async claim(key) {
      const seen = events.get(key);
      if (seen?.processed) return false;
      events.set(key, { processed: false });
      return true;
    },
    async markProcessed(key) {
      events.set(key, { processed: true });
    },
    async verify() {
      log.verified += 1;
      if (verifyResult instanceof Error) throw verifyResult;
      return verifyResult;
    },
    async settle() {
      log.settled += 1;
      return { updatedInternshipPayment: log.settled === 1, reason: log.settled === 1 ? "settled" : "already_settled" };
    },
    async afterInternshipPaid() {
      log.after += 1;
    },
    async reverse(reference) {
      log.reversed.push(reference);
    },
  };
  return { deps, log, events };
}

const charge = {
  event: "charge.success",
  data: { id: 4242, status: "success", reference: "acceptance_app1_1_x", amount: 99_000, currency: "NGN" },
};

test("charge.success is settled from Paystack's verify response, once", async () => {
  const { deps, log } = fakeDeps();
  const first = await handlePaystackWebhookEvent(charge, deps);
  assert.equal(first.status, "settled");
  assert.equal(log.verified, 1);
  assert.equal(log.settled, 1);
  // Paystack redelivers the same event: nothing changes.
  const second = await handlePaystackWebhookEvent(charge, deps);
  assert.equal(second.status, "duplicate");
  assert.equal(log.verified, 1);
  assert.equal(log.settled, 1);
  assert.equal(log.after, 1);
});

test("a failed or abandoned payment never settles", async () => {
  const { deps, log } = fakeDeps({ status: "abandoned", reference: "acceptance_app1_1_x" });
  const result = await handlePaystackWebhookEvent(charge, deps);
  assert.equal(result.status, "not_successful");
  assert.equal(log.settled, 0);

  const failedBody = fakeDeps();
  await handlePaystackWebhookEvent({ event: "charge.success", data: { ...charge.data, status: "failed" } }, failedBody.deps);
  assert.equal(failedBody.log.settled, 0);
  assert.equal(failedBody.log.verified, 0);
});

test("a verify response for another reference is refused", async () => {
  const { deps, log } = fakeDeps({ status: "success", reference: "someone_else" });
  assert.equal((await handlePaystackWebhookEvent(charge, deps)).status, "not_successful");
  assert.equal(log.settled, 0);
});

test("when verify fails the event stays unprocessed so Paystack's retry handles it", async () => {
  const failing = fakeDeps(new Error("network"));
  await assert.rejects(handlePaystackWebhookEvent(charge, failing.deps));
  assert.equal(failing.events.get(paystackEventKey(charge)!)?.processed, false);
  // The retry, with Paystack reachable again, settles it.
  const { deps, log } = fakeDeps();
  await deps.claim(paystackEventKey(charge)!, "charge.success", null); // claimed but unfinished
  assert.equal((await handlePaystackWebhookEvent(charge, deps)).status, "settled");
  assert.equal(log.settled, 1);
});

test("refund.processed reverses the commission once", async () => {
  const refund = {
    event: "refund.processed",
    data: { status: "processed", transaction_reference: "acceptance_app1_1_x", refund_reference: "rf_1", amount: 99_000 },
  };
  const { deps, log } = fakeDeps();
  assert.equal((await handlePaystackWebhookEvent(refund, deps)).status, "reversed");
  assert.equal((await handlePaystackWebhookEvent(refund, deps)).status, "duplicate");
  assert.deepEqual(log.reversed, ["acceptance_app1_1_x"]);
});

test("chargebacks: reversed when the customer wins, kept when we win", async () => {
  const lost = {
    event: "charge.dispute.resolve",
    data: { id: 9, status: "resolved", resolution: "merchant-accepted", refund_amount: 99_000, transaction: { reference: "ref_lost" } },
  };
  const won = {
    event: "charge.dispute.resolve",
    data: { id: 10, status: "resolved", resolution: "declined", refund_amount: 0, transaction: { reference: "ref_won" } },
  };
  const { deps, log } = fakeDeps();
  await handlePaystackWebhookEvent(lost, deps);
  await handlePaystackWebhookEvent(won, deps);
  assert.deepEqual(log.reversed, ["ref_lost"]);
});

test("other events are ignored", async () => {
  const { deps, log } = fakeDeps();
  assert.equal((await handlePaystackWebhookEvent({ event: "transfer.success", data: { id: 1 } }, deps)).status, "ignored");
  assert.equal(log.verified + log.settled + log.reversed.length, 0);
});
