// Server-side Paystack API calls. PAYSTACK_SECRET_KEY is only ever read
// here and in the payment routes: never sent to the browser, logged, or
// returned from an API or MCP tool.

const PAYSTACK = "https://api.paystack.co";

export class PaystackError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "PaystackError";
  }
}

export function paystackConfigured() {
  return Boolean(process.env.PAYSTACK_SECRET_KEY);
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) throw new PaystackError("Paystack is not configured.", 503);
  const response = await fetch(`${PAYSTACK}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(20_000),
  });
  const body = (await response.json().catch(() => null)) as
    | { status?: boolean; message?: string; data?: unknown }
    | null;
  if (!response.ok || !body?.status)
    throw new PaystackError(
      typeof body?.message === "string" ? body.message : "Paystack request failed.",
      response.status,
    );
  return body.data as T;
}

export type PaystackBank = { name: string; code: string };

let bankCache: { at: number; banks: PaystackBank[] } | null = null;
const BANK_CACHE_MS = 6 * 60 * 60 * 1000;

/** Nigerian banks Paystack can settle to (GET /bank), cached for 6 hours. */
export async function listBanks(): Promise<PaystackBank[]> {
  if (bankCache && Date.now() - bankCache.at < BANK_CACHE_MS) return bankCache.banks;
  const rows = await call<Array<{ name?: unknown; code?: unknown; active?: unknown; is_deleted?: unknown }>>(
    "/bank?country=nigeria&currency=NGN&perPage=500",
  );
  const seen = new Set<string>();
  const banks = rows
    .filter((row) => typeof row.name === "string" && typeof row.code === "string")
    .filter((row) => row.active !== false && row.is_deleted !== true)
    .map((row) => ({ name: (row.name as string).trim(), code: row.code as string }))
    .filter((bank) => (seen.has(bank.code) ? false : (seen.add(bank.code), true)))
    .sort((a, b) => a.name.localeCompare(b.name));
  bankCache = { at: Date.now(), banks };
  return banks;
}

export async function findBank(code: string) {
  return (await listBanks()).find((bank) => bank.code === code) ?? null;
}

/** The name on a bank account (GET /bank/resolve). Throws when it can't be found. */
export async function resolveAccount(accountNumber: string, bankCode: string) {
  const data = await call<{ account_name?: unknown; account_number?: unknown }>(
    `/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
  );
  if (typeof data.account_name !== "string" || !data.account_name.trim())
    throw new PaystackError("Paystack could not find that account.", 422);
  return { accountName: data.account_name.trim(), accountNumber };
}

/**
 * A settlement record on OUR Paystack account for an affiliate's bank
 * (POST /subaccount). percentage_charge is OUR share (see lib/affiliate-split).
 */
export async function createSubaccount(input: {
  businessName: string;
  bankCode: string;
  accountNumber: string;
  percentageCharge: number;
  email?: string;
}) {
  const data = await call<{ subaccount_code?: unknown }>("/subaccount", {
    method: "POST",
    body: JSON.stringify({
      business_name: input.businessName.slice(0, 100),
      settlement_bank: input.bankCode,
      account_number: input.accountNumber,
      percentage_charge: input.percentageCharge,
      settlement_schedule: "auto",
      ...(input.email ? { primary_contact_email: input.email } : {}),
    }),
  });
  if (typeof data.subaccount_code !== "string" || !data.subaccount_code.startsWith("ACCT_"))
    throw new PaystackError("Paystack did not return a subaccount code.", 502);
  return data.subaccount_code;
}

/** New bank details for an existing subaccount (PUT /subaccount/:code). */
export async function updateSubaccountBank(
  code: string,
  input: { bankCode: string; accountNumber: string; businessName: string },
) {
  await call(`/subaccount/${encodeURIComponent(code)}`, {
    method: "PUT",
    body: JSON.stringify({
      business_name: input.businessName.slice(0, 100),
      settlement_bank: input.bankCode,
      account_number: input.accountNumber,
    }),
  });
}

export type PaystackTransaction = {
  id?: number;
  status?: string;
  reference?: string;
  amount?: number;
  currency?: string;
  fees?: number;
  fees_split?: unknown;
  subaccount?: unknown;
  metadata?: Record<string, unknown> | string | null;
  customer?: { email?: string } | null;
};

/** GET /transaction/verify/:reference. */
export async function verifyTransaction(reference: string) {
  const data = await call<PaystackTransaction>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
  // Paystack returns metadata as a string when it was sent as one.
  if (typeof data.metadata === "string") {
    try {
      data.metadata = JSON.parse(data.metadata) as Record<string, unknown>;
    } catch {
      data.metadata = null;
    }
  }
  return data;
}
