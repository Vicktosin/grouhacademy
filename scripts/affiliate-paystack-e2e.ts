// End-to-end check of affiliate split payments against Paystack TEST mode:
// list banks, resolve an account, create a subaccount, then charge test
// cards with and without a split and print what Paystack actually did
// (fees_split) with each transaction reference.
//
//   PAYSTACK_TEST_SECRET_KEY=sk_test_... npx tsx scripts/affiliate-paystack-e2e.ts
//
// Optional: E2E_BANK_CODE and E2E_ACCOUNT_NUMBER for the account to resolve
// and settle the test subaccount to (test mode accepts Paystack's test
// account details; see Paystack's docs). Refuses to run with a live key.
// It never touches the database: the app's own handling of the same
// responses is covered by tests/affiliates.db.test.ts.

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { computeSplit, subaccountPercentageCharge } from "../lib/affiliate-split";

const key = process.env.PAYSTACK_TEST_SECRET_KEY ?? "";
if (!key.startsWith("sk_test_")) {
  console.error("Set PAYSTACK_TEST_SECRET_KEY to a Paystack TEST secret key (sk_test_...). Live keys are refused.");
  process.exit(1);
}

async function paystack<T = Record<string, unknown>>(path: string, body?: unknown, method = body ? "POST" : "GET") {
  const response = await fetch(`https://api.paystack.co${path}`, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json()) as { status: boolean; message: string; data: T };
  if (!json.status) throw new Error(`${method} ${path}: ${json.message}`);
  return json.data;
}

/** Charges Paystack's successful test card (4084...), completing PIN/OTP if asked. */
async function charge(amountKobo: number, split?: { subaccount: string; percent: number }) {
  const reference = `e2e_${Date.now()}_${randomUUID().slice(0, 6)}`;
  const fields = split
    ? {
        subaccount: split.subaccount,
        transaction_charge: computeSplit(amountKobo, split.percent).transactionChargeKobo,
        bearer: "subaccount",
        metadata: { affiliatePercent: split.percent, affiliateSplit: true },
      }
    : {};
  let data = await paystack<{ status: string; reference: string }>("/charge", {
    email: "e2e-buyer@example.test",
    amount: amountKobo,
    currency: "NGN",
    reference,
    card: { number: "4084084084084081", cvv: "408", expiry_month: "12", expiry_year: "30" },
    pin: "0000",
    ...fields,
  });
  if (data.status === "send_otp") data = await paystack("/charge/submit_otp", { otp: "123456", reference });
  if (data.status === "send_pin") data = await paystack("/charge/submit_pin", { pin: "0000", reference });
  const verified = await paystack<{
    status: string;
    amount: number;
    fees: number;
    fees_split: { paystack: number; integration: number; subaccount: number } | null;
    subaccount: { subaccount_code?: string } | null;
  }>(`/transaction/verify/${reference}`);
  return { reference, verified };
}

async function main() {
  const banks = await paystack<Array<{ name: string; code: string }>>("/bank?country=nigeria&currency=NGN&perPage=500");
  assert.ok(banks.length > 10, "bank list loads");
  console.log(`Banks: ${banks.length}`);

  const bankCode = process.env.E2E_BANK_CODE ?? "057";
  const accountNumber = process.env.E2E_ACCOUNT_NUMBER ?? "0000000000";
  const resolved = await paystack<{ account_name: string }>(
    `/bank/resolve?account_number=${accountNumber}&bank_code=${bankCode}`,
  ).catch((error: Error) => ({ account_name: `(resolve failed in test mode: ${error.message})` }));
  console.log(`Resolved ${bankCode}/${accountNumber.slice(-4)}: ${resolved.account_name}`);

  const wrong = await paystack(`/bank/resolve?account_number=1234500000&bank_code=${bankCode}`).then(
    () => "resolved (unexpected)",
    (error: Error) => `refused: ${error.message}`,
  );
  console.log(`Wrong account number: ${wrong}`);

  const subaccount = await paystack<{ subaccount_code: string; percentage_charge: number }>("/subaccount", {
    business_name: `E2E affiliate ${Date.now()}`,
    settlement_bank: bankCode,
    account_number: accountNumber,
    percentage_charge: subaccountPercentageCharge(30),
    settlement_schedule: "auto",
  });
  assert.match(subaccount.subaccount_code, /^ACCT_/);
  assert.equal(Number(subaccount.percentage_charge), 70, "subaccount stores OUR share");
  console.log(`Subaccount: ${subaccount.subaccount_code} (percentage_charge ${subaccount.percentage_charge})`);

  for (const percent of [30, 40]) {
    const { reference, verified } = await charge(1_000_000, { subaccount: subaccount.subaccount_code, percent });
    console.log(`\n${percent}% referral, ₦10,000: ${reference}`, JSON.stringify({ status: verified.status, fees: verified.fees, fees_split: verified.fees_split }));
    assert.equal(verified.status, "success");
    assert.ok(verified.fees_split, "split recorded by Paystack");
    assert.equal(verified.fees_split.integration, 1_000_000 * (100 - percent) / 100, "SabiRole's share");
    assert.equal(verified.fees_split.subaccount + verified.fees_split.paystack, 1_000_000 * percent / 100, "affiliate gross less fee");
  }

  const direct = await charge(1_000_000);
  console.log(`\nNo referral, ₦10,000: ${direct.reference}`, JSON.stringify({ status: direct.verified.status, fees: direct.verified.fees, fees_split: direct.verified.fees_split, subaccount: direct.verified.subaccount }));
  assert.equal(direct.verified.status, "success");
  assert.ok(!direct.verified.subaccount?.subaccount_code, "no split without a referral");
  console.log("\nAll Paystack test-mode checks passed.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
