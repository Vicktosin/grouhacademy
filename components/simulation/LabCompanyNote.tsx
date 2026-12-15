"use client";

import { Building2 } from "lucide-react";
import { useEffect, useState } from "react";

// Company Simulation, on a Practice Lab exercise: the exercises are written
// around their own practice clients (so their automatic checks know the
// facts), so say plainly that this one is practice, and which of the
// company's clients the same skills are for.

type Office = {
  company?: { name: string; slug: string | null };
  simulation?: { chosen: boolean };
  org?: { client: { name: string; role: string; company: string } | null };
  project?: { name: string; client: string };
};

export default function LabCompanyNote() {
  const [office, setOffice] = useState<Office | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/internship/office", { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<Office>) : null))
      .then((data) => {
        if (!cancelled) setOffice(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const company = office?.company;
  const client = office?.org?.client;
  if (!company?.slug || !office?.simulation?.chosen || !client) return null;
  return (
    <p className="mt-3 flex gap-2 rounded-xl border border-[#d8e9d2] bg-[#f3faf0] p-3 text-[13px] leading-5 text-slate-700">
      <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-[#3d8a2a]" aria-hidden="true" />
      <span>
        <strong className="text-[#1C1D52]">Practice brief.</strong> This exercise uses a practice business, so it can check your work automatically. At {company.name}, you use the same skills on{" "}
        <strong className="text-[#1C1D52]">{office.project?.name ?? "your project"}</strong>, for {client.company} ({client.name}, {client.role.split(",")[0]}).
      </span>
    </p>
  );
}
