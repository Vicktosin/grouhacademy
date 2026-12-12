// The arithmetic of an affiliate split payment, kept free of the database
// and network so tests can lock it in (tests/affiliate-split.test.ts).
//
// Paystack terms (https://paystack.com/docs/payments/split-payments):
// - transaction_charge (kobo, per payment) is what the MAIN account keeps;
//   the subaccount gets the rest. It overrides the subaccount's stored
//   percentage_charge for that payment.
// - percentage_charge (on the subaccount) is ALSO the main account's share,
//   not the subaccount's. Getting either backwards pays the affiliate our
//   share.
// - bearer "subaccount": Paystack's fee comes out of the affiliate's share,
//   and the payment fails if that share can't cover the fee.

/** Whole percentages only, as the admin setting has always been. */
export const MIN_AFFILIATE_PERCENT = 1;
export const MAX_AFFILIATE_PERCENT = 99;

/**
 * The subaccount's percentage_charge: SabiRole's (the main account's)
 * share, i.e. 100 minus the affiliate's. 30% to the affiliate -> 70.
 */
export function subaccountPercentageCharge(affiliatePercent: number) {
  assertPercent(affiliatePercent);
  return 100 - affiliatePercent;
}

/**
 * The split for one payment. The affiliate's gross share is rounded down to
 * whole kobo and SabiRole keeps the remainder, so the two always add up to
 * the amount. At 30% of 1,000,000 kobo: transactionChargeKobo 700,000 (ours)
 * and affiliateGrossKobo 300,000 (Paystack's fee then comes out of that).
 */
export function computeSplit(amountKobo: number, affiliatePercent: number) {
  if (!Number.isInteger(amountKobo) || amountKobo <= 0)
    throw new Error("The amount must be a positive whole number of kobo.");
  assertPercent(affiliatePercent);
  const affiliateGrossKobo = Math.floor((amountKobo * affiliatePercent) / 100);
  return {
    affiliatePercent,
    affiliateGrossKobo,
    transactionChargeKobo: amountKobo - affiliateGrossKobo,
  };
}

/**
 * Paystack's fee on a Nigerian payment, at its worst: an international card
 * (3.9% + ₦100) costs more than a local one (1.5% + ₦100, the ₦100 waived
 * under ₦2,500, capped at ₦2,000). We don't know the card at checkout, so
 * splits are only used when the affiliate's share covers the worst case.
 */
export function worstCasePaystackFeeKobo(amountKobo: number) {
  const local = Math.min(
    Math.ceil(amountKobo * 0.015) + (amountKobo >= 250_000 ? 10_000 : 0),
    200_000,
  );
  const international = Math.ceil(amountKobo * 0.039) + 10_000;
  return Math.max(local, international);
}

/** At least ₦1 has to be left for the affiliate once the fee is taken. */
const MIN_NET_KOBO = 100;

export function splitCoversFee(amountKobo: number, affiliatePercent: number) {
  const { affiliateGrossKobo } = computeSplit(amountKobo, affiliatePercent);
  return affiliateGrossKobo >= worstCasePaystackFeeKobo(amountKobo) + MIN_NET_KOBO;
}

function assertPercent(percent: number) {
  if (
    !Number.isInteger(percent) ||
    percent < MIN_AFFILIATE_PERCENT ||
    percent > MAX_AFFILIATE_PERCENT
  )
    throw new Error("The affiliate percentage must be a whole number from 1 to 99.");
}

/**
 * Checks an admin's new percentage (global or one affiliate's). It must be
 * a whole number from 1 to 99, and on every fee we charge today the
 * affiliate's share must still cover Paystack's fee. Returns an error
 * message, or null when it's fine.
 */
export function validateAffiliatePercent(value: unknown, feesNaira: number[]) {
  if (typeof value !== "number" || !Number.isInteger(value))
    return "Enter the commission as a whole percentage.";
  if (value < MIN_AFFILIATE_PERCENT || value > MAX_AFFILIATE_PERCENT)
    return "The commission must be more than 0% and less than 100%.";
  const tooSmall = feesNaira
    .filter((fee) => Number.isInteger(fee) && fee > 0)
    .filter((fee) => !splitCoversFee(fee * 100, value));
  if (tooSmall.length) {
    const smallest = Math.min(...tooSmall);
    return `At ${value}%, the affiliate's share of a ₦${smallest.toLocaleString("en-NG")} payment can't cover Paystack's fee. Choose a higher percentage.`;
  }
  return null;
}

/** 0123456789 -> ******6789. Full account numbers never leave admin screens. */
export function maskAccountNumber(accountNumber: string | null | undefined) {
  if (!accountNumber) return null;
  const digits = accountNumber.replace(/\s/g, "");
  return digits.length <= 4 ? "****" : `${"*".repeat(digits.length - 4)}${digits.slice(-4)}`;
}

/**
 * The shares Paystack actually applied, read from a verify response
 * (data.fees_split, data.fees). Null when the payment wasn't split.
 */
export function readFeesSplit(verified: {
  amount?: unknown;
  fees?: unknown;
  fees_split?: unknown;
  subaccount?: unknown;
}) {
  const split = verified.fees_split as
    | { paystack?: unknown; integration?: unknown; subaccount?: unknown }
    | null
    | undefined;
  const subaccount = verified.subaccount as { subaccount_code?: unknown } | null | undefined;
  const code = typeof subaccount?.subaccount_code === "string" ? subaccount.subaccount_code : null;
  const num = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
  const gross = num(verified.amount);
  const fee = num(split?.paystack) ?? num(verified.fees);
  const sabirole = num(split?.integration);
  const affiliateNet = num(split?.subaccount);
  if (!code || gross === null || fee === null || sabirole === null || affiliateNet === null)
    return null;
  return {
    subaccountCode: code,
    grossAmountKobo: gross,
    paystackFeeKobo: fee,
    sabiroleShareKobo: sabirole,
    affiliateNetKobo: affiliateNet,
  };
}
