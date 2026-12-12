import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { config, parse } from "dotenv";

// The Affiliate Program against a real database: attribution through an
// existing /invite/<code> link, the checkout split (global percentage,
// per-affiliate override, changes, deactivation, self-referral, no
// referral), recording commissions from Paystack's verify response
// (once, even when repeated), refund reversal, and the cash-out balance.
// Paystack itself isn't called: verify responses are given as Paystack
// returns them. Uses the DEVELOPMENT project (.env.dev-db), never live;
// everything it creates is deleted afterwards.
//
//   AFFILIATE_DB_TEST=1 npx tsx --test tests/affiliates.db.test.ts

const enabled = process.env.AFFILIATE_DB_TEST === "1";
if (enabled) {
  config({ path: process.env.DB_TEST_ENV ?? ".env.dev-db", quiet: true, override: true });
  // The live Supabase project, by its project ref (postgres.<ref>@...).
  const local = parse(readFileSync(".env.local"));
  const projectOf = (url?: string) => url?.match(/postgres\.([a-z0-9]+)[:@]/)?.[1] ?? url ?? null;
  const live = projectOf(local.LIVE_DIRECT_URL ?? local.DIRECT_URL);
  if (!process.env.DATABASE_URL || !live || projectOf(process.env.DATABASE_URL) === live)
    throw new Error("Refusing to run: this would use the live database. Point it at the development project.");
}
const skip = enabled ? false : "set AFFILIATE_DB_TEST=1 to run against the development database";

const run = randomUUID().slice(0, 8);
const ids = {
  admin: randomUUID(),
  legacy: randomUUID(), // an affiliate from before automatic payouts
  creator: randomUUID(), // on automatic payouts
  paused: randomUUID(),
  buyers: [] as string[],
  programId: "",
  levelId: "",
  originalPercent: 0,
};

async function load() {
  const { PrismaClient } = await import("../generated/prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  globalThis.__grouhPrismaClient = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
    transactionOptions: { maxWait: 10_000, timeout: 30_000 },
  });
  const { getPrisma } = await import("../lib/prisma");
  const affiliates = await import("../lib/affiliates");
  return { prisma: getPrisma(), a: affiliates };
}
let m: Awaited<ReturnType<typeof load>>;

async function user(id: string, label: string) {
  await m.prisma.user.create({ data: { id, email: `aff-${run}-${label}@example.test`, name: `Test ${label}` } });
  return id;
}

/** A buyer who signed up through an affiliate's link, the way /invite/<code> does it. */
async function buyerVia(code: string, label: string) {
  const buyer = await user(randomUUID(), label);
  ids.buyers.push(buyer);
  const visitor = randomUUID();
  const click = await m.a.recordAffiliateClick(code, visitor);
  assert.ok(click, "the link records the visit");
  const request = { cookies: { get: (name: string) => (name === m.a.AFFILIATE_CLICK_COOKIE ? { value: click.id } : undefined) } };
  await m.a.recordAffiliateRegistration(request as never, buyer);
  return buyer;
}

/** Checkout then payment, as initialize + verify do. Returns the payment id. */
async function pay(buyer: string, naira: number, verified?: (reference: string, charge: number | undefined) => Record<string, unknown>) {
  const amountKobo = naira * 100;
  const split = await m.a.checkoutAffiliateSplit(buyer, amountKobo);
  const reference = `acceptance_test_${run}_${randomUUID().slice(0, 6)}`;
  const application = await m.prisma.internshipApplication.upsert({
    where: { studentId_programId_levelId: { studentId: buyer, programId: ids.programId, levelId: ids.levelId } },
    create: { studentId: buyer, programId: ids.programId, levelId: ids.levelId },
    update: {},
  });
  const payment = await m.prisma.internshipPayment.create({
    data: {
      applicationId: application.id,
      reference,
      amount: naira,
      currency: "NGN",
      status: "PAID",
      paidAt: new Date(),
      affiliateSplit: split.snapshot,
    },
  });
  const charge = split.paystack.transaction_charge as number | undefined;
  await m.a.recordAffiliateCommission(payment.id, verified ? (verified(reference, charge) as never) : { status: "success", reference, amount: amountKobo, currency: "NGN" });
  return { split, paymentId: payment.id, reference };
}

/** What Paystack's verify returns for a split payment (fee: local card, 1.5%). */
const splitVerify = (amountKobo: number) => (reference: string, charge: number | undefined) => {
  assert.ok(charge !== undefined, "split payment has a transaction_charge");
  const fee = Math.ceil(amountKobo * 0.015) + (amountKobo >= 250_000 ? 10_000 : 0);
  return {
    status: "success",
    reference,
    amount: amountKobo,
    currency: "NGN",
    fees: fee,
    subaccount: { subaccount_code: `ACCT_test${run}` },
    fees_split: { paystack: fee, integration: charge, subaccount: amountKobo - charge - fee, params: { bearer: "subaccount" } },
  };
};

before(async () => {
  if (!enabled) return;
  m = await load();
  const level = await m.prisma.internshipLevel.findFirstOrThrow({ select: { id: true } });
  const program = await m.prisma.internshipProgram.findFirstOrThrow({ select: { id: true } });
  ids.programId = program.id;
  ids.levelId = level.id;
  ids.originalPercent = (await m.prisma.platformSettings.findUniqueOrThrow({ where: { id: "singleton" } })).affiliateCommissionPercent;
  await user(ids.admin, "admin");
  await user(ids.legacy, "legacy");
  await user(ids.creator, "creator");
  await user(ids.paused, "paused");
  // As the migration leaves existing affiliates: APPROVED, free-text bank
  // details, no subaccount.
  await m.prisma.affiliateProfile.create({
    data: { userId: ids.legacy, code: `L${run}`, bankName: "GTBank", accountNumber: "0123456789", accountName: "Test legacy" },
  });
  await m.prisma.affiliateProfile.create({
    data: {
      userId: ids.creator,
      code: `C${run}`,
      status: "APPROVED",
      bankName: "Test Bank",
      bankCode: "058",
      accountNumber: "0000000001",
      accountName: "Test creator",
      bankVerifiedAt: new Date(),
      subaccountCode: `ACCT_test${run}`,
    },
  });
  await m.prisma.affiliateProfile.create({
    data: { userId: ids.paused, code: `P${run}`, status: "DEACTIVATED", subaccountCode: `ACCT_paused${run}`, bankVerifiedAt: new Date() },
  });
  await m.a.setGlobalAffiliatePercent(30, ids.admin);
});

after(async () => {
  if (!enabled || !m) return;
  const people = [ids.admin, ids.legacy, ids.creator, ids.paused, ...ids.buyers];
  await m.prisma.platformSettings.update({
    where: { id: "singleton" },
    data: { affiliateCommissionPercent: ids.originalPercent, updatedById: null },
  });
  await m.prisma.affiliateAuditLog.deleteMany({ where: { OR: [{ actorId: { in: people } }, { affiliateId: { in: people } }] } });
  const applications = await m.prisma.internshipApplication.findMany({ where: { studentId: { in: people } }, select: { id: true } });
  await m.prisma.affiliateCommission.deleteMany({ where: { affiliateId: { in: people } } });
  await m.prisma.internshipPayment.deleteMany({ where: { applicationId: { in: applications.map((a) => a.id) } } });
  await m.prisma.internshipApplication.deleteMany({ where: { studentId: { in: people } } });
  await m.prisma.notification.deleteMany({ where: { userId: { in: people } } });
  await m.prisma.user.deleteMany({ where: { id: { in: people } } }); // profiles, clicks, referrals cascade
  await m.prisma.$disconnect();
});

test("an existing /invite/<code> link still attributes, and pays the old way until bank details are confirmed", { skip }, async () => {
  const buyer = await buyerVia(`L${run}`, "buyer-legacy");
  const { split, paymentId } = await pay(buyer, 990);
  assert.deepEqual(split.paystack, {}, "no subaccount yet: no split");
  assert.equal(split.snapshot.earns, true);
  assert.equal(split.snapshot.reason, "no_subaccount");
  const commission = await m.prisma.affiliateCommission.findUniqueOrThrow({ where: { internshipPaymentId: paymentId } });
  assert.equal(commission.method, "MANUAL");
  assert.equal(commission.percent, 30);
  assert.equal(commission.amount, 297);
  assert.equal((await m.a.affiliateBalance(ids.legacy)).totalEarned, 297, "in the cash-out balance");
});

test("a payment made before this release (no snapshot) is still caught up by sync", { skip }, async () => {
  const buyer = await buyerVia(`L${run}`, "buyer-old-payment");
  const application = await m.prisma.internshipApplication.create({
    data: { studentId: buyer, programId: ids.programId, levelId: ids.levelId },
  });
  const payment = await m.prisma.internshipPayment.create({
    data: { applicationId: application.id, reference: `acceptance_old_${run}`, amount: 2200, status: "PAID", paidAt: new Date() },
  });
  await m.a.syncAffiliateCommissions(ids.legacy);
  const commission = await m.prisma.affiliateCommission.findUniqueOrThrow({ where: { internshipPaymentId: payment.id } });
  assert.equal(commission.method, "MANUAL");
  assert.equal(commission.amount, 660);
});

test("a referred ₦10,000 payment at 30%: SabiRole keeps ₦7,000, the affiliate gets ₦3,000 less Paystack's fee", { skip }, async () => {
  const buyer = await buyerVia(`C${run}`, "buyer-30");
  const { split, paymentId, reference } = await pay(buyer, 10_000, splitVerify(1_000_000));
  assert.deepEqual(split.paystack, { subaccount: `ACCT_test${run}`, transaction_charge: 700_000, bearer: "subaccount" });
  assert.equal(split.metadata.affiliatePercent, 30);
  assert.equal(split.metadata.affiliateCode, `C${run}`);
  const c = await m.prisma.affiliateCommission.findUniqueOrThrow({ where: { internshipPaymentId: paymentId } });
  assert.equal(c.method, "SPLIT");
  assert.equal(c.percent, 30);
  assert.equal(c.reference, reference);
  assert.equal(c.grossAmountKobo, 1_000_000);
  assert.equal(c.sabiroleShareKobo, 700_000);
  assert.equal(c.paystackFeeKobo, 25_000);
  assert.equal(c.affiliateNetKobo, 275_000);
  assert.equal(c.amount, 3_000);
  assert.equal((await m.a.affiliateBalance(ids.creator)).totalEarned, 0, "split earnings never enter the cash-out balance");
  const totals = await m.a.affiliateSplitTotals(ids.creator);
  assert.equal(totals.netKobo, 275_000);
  // Recording again (webhook after verify) changes nothing.
  await m.a.recordAffiliateCommission(paymentId, splitVerify(1_000_000)(reference, 700_000) as never);
  assert.equal(await m.prisma.affiliateCommission.count({ where: { internshipPaymentId: paymentId } }), 1);
});

test("changing the global percentage to 40% changes the next split, not recorded earnings", { skip }, async () => {
  const before = await m.prisma.affiliateCommission.findMany({ where: { affiliateId: ids.creator }, orderBy: { createdAt: "asc" } });
  await m.a.setGlobalAffiliatePercent(40, ids.admin);
  const buyer = await buyerVia(`C${run}`, "buyer-40");
  const { split } = await pay(buyer, 10_000, splitVerify(1_000_000));
  assert.equal(split.paystack.transaction_charge, 600_000);
  const after = await m.prisma.affiliateCommission.findMany({ where: { id: { in: before.map((c) => c.id) } }, orderBy: { createdAt: "asc" } });
  assert.deepEqual(after, before, "earlier commissions are untouched");
  const log = await m.prisma.affiliateAuditLog.findFirstOrThrow({ where: { action: "GLOBAL_PERCENT", actorId: ids.admin }, orderBy: { createdAt: "desc" } });
  assert.equal(log.oldValue, 30);
  assert.equal(log.newValue, 40);
});

test("a per-affiliate override beats the global percentage, and clearing it falls back", { skip }, async () => {
  await m.a.setAffiliatePercentOverride(ids.creator, 45, ids.admin);
  const one = await pay(await buyerVia(`C${run}`, "buyer-override"), 10_000, splitVerify(1_000_000));
  assert.equal(one.split.paystack.transaction_charge, 550_000);
  assert.equal(one.split.snapshot.percent, 45);
  await m.a.setAffiliatePercentOverride(ids.creator, null, ids.admin);
  const two = await pay(await buyerVia(`C${run}`, "buyer-cleared"), 10_000, splitVerify(1_000_000));
  assert.equal(two.split.paystack.transaction_charge, 600_000, "back to the global 40%");
});

test("invalid percentages are refused", { skip }, async () => {
  for (const bad of [0, 100, -1, 30.5, "30", null, 2])
    await assert.rejects(m.a.setGlobalAffiliatePercent(bad, ids.admin), m.a.AffiliateActionError, `global ${String(bad)}`);
  await assert.rejects(m.a.setAffiliatePercentOverride(ids.creator, 100, ids.admin), m.a.AffiliateActionError);
  assert.equal((await m.a.getAffiliateSettings()).commissionPercent, 40, "unchanged");
});

test("a deactivated or unapproved affiliate's link runs without a split and earns nothing", { skip }, async () => {
  const paused = await pay(await buyerVia(`P${run}`, "buyer-paused"), 10_000);
  assert.deepEqual(paused.split.paystack, {});
  assert.equal(paused.split.snapshot.reason, "not_approved");
  assert.equal(await m.prisma.affiliateCommission.count({ where: { internshipPaymentId: paused.paymentId } }), 0);
  await m.a.syncAffiliateCommissions(ids.paused);
  assert.equal(await m.prisma.affiliateCommission.count({ where: { internshipPaymentId: paused.paymentId } }), 0, "sync doesn't add it later");
});

test("self-referral (the same bank account) runs without a split", { skip }, async () => {
  const buyer = await buyerVia(`C${run}`, "buyer-self");
  await m.prisma.affiliateProfile.create({
    data: { userId: buyer, code: `S${run}`, bankCode: "058", accountNumber: "0000000001", accountName: "Test creator" },
  });
  const { split, paymentId } = await pay(buyer, 10_000);
  assert.deepEqual(split.paystack, {});
  assert.equal(split.snapshot.reason, "self_referral");
  assert.equal(await m.prisma.affiliateCommission.count({ where: { internshipPaymentId: paymentId } }), 0);
});

test("no referral: no split, SabiRole keeps 100%", { skip }, async () => {
  const buyer = await user(randomUUID(), "buyer-direct");
  ids.buyers.push(buyer);
  const split = await m.a.checkoutAffiliateSplit(buyer, 1_000_000);
  assert.deepEqual(split.paystack, {});
  assert.deepEqual(split.metadata, {});
  assert.equal(split.snapshot.reason, "no_referral");
});

test("a refund reverses the commission once", { skip }, async () => {
  const { paymentId, reference } = await pay(await buyerVia(`C${run}`, "buyer-refund"), 10_000, splitVerify(1_000_000));
  const first = await m.a.reverseAffiliateCommissionForReference(reference, "Refunded");
  assert.equal(first.reversed, true);
  const again = await m.a.reverseAffiliateCommissionForReference(reference, "Refunded");
  assert.equal(again.reversed, false);
  const c = await m.prisma.affiliateCommission.findUniqueOrThrow({ where: { internshipPaymentId: paymentId } });
  assert.ok(c.reversedAt);
  const totals = await m.a.affiliateSplitTotals(ids.creator);
  assert.equal(totals.reversedSales, 1);
  const dashboard = await m.a.affiliateDashboard(ids.creator);
  assert.equal(dashboard.sales.find((s) => s.id === c.id)?.settlement, "REVERSED");
});
