import test from "node:test";
import assert from "node:assert/strict";

import {
  computeSplit,
  maskAccountNumber,
  readFeesSplit,
  splitCoversFee,
  subaccountPercentageCharge,
  validateAffiliatePercent,
  worstCasePaystackFeeKobo,
} from "../lib/affiliate-split";

// Paystack's percentage_charge and transaction_charge are both what the MAIN
// account (SabiRole) keeps. These lock the direction in: reversing either
// would pay affiliates our share.

test("percentage_charge is SabiRole's share, not the affiliate's", () => {
  assert.equal(subaccountPercentageCharge(30), 70);
  assert.equal(subaccountPercentageCharge(40), 60);
  assert.equal(subaccountPercentageCharge(50), 50);
  assert.throws(() => subaccountPercentageCharge(0));
  assert.throws(() => subaccountPercentageCharge(100));
  assert.throws(() => subaccountPercentageCharge(30.5));
});

test("at 30%, a ₦10,000 payment keeps ₦7,000 for SabiRole and ₦3,000 gross for the affiliate", () => {
  const split = computeSplit(1_000_000, 30);
  assert.equal(split.transactionChargeKobo, 700_000); // ours, sent as transaction_charge
  assert.equal(split.affiliateGrossKobo, 300_000); // Paystack's fee comes out of this
  assert.equal(split.transactionChargeKobo + split.affiliateGrossKobo, 1_000_000);
});

test("a new percentage changes the next split with no subaccount update", () => {
  assert.equal(computeSplit(1_000_000, 40).transactionChargeKobo, 600_000);
  assert.equal(computeSplit(1_000_000, 40).affiliateGrossKobo, 400_000);
});

test("rounding: whole kobo, affiliate share rounded down, always adds up", () => {
  for (const [amount, percent] of [[99_000, 30], [99_001, 33], [241_000, 50], [1, 1], [220_000, 7]] as const) {
    const split = computeSplit(amount, percent);
    assert.ok(Number.isInteger(split.transactionChargeKobo) && Number.isInteger(split.affiliateGrossKobo));
    assert.equal(split.transactionChargeKobo + split.affiliateGrossKobo, amount);
    assert.equal(split.affiliateGrossKobo, Math.floor((amount * percent) / 100));
  }
  // ₦990 at 30%: ₦297 to the affiliate, ₦693 to SabiRole.
  assert.deepEqual(
    { ...computeSplit(99_000, 30) },
    { affiliatePercent: 30, affiliateGrossKobo: 29_700, transactionChargeKobo: 69_300 },
  );
  assert.throws(() => computeSplit(0, 30));
  assert.throws(() => computeSplit(100.5, 30));
});

test("worst-case Paystack fee: local 1.5% + ₦100 (waived under ₦2,500, capped ₦2,000) vs international 3.9% + ₦100", () => {
  assert.equal(worstCasePaystackFeeKobo(1_000_000), 39_000 + 10_000); // ₦10,000: international ₦490
  assert.equal(worstCasePaystackFeeKobo(99_000), Math.ceil(99_000 * 0.039) + 10_000);
  assert.ok(worstCasePaystackFeeKobo(100_000_000) >= 200_000);
});

test("a split is only used when the affiliate's share covers the fee", () => {
  assert.equal(splitCoversFee(99_000, 30), true); // ₦297 share vs ≈₦139 fee
  assert.equal(splitCoversFee(99_000, 10), false); // ₦99 share can't bear it
  assert.equal(splitCoversFee(1_000_000, 4), false); // ₦400 share vs ₦490 worst-case fee
  assert.equal(splitCoversFee(1_000_000, 5), true); // ₦500 covers ₦490 + ₦1 left
});

test("admin percentage validation", () => {
  const fees = [990, 2200, 4820];
  assert.equal(validateAffiliatePercent(30, fees), null);
  assert.equal(validateAffiliatePercent(50, fees), null);
  assert.match(validateAffiliatePercent(0, fees) ?? "", /more than 0%/);
  assert.match(validateAffiliatePercent(100, fees) ?? "", /less than 100%/);
  assert.match(validateAffiliatePercent(-5, fees) ?? "", /more than 0%/);
  assert.match(validateAffiliatePercent(30.5, fees) ?? "", /whole percentage/);
  assert.match(validateAffiliatePercent("30", fees) ?? "", /whole percentage/);
  assert.match(validateAffiliatePercent(null, fees) ?? "", /whole percentage/);
  assert.match(validateAffiliatePercent(Number.NaN, fees) ?? "", /whole percentage/);
  // Too small to bear Paystack's fee on the ₦990 fee.
  assert.match(validateAffiliatePercent(10, fees) ?? "", /₦990.*Paystack's fee/);
  assert.equal(validateAffiliatePercent(10, [10_000]), null);
});

test("account numbers are masked to the last 4 digits", () => {
  assert.equal(maskAccountNumber("0123456789"), "******6789");
  assert.equal(maskAccountNumber(null), null);
  assert.equal(maskAccountNumber("12"), "****");
});

test("reads the shares Paystack applied from a verify response", () => {
  const verified = {
    amount: 1_000_000,
    fees: 15_000,
    subaccount: { subaccount_code: "ACCT_test123" },
    fees_split: {
      paystack: 15_000,
      integration: 700_000,
      subaccount: 285_000,
      params: { bearer: "subaccount", transaction_charge: "700000", percentage_charge: "70" },
    },
  };
  assert.deepEqual(readFeesSplit(verified), {
    subaccountCode: "ACCT_test123",
    grossAmountKobo: 1_000_000,
    paystackFeeKobo: 15_000,
    sabiroleShareKobo: 700_000,
    affiliateNetKobo: 285_000,
  });
  // Affiliate's net = their 30% gross less the fee they bear.
  const shares = readFeesSplit(verified)!;
  assert.equal(shares.affiliateNetKobo + shares.paystackFeeKobo, 300_000);
  assert.equal(readFeesSplit({ amount: 1_000_000, fees: 15_000 }), null); // not split
});
