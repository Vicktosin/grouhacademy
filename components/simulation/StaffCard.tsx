"use client";

// The learner's staff ID card and offer letter: the hiring moment they'll
// want to screenshot. A screenshot leaves Sabirole, so both carry a small
// "Sabirole simulation" mark (the only framing inside the product).

export function StaffCard({ name, roleTitle, team, company, accentColor, staffId, simEmail, hiredAt }: { name: string; roleTitle: string; team: string; company: string; accentColor: string; staffId: string; simEmail: string; hiredAt: string | null }) {
  const since = hiredAt ? new Date(hiredAt).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "Africa/Lagos" }) : "";
  return (
    <div className="mx-auto w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-[0_20px_50px_rgba(28,29,82,0.22)]">
      <div className="px-5 pb-6 pt-5 text-white" style={{ background: `linear-gradient(135deg, ${accentColor}, #1C1D52)` }}>
        <div className="flex items-center justify-between">
          <span className="text-lg font-bold tracking-tight">{company}</span>
          <span className="rounded-full bg-white/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider">Staff ID</span>
        </div>
        <div className="mt-6 flex items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-2xl font-bold" aria-hidden="true">
            {name.split(/\s+/).map((part) => part.charAt(0)).slice(0, 2).join("").toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold leading-tight">{name}</p>
            <p className="mt-1 text-xs leading-4 text-white/80">{roleTitle.replace(/, [^,]+$/, "")}</p>
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4 text-xs">
        <div>
          <dt className="text-slate-400">Staff number</dt>
          <dd className="mt-0.5 font-mono font-bold text-[#1C1D52]">{staffId}</dd>
        </div>
        <div>
          <dt className="text-slate-400">Team</dt>
          <dd className="mt-0.5 font-semibold text-[#1C1D52]">{team}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-slate-400">Work email</dt>
          <dd className="mt-0.5 break-all font-semibold text-[#1C1D52]">{simEmail}</dd>
        </div>
        {since && (
          <div>
            <dt className="text-slate-400">Since</dt>
            <dd className="mt-0.5 font-semibold text-[#1C1D52]">{since}</dd>
          </div>
        )}
      </dl>
      <p className="border-t border-slate-100 px-5 py-2 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-400">Sabirole simulation</p>
    </div>
  );
}

export function OfferLetter({ name, roleTitle, team, company, manager, outcome }: { name: string; roleTitle: string; team: string; company: string; manager: string; outcome: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
      <p className="text-xs font-bold uppercase tracking-wide text-slate-400">Offer of internship</p>
      <p className="mt-3">Dear {name.split(/\s+/)[0]},</p>
      <p className="mt-2">
        We&apos;re delighted to offer you the role of <strong className="text-[#1C1D52]">{roleTitle}</strong> in {team}, reporting to {manager}.
        {outcome === "HIRED_WITH_PLAN" ? " You'll start with a short development plan to build confidence in the areas from your interview." : ""}
      </p>
      <p className="mt-2">Welcome to {company}.</p>
      <p className="mt-4 text-[11px] text-slate-400">Issued in a Sabirole training simulation.</p>
    </div>
  );
}
