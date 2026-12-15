import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import Breadcrumbs from "@/components/Breadcrumbs";
import { CompanyLogo } from "@/components/simulation/CompanyPicker";
import { simulationPublic } from "@/lib/simulation/flag";
import { listCompanies } from "@/lib/simulation/server";

// The public page for the Company Simulation (only while it's on for
// everyone). The one place outside the product that explains, once, what
// the simulation is and isn't.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Train for a real company",
  description: "Do your SabiRole virtual internship as a simulated job at a well-known company: apply, interview, get hired, and do work modelled on how they really work.",
  alternates: { canonical: "/companies" },
};

const STEPS = [
  { title: "Choose a company", text: "Pick from Nigerian and global companies, and see what the role really does before you pay." },
  { title: "Apply and interview", text: "Send an application and answer interview questions in their style, including a real case from their work." },
  { title: "Get hired", text: "Your offer, staff ID, work email, manager and work buddy, inside Sabirole." },
  { title: "Do the work", text: "Every task arrives as a brief from your manager: the business problem, the customer, and what done looks like." },
  { title: "Prove you're ready", text: "A readiness report against the real job, a portfolio of evidence, and your Sabirole certificate." },
];

export default async function CompaniesPage() {
  if (!(await simulationPublic())) notFound();
  const companies = await listCompanies();
  const groups = (["Nigeria", "Global"] as const).map((region) => ({ region, items: companies.filter((company) => (region === "Nigeria" ? company.region === "Nigeria" : company.region !== "Nigeria")) }));
  return (
    <main className="min-h-screen bg-[#f7f8fc] text-[#141650]">
      <section className="bg-[#141650] text-white">
        <div className="mx-auto max-w-5xl px-5 py-12 sm:px-8 sm:py-16">
          <Breadcrumbs current="Companies" dark />
          <h1 className="mt-6 text-4xl font-black leading-tight sm:text-5xl">Train for the company you want to work at</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-white/75 sm:text-lg">
            Your internship becomes a simulated job at a well-known company, modelled on its public job descriptions, products, customers and way of working.
          </p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <p className="font-bold text-[#8edb70]">{index + 1}. {step.title}</p>
                <p className="mt-1 text-sm leading-6 text-white/75">{step.text}</p>
              </li>
            ))}
          </ol>
          <Link href="/internship/onboarding" className="mt-8 inline-flex rounded-xl bg-[#5FBB46] px-5 py-3 text-sm font-bold text-[#14204f]">Choose my company</Link>
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        {groups.map(({ region, items }) =>
          items.length ? (
            <section key={region} className="mb-10">
              <h2 className="text-xl font-bold">{region === "Nigeria" ? "Nigerian companies" : "Global companies"}</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {items.map((company) => (
                  <li key={company.slug} className="flex gap-3 rounded-2xl bg-white p-4 shadow-[0_4px_16px_rgba(28,29,82,0.07)]">
                    <CompanyLogo company={company} size="h-11 w-11" />
                    <div className="min-w-0">
                      <p className="font-bold">{company.name} <span className="text-xs font-semibold text-slate-500">· {company.sector}</span></p>
                      <p className="mt-1 text-sm leading-6 text-slate-600">{company.tagline}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">
          <h2 className="font-bold text-[#141650]">Please read: what this is</h2>
          <p className="mt-2">This is a Sabirole training simulation, modelled on how these companies hire and work, from public information. It is not employment with any of them, and none of them has endorsed it.</p>
          <p className="mt-2">We don&apos;t promise a job, an interview or a placement at any of these companies. The promise is readiness: train the way they work, prove it with evidence, then apply for real. Company names belong to their owners; managers and colleagues in the simulation are fictional.</p>
        </section>
      </div>
    </main>
  );
}
