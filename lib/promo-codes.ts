// Promo codes for the internship acceptance fee. Checked on the server only
// (the payment routes); don't import this from a client component, or the
// codes would ship to every visitor's browser.

type PromoCode = {
  /** How the code is written when shown back to the applicant. */
  code: string;
  /** What they pay instead of the usual acceptance fee, in naira. */
  acceptanceFee: number;
};

const PROMO_CODES: PromoCode[] = [
  { code: "NYSC Scholarship", acceptanceFee: 990 },
];

/** Capitals, spaces and punctuation don't matter: "nysc-scholarship" works. */
function normalise(code: string) {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * The fee an applicant pays with a promo code. Codes are for joining an
 * internship: not for moving up a level, nor for the Special Class.
 */
export function applyPromoCode(
  input: string,
  application: {
    promotedFromId: string | null;
    program: { excludeFromSelfPacedAndPools: boolean };
  },
  usualFee: number,
): { code: string; acceptanceFee: number } | { error: string } {
  const entered = normalise(input);
  const promo = PROMO_CODES.find((item) => normalise(item.code) === entered);
  if (!promo)
    return { error: "That promo code isn't valid. Check it and try again." };
  if (
    application.promotedFromId ||
    application.program.excludeFromSelfPacedAndPools
  )
    return { error: "This promo code can't be used for this payment." };
  return {
    code: promo.code,
    acceptanceFee: Math.min(promo.acceptanceFee, usualFee),
  };
}
