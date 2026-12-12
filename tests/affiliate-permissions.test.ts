import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// Who can change what in the Affiliate Program, checked in the source:
// commission percentages only from admin API routes (which start with
// requireAdminApi(), see admin-api-guard.test.ts), never from affiliate
// routes or MCP tools; MCP tools never change bank details or move money;
// and Paystack's secret key never reaches browser code.

const root = path.resolve(__dirname, "..");

function files(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".") || name === "generated") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) files(full, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(full);
  }
  return out;
}
const source = [...files(path.join(root, "app")), ...files(path.join(root, "components")), ...files(path.join(root, "lib")), ...files(path.join(root, "mcp-server"))];
const rel = (file: string) => path.relative(root, file).split(path.sep).join("/");

test("only admin API routes change commission percentages", () => {
  const callers = source
    .filter((file) => /\b(setGlobalAffiliatePercent|setAffiliatePercentOverride)\s*\(/.test(readFileSync(file, "utf8")))
    .map(rel)
    .filter((file) => file !== "lib/affiliates.ts");
  assert.deepEqual(callers.sort(), [
    "app/api/admin/internship/affiliates/[id]/route.ts",
    "app/api/admin/internship/affiliates/route.ts",
  ]);
  for (const file of callers) assert.match(readFileSync(path.join(root, file), "utf8"), /requireAdminApi\(\)/);
});

test("affiliates can't set their own percentage", () => {
  for (const file of source.filter((f) => rel(f).startsWith("app/api/affiliate/"))) {
    const text = readFileSync(file, "utf8");
    assert.doesNotMatch(text, /commissionPercentOverride|affiliateCommissionPercent/, rel(file));
  }
});

test("MCP tools don't change percentages or bank details, or move money", () => {
  const text = readFileSync(path.join(root, "mcp-server/tools.ts"), "utf8");
  assert.doesNotMatch(text, /setGlobalAffiliatePercent|setAffiliatePercentOverride|confirmAffiliateBank|updateSubaccountBank|createSubaccount\(/);
  assert.doesNotMatch(text, /affiliateCommissionPercent\s*:/, "no tool writes the global percentage");
  assert.doesNotMatch(text, /affiliateProfile\.(update|updateMany|upsert|create)\(/, "profiles change only through lib/affiliates");
  assert.doesNotMatch(text, /api\.paystack\.co\/transfer/);
  // Account numbers only leave through the mask.
  for (const line of text.split("\n").filter((l) => /accountNumber\s*:/.test(l)))
    assert.match(line, /maskAccountNumber\(/, line.trim());
});

test("Paystack's secret key is only read on the server", () => {
  for (const file of source) {
    const text = readFileSync(file, "utf8");
    if (!text.includes("PAYSTACK_SECRET_KEY")) continue;
    assert.doesNotMatch(text, /^["']use client["']/m, `${rel(file)} is browser code`);
    assert.doesNotMatch(text, /console\.\w+\([^)]*secretKey/, `${rel(file)} logs the key`);
  }
  assert.ok(!source.some((file) => readFileSync(file, "utf8").includes("NEXT_PUBLIC_PAYSTACK_SECRET")));
});
