"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSiteUrl } from "@/lib/site-url";

// Sign-up for creators who don't have a SabiRole account yet. After this
// they apply (channel and bank details) inside the affiliate app, and an
// admin approves them. Interns already have an account and just sign in.

export default function AffiliateJoinPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkEmail, setCheckEmail] = useState(false);

  // Already signed in: straight to the application.
  useEffect(() => {
    createSupabaseBrowserClient()
      .auth.getUser()
      .then(({ data }) => {
        if (data.user) router.replace("/affiliate");
      })
      .catch(() => undefined);
  }, [router]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) return setError("Enter your full name.");
    if (form.password.length < 8) return setError("Use a password of at least 8 characters.");
    if (form.password !== form.confirm) return setError("Passwords do not match.");
    if (!agreed) return setError("Please accept the terms and privacy policy to continue.");
    setBusy(true);
    const { data, error: signUpError } = await createSupabaseBrowserClient()
      .auth.signUp({
        email: form.email.trim(),
        password: form.password,
        options: {
          data: { full_name: form.name.trim() },
          emailRedirectTo: `${getSiteUrl()}/affiliate/login`,
        },
      })
      .catch(() => ({ data: null, error: { message: "Check your connection and try again." } }));
    if (signUpError) {
      setBusy(false);
      setError(signUpError.message || "Unable to create your account right now.");
      return;
    }
    // Supabase reports an existing email as a user with no identities.
    if (data?.user && data.user.identities?.length === 0) {
      setBusy(false);
      setError("There's already an account with this email. Sign in instead.");
      return;
    }
    if (data?.session) {
      await fetch("/api/auth/redirect", { cache: "no-store" }).catch(() => null);
      router.replace("/affiliate");
      return;
    }
    setBusy(false);
    setCheckEmail(true);
  }

  const input =
    "mt-1 block w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-900 outline-none transition focus:border-[#5fbb46] focus:bg-white focus:ring-4 focus:ring-[#5fbb46]/15";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#edf3ff] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Image src="/logo.png" alt="SabiRole" width={120} height={72} className="h-12 w-auto object-contain" />
        </div>
        {checkEmail ? (
          <section className="space-y-3 rounded-3xl bg-white p-7 text-center shadow-[0_15px_40px_rgba(28,29,82,0.1)] sm:p-8">
            <h1 className="text-2xl font-semibold text-[#1C1D52]">Check your email</h1>
            <p className="text-sm leading-6 text-slate-600">
              We sent a link to <strong>{form.email}</strong>. Open it to verify your address, then sign
              in to finish your application.
            </p>
            <Link href="/affiliate/login" className="inline-block font-semibold text-[#397d3a] hover:underline">
              Go to sign in
            </Link>
          </section>
        ) : (
          <form onSubmit={submit} className="space-y-4 rounded-3xl bg-white p-7 shadow-[0_15px_40px_rgba(28,29,82,0.1)] sm:p-8">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#5FBB46]">Affiliate Program</p>
              <h1 className="mt-2 text-2xl font-semibold text-[#1C1D52]">Become a SabiRole affiliate</h1>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                Share your personal link with your followers and earn commission on every internship
                they pay for, paid automatically to your bank. Start with an account; next you&apos;ll
                add your channel and bank details.
              </p>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
              Full name
              <input required autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Email address
              <input required type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Password
              <input required type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={input} />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Confirm password
              <input required type="password" autoComplete="new-password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} className={input} />
            </label>
            <label className="flex items-start gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#5FBB46]" />
              <span>
                I agree to the{" "}
                <Link href="/terms-of-service" className="font-semibold text-[#397d3a] hover:underline">terms</Link> and{" "}
                <Link href="/privacy-policy" className="font-semibold text-[#397d3a] hover:underline">privacy policy</Link>.
              </span>
            </label>
            {error && (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {error}
              </p>
            )}
            <button disabled={busy} className="w-full rounded-xl bg-[#5FBB46] px-4 py-3.5 text-sm font-bold text-[#14204f] disabled:opacity-60">
              {busy ? "Creating your account…" : "Create account"}
            </button>
            <p className="text-center text-xs text-slate-500">
              Already have a SabiRole account?{" "}
              <Link href="/affiliate/login" className="font-semibold text-[#397d3a] hover:underline">
                Sign in
              </Link>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
