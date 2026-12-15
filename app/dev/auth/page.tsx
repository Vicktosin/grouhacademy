import { notFound } from "next/navigation";

import {
  DEVELOPMENT_TEST_ROLES,
  getDevelopmentAuthRole,
  getDevelopmentFreshId,
  isDevelopmentBypassEnabled,
} from "@/lib/dev-auth";

export default async function DevelopmentAuthPage({
  searchParams,
}: {
  searchParams: Promise<{ pay?: string }>;
}) {
  if (!isDevelopmentBypassEnabled()) {
    notFound();
  }

  const currentRole = await getDevelopmentAuthRole();
  const freshId = await getDevelopmentFreshId();
  const { pay } = await searchParams;

  return (
    <main className="min-h-screen bg-slate-100 px-6 py-16 text-[#17251c]">
      <div className="mx-auto max-w-2xl rounded-[2rem] bg-white p-8 shadow-[0_24px_70px_rgba(28,29,82,0.16)]">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#5FBB46]">
          Development mode
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#1c1d52]">
          Choose a test workspace
        </h1>

        {currentRole ? (
          <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            Active development session:{" "}
            <span className="font-bold">
              {freshId && currentRole === "INTERN"
                ? `New intern ${freshId.toUpperCase()}`
                : currentRole}
            </span>
          </p>
        ) : null}

        <form action="/api/dev/auth" method="POST" className="mt-8">
          <input type="hidden" name="action" value="fresh" />
          <button
            type="submit"
            className="w-full rounded-xl bg-[#5FBB46] px-4 py-3 text-left text-sm font-semibold text-white transition hover:bg-[#4fa43a]"
          >
            Start fresh as a new intern
            <span className="mt-0.5 block text-xs font-normal text-white/90">
              A brand-new intern each time: nothing done yet, so you see
              onboarding, the exam and the payment step from the start.
            </span>
          </button>
        </form>

        {freshId && currentRole === "INTERN" ? (
          <form action="/api/dev/auth" method="POST" className="mt-3">
            <input type="hidden" name="action" value="pay" />
            <button
              type="submit"
              className="w-full rounded-xl border border-[#5FBB46] bg-white px-4 py-3 text-left text-sm font-semibold text-[#1c1d52] transition hover:bg-[#f3fbf0]"
            >
              Mark this new intern as paid (₦0 test payment)
              <span className="mt-0.5 block text-xs font-normal text-slate-600">
                Use this when you reach the payment step: no money moves,
                and the intern carries on as if they had paid.
              </span>
            </button>
          </form>
        ) : null}

        {pay === "none" ? (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            This new intern hasn&apos;t applied yet. Finish onboarding up to
            the payment step first, then come back here.
          </p>
        ) : null}

        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">
          Ready-made test accounts (already onboarded and paid)
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {DEVELOPMENT_TEST_ROLES.map((role) => (
            <form key={role} action="/api/dev/auth" method="POST">
              <input type="hidden" name="role" value={role} />
              <button
                type="submit"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-left text-sm font-semibold text-[#1c1d52] transition hover:border-[#5FBB46] hover:bg-[#f3fbf0]"
              >
                {role === "SUPPORT_ADMIN" ? "Support Admin" : role}
              </button>
            </form>
          ))}
        </div>

        {currentRole ? (
          <form action="/api/dev/auth" method="POST" className="mt-8">
            <input type="hidden" name="action" value="clear" />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#1c1d52] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#2a2b68]"
            >
              Exit Development Session
            </button>
          </form>
        ) : null}
      </div>
    </main>
  );
}
