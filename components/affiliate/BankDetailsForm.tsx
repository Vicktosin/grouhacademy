"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";

// Bank details for the Affiliate Program: pick the bank from Paystack's
// list, enter the account number, look it up, and confirm the name the
// bank returns is yours. Nothing is saved until it's confirmed, because
// money sent to a wrong account can't be recovered.

export type ConfirmedBank = { bankCode: string; accountNumber: string; accountName: string };
type Bank = { name: string; code: string };

const input =
  "mt-1 block w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-normal outline-none focus:border-[#5FBB46] focus:ring-4 focus:ring-[#5FBB46]/15";

export default function BankDetailsForm({
  submitLabel,
  busy,
  onConfirmed,
}: {
  submitLabel: string;
  busy: boolean;
  /** Called with the confirmed details when the person submits. */
  onConfirmed: (bank: ConfirmedBank) => void;
}) {
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [bankCode, setBankCode] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [looking, setLooking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<{ accountName: string; key: string } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const key = `${bankCode}:${accountNumber}`;
  const current = resolved?.key === key ? resolved : null;

  useEffect(() => {
    let active = true;
    fetch("/api/affiliate/banks", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!active) return;
        if (!response.ok || !Array.isArray(body?.banks)) {
          setLoadError(body?.error ?? "We couldn't load the list of banks. Please refresh.");
          return;
        }
        setBanks(body.banks);
      })
      .catch(() => active && setLoadError("We couldn't load the list of banks. Check your connection and refresh."));
    return () => {
      active = false;
    };
  }, []);

  async function lookUp() {
    setLooking(true);
    setLookupError(null);
    setConfirmed(false);
    const response = await fetch("/api/affiliate/resolve-account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bankCode, accountNumber }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    setLooking(false);
    if (!response?.ok || typeof body?.accountName !== "string") {
      setResolved(null);
      setLookupError(body?.error ?? "We couldn't look up that account. Check your connection and try again.");
      return;
    }
    setResolved({ accountName: body.accountName, key });
  }

  const canLookUp = Boolean(bankCode) && /^\d{10}$/.test(accountNumber) && !looking;

  return (
    <div className="space-y-4">
      {loadError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{loadError}</p>}
      <label className="block text-xs font-semibold">
        Bank
        <select
          required
          value={bankCode}
          disabled={!banks}
          onChange={(event) => setBankCode(event.target.value)}
          className={input}
        >
          <option value="">{banks ? "Choose your bank" : "Loading banks…"}</option>
          {banks?.map((bank) => (
            <option key={bank.code} value={bank.code}>
              {bank.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-semibold">
        Account number
        <input
          required
          inputMode="numeric"
          autoComplete="off"
          pattern="\d{10}"
          maxLength={10}
          value={accountNumber}
          onChange={(event) => setAccountNumber(event.target.value.replace(/\D/g, ""))}
          placeholder="10 digits"
          className={input}
        />
      </label>

      {!current ? (
        <button
          type="button"
          disabled={!canLookUp}
          onClick={() => void lookUp()}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#1C1D52] px-4 py-3 text-sm font-semibold text-[#1C1D52] disabled:opacity-50"
        >
          {looking && <Loader2 className="h-4 w-4 animate-spin" />}
          {looking ? "Looking up your account…" : "Look up account name"}
        </button>
      ) : (
        <div className="rounded-xl bg-[#f3f6fb] p-4">
          <p className="text-xs text-slate-500">The bank says this account belongs to</p>
          <p className="mt-1 text-base font-bold text-[#1C1D52]">{current.accountName}</p>
          <label className="mt-3 flex items-start gap-2 text-xs font-semibold text-[#1C1D52]">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#5FBB46]"
            />
            Yes, this is my account. If it isn&apos;t, change the details above.
          </label>
        </div>
      )}
      {lookupError && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700">{lookupError}</p>}

      <button
        type="button"
        disabled={busy || !current || !confirmed}
        onClick={() => current && onConfirmed({ bankCode, accountNumber, accountName: current.accountName })}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C1D52] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
        {submitLabel}
      </button>
    </div>
  );
}
