import assert from "node:assert/strict";
import test from "node:test";

import { applyPromoCode } from "../lib/promo-codes";

const joining = {
  promotedFromId: null,
  program: { excludeFromSelfPacedAndPools: false },
};

test("NYSC Scholarship brings the fee to 990, however it is typed", () => {
  for (const code of ["NYSC Scholarship", "nysc scholarship", " NYSCSCHOLARSHIP ", "nysc-scholarship"])
    assert.deepEqual(applyPromoCode(code, joining, 15000), {
      code: "NYSC Scholarship",
      acceptanceFee: 990,
    });
});

test("a wrong or partial code is refused", () => {
  for (const code of ["", "NYSC", "Scholarship", "NYSC Scholarship 2"])
    assert.ok("error" in applyPromoCode(code, joining, 15000));
});

test("a code never raises the fee", () => {
  assert.deepEqual(applyPromoCode("NYSC Scholarship", joining, 500), {
    code: "NYSC Scholarship",
    acceptanceFee: 500,
  });
});

test("not for moving up a level or the Special Class", () => {
  assert.ok("error" in applyPromoCode("NYSC Scholarship", { ...joining, promotedFromId: "a1" }, 15000));
  assert.ok(
    "error" in
      applyPromoCode(
        "NYSC Scholarship",
        { promotedFromId: null, program: { excludeFromSelfPacedAndPools: true } },
        100000,
      ),
  );
});
